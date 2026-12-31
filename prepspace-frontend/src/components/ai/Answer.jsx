import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// Turns [S1] outside code into a link that renders as a citation button.
const linkCitations = (text) =>
  text
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/\[S(\d+)\]/g, "[$1](#cite-$1)")))
    .join("");

const label = (s) => `${s.documentName}, p. ${s.pageNumber}`;

const Answer = ({ content, sources = [], onCite }) => {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const components = {
    a: ({ href, children }) => {
      const id = href?.match(/^#cite-(\d+)$/)?.[1];
      if (!id) {
        return (
          <a href={href} target="_blank" rel="noreferrer noopener" className="text-pine underline">
            {children}
          </a>
        );
      }
      const source = byId.get(Number(id));
      if (!source) return null;
      return (
        <button
          onClick={() => onCite(source)}
          title={label(source)}
          className="mx-0.5 rounded bg-pine-50 px-1.5 py-0.5 text-[11px] font-medium text-pine-700 hover:bg-pine-100"
        >
          {label(source)}
        </button>
      );
    },
    // Images in model output could leak data through their URL, so they are not loaded.
    img: ({ alt }) => <span>{alt}</span>,
    table: ({ children }) => (
      <div className="table-wrap">
        <table>{children}</table>
      </div>
    ),
  };

  return (
    <>
      <div className="md">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {linkCitations(content)}
        </ReactMarkdown>
      </div>
      {sources.length > 0 && onCite && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-ink-500">Sources ({sources.length})</summary>
          <ul className="mt-1.5 space-y-1.5">
            {sources.map((s) => (
              <li key={s.id}>
                <button onClick={() => onCite(s)} className="text-left hover:text-pine">
                  <span className="font-medium">{label(s)}</span>
                  <span className="block text-ink-300">{s.snippet}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
};

export default Answer;
