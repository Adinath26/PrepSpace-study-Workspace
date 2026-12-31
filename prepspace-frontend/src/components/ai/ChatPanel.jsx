import { useCallback, useEffect, useRef, useState } from "react";
import { IoSend, IoStop } from "react-icons/io5";
import { getConversation, streamChat } from "../../services/aiService";
import Answer from "./Answer";
import Spinner from "../common/Spinner";

const SUGGESTIONS = ["What are the key ideas here?", "Compare the main concepts in a table", "Explain the hardest topic simply"];

// Remounted (via key) whenever the conversation target changes.
// `extra` holds study-tool output (summaries, explanations) shown in this session.
const ChatPanel = ({ target, documentIds, extra, onCite }) => {
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(null); // { content, sources }
  const [error, setError] = useState("");
  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const seenExtra = useRef(extra.length);

  useEffect(() => {
    let cancelled = false;
    getConversation(target)
      .then((c) => {
        if (cancelled || !c) return;
        setMessages(c.messages);
        setConversationId(c._id);
      })
      .catch(() => !cancelled && setError("Couldn't load earlier messages."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (extra.length > seenExtra.current) {
      setMessages((m) => [...m, ...extra.slice(seenExtra.current)]);
      seenExtra.current = extra.length;
    }
  }, [extra]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, pending]);

  const send = useCallback(
    async (text) => {
      const message = text.trim();
      if (!message || loading || pending || !documentIds.length) return;
      setError("");
      setInput("");
      setMessages((m) => [...m, { role: "user", content: message }]);
      setPending({ content: "", sources: [] });
      abortRef.current = new AbortController();

      const scope = target.documentId ? target : { ...target, documentIds };
      try {
        const data = await streamChat(
          { ...scope, message, conversationId },
          {
            signal: abortRef.current.signal,
            onMeta: ({ sources }) => setPending((p) => ({ ...p, sources })),
            onDelta: (delta) => setPending((p) => ({ ...p, content: p.content + delta })),
          }
        );
        setConversationId(data.conversationId);
        setMessages((m) => [
          ...m,
          { role: "assistant", content: data.reply, sources: data.sources, uncited: data.uncited },
        ]);
      } catch (err) {
        setError(err.name === "AbortError" ? "Stopped. That answer was not saved." : err.message);
        setInput(message);
      } finally {
        setPending(null);
      }
    },
    [loading, pending, documentIds, target, conversationId]
  );

  const bubble = "rounded-xl2 px-3.5 py-2.5 text-sm leading-relaxed";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {loading && <Spinner label="Loading conversation…" />}
        {!loading && !messages.length && !pending && (
          <div className="space-y-3 text-sm text-ink-500">
            <p>Ask about the selected documents. Answers cite the pages they come from.</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-full border border-line px-3 py-1.5 text-xs hover:border-pine-400">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className={`${bubble} ml-auto w-fit max-w-[85%] whitespace-pre-wrap bg-pine text-paper-50`}>
              {m.content}
            </div>
          ) : (
            <div key={i} className={`${bubble} border border-line bg-paper-50 text-ink-700`}>
              <Answer content={m.content} sources={m.sources} onCite={onCite} />
              {m.uncited && <p className="mt-2 text-xs text-clay">No source was cited. Check this against your notes.</p>}
            </div>
          )
        )}
        {pending && (
          <div className={`${bubble} border border-line bg-paper-50 text-ink-700`} aria-live="polite">
            {pending.content ? (
              <Answer content={pending.content} sources={pending.sources} />
            ) : (
              <span className="animate-pulse text-ink-300">
                {pending.sources.length ? "Writing the answer…" : "Searching your documents…"}
              </span>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-clay">{error}</p>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-center gap-2 border-t border-line p-3"
      >
        <input
          className="input"
          value={input}
          maxLength={4000}
          onChange={(e) => setInput(e.target.value)}
          placeholder={documentIds.length ? "Ask a question…" : "Select a ready document first"}
          disabled={!documentIds.length}
        />
        {pending ? (
          <button type="button" className="btn-secondary !px-3.5" onClick={() => abortRef.current?.abort()} aria-label="Stop">
            <IoStop size={16} />
          </button>
        ) : (
          <button type="submit" className="btn-primary !px-3.5" disabled={!input.trim() || !documentIds.length} aria-label="Send">
            <IoSend size={16} />
          </button>
        )}
      </form>
    </div>
  );
};

export default ChatPanel;
