import { useEffect, useState } from "react";
import { IoOpenOutline, IoWarningOutline } from "react-icons/io5";
import { getDocumentFile } from "../../services/documentService";
import Spinner from "../common/Spinner";

// The file is fetched with the auth header, then shown from a local blob URL.
// `target` is { page, nonce }; a new nonce re-opens the same page.
const PdfViewer = ({ documentId, title, target }) => {
  const [file, setFile] = useState({ id: null, url: null, failed: false });

  useEffect(() => {
    let url;
    let cancelled = false;
    getDocumentFile(documentId)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setFile({ id: documentId, url, failed: false });
      })
      .catch(() => !cancelled && setFile({ id: documentId, url: null, failed: true }));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [documentId]);

  if (file.id !== documentId) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner label="Loading document…" />
      </div>
    );
  }
  if (file.failed) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-500">
        <IoWarningOutline size={28} className="text-clay" />
        <p className="text-sm">Couldn&rsquo;t load the PDF.</p>
      </div>
    );
  }

  const page = target?.page || 1;
  const src = `${file.url}#page=${page}`;
  return (
    <div className="flex h-full flex-col bg-paper-200">
      <div className="flex items-center justify-between px-3 py-1.5 text-xs text-ink-500">
        <span className="truncate">
          {title} · page {page}
        </span>
        <a href={src} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-pine">
          <IoOpenOutline /> Open in tab
        </a>
      </div>
      <iframe key={`${src}-${target?.nonce}`} src={src} title={title} className="w-full flex-1" />
    </div>
  );
};

export default PdfViewer;
