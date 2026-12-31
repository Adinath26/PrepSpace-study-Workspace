import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { IoChevronBack } from "react-icons/io5";
import Navbar from "../components/layout/Navbar";
import PdfViewer from "../components/documents/PdfViewer";
import StatusBadge from "../components/documents/StatusBadge";
import ChatPanel from "../components/ai/ChatPanel";
import StudyTools from "../components/ai/StudyTools";
import Spinner from "../components/common/Spinner";
import useDocumentPolling from "../utils/useDocumentPolling";
import { getDocument, getDocuments, reprocessDocument } from "../services/documentService";

// /documents/:documentId and /notebooks/:notebookId/study share this screen.
const Workspace = () => {
  const { documentId, notebookId: routeNotebookId } = useParams();
  const [notebookId, setNotebookId] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [selected, setSelected] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [target, setTarget] = useState({ page: 1, nonce: 0 });
  const [extra, setExtra] = useState([]);
  const [tab, setTab] = useState("chat"); // small screens only
  const [state, setState] = useState("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const nb = routeNotebookId || (await getDocument(documentId)).notebookId;
        const list = await getDocuments(nb);
        if (cancelled) return;
        setNotebookId(nb);
        setDocuments(list);
        setSelected(documentId ? [documentId] : list.map((d) => d._id));
        setActiveId(documentId || list[0]?._id || null);
        setState("ok");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [documentId, routeNotebookId]);

  useDocumentPolling(documents, notebookId, setDocuments);

  const readyIds = useMemo(
    () => documents.filter((d) => d.status === "ready" && selected.includes(d._id)).map((d) => d._id),
    [documents, selected]
  );
  const active = documents.find((d) => d._id === activeId);
  const single = documentId && selected.length === 1 && selected[0] === documentId;
  const chatTarget = single ? { documentId } : { notebookId };
  const scope = readyIds.length ? { notebookId, documentIds: readyIds } : null;
  const parent = readyIds.length === 1 ? { documentId: readyIds[0] } : { notebookId };

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const open = (id, page = 1) => {
    setActiveId(id);
    setTarget((t) => ({ page, nonce: t.nonce + 1 }));
    setTab("pdf");
  };
  const retry = async (id) => {
    const updated = await reprocessDocument(id);
    setDocuments((list) => list.map((d) => (d._id === id ? updated : d)));
  };

  if (state !== "ok") {
    return (
      <div className="flex h-screen flex-col bg-paper">
        <Navbar />
        <div className="grid flex-1 place-items-center text-ink-500">
          {state === "loading" ? <Spinner label="Opening workspace…" /> : "Couldn't open this document or notebook."}
        </div>
      </div>
    );
  }

  const pane = (name) => (tab === name ? "flex" : "hidden") + " min-h-0 min-w-0 flex-col lg:flex";

  return (
    <div className="flex h-dvh flex-col bg-paper">
      <Navbar />
      <div className="flex items-center gap-3 border-b border-line px-4 py-2">
        <Link to={`/notebooks/${notebookId}`} className="flex items-center gap-1 text-sm text-ink-500 hover:text-pine">
          <IoChevronBack size={15} /> Notebook
        </Link>
        <div className="ml-auto flex gap-1 lg:hidden">
          {[["docs", "Documents"], ["pdf", "PDF"], ["chat", "Chat"]].map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`rounded-lg px-3 py-1 text-sm ${tab === id ? "bg-pine-50 text-pine-700" : "text-ink-500"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 lg:grid-cols-[14rem_1.2fr_1fr]">
        <aside className={`${pane("docs")} scrollbar-thin overflow-y-auto border-r border-line p-3`}>
          <p className="label">Ask across</p>
          {!documents.length && <p className="text-sm text-ink-500">This notebook has no documents yet.</p>}
          {documents.map((d) => (
            <div key={d._id} className={`mb-1 flex gap-2 rounded-lg p-2 ${d._id === activeId ? "bg-paper-50 shadow-card" : ""}`}>
              <input
                type="checkbox"
                className="mt-1 accent-pine"
                aria-label={`Include ${d.title}`}
                checked={selected.includes(d._id)}
                disabled={d.status !== "ready"}
                onChange={() => toggle(d._id)}
              />
              <div className="min-w-0">
                <button onClick={() => open(d._id)} className="block w-full truncate text-left text-sm text-ink-700" title={d.title}>
                  {d.title}
                </button>
                <StatusBadge document={d} />
                {d.status !== "ready" && d.status !== "processing" && (
                  <button onClick={() => retry(d._id)} className="ml-2 text-xs text-pine underline">
                    Index now
                  </button>
                )}
              </div>
            </div>
          ))}
        </aside>

        <section className={`${pane("pdf")} border-r border-line`}>
          {active ? (
            <PdfViewer documentId={active._id} title={active.title} target={target} />
          ) : (
            <p className="m-auto text-sm text-ink-500">Choose a document to preview.</p>
          )}
        </section>

        <section className={pane("chat")}>
          <StudyTools
            scope={scope}
            parent={parent}
            title={readyIds.length === 1 ? documents.find((d) => d._id === readyIds[0])?.title : "Notebook"}
            onWriteUp={(message) => {
              setExtra((e) => [...e, message]);
              setTab("chat");
            }}
          />
          <ChatPanel
            key={JSON.stringify(chatTarget)}
            target={chatTarget}
            documentIds={readyIds}
            extra={extra}
            onCite={(s) => open(s.documentId, s.pageNumber)}
          />
        </section>
      </div>
    </div>
  );
};

export default Workspace;
