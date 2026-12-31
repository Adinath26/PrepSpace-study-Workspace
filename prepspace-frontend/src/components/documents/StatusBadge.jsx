const STYLES = {
  ready: ["Ready", "bg-pine-50 text-pine-700"],
  processing: ["Processing…", "bg-brass-100 text-brass-600 animate-pulse"],
  uploading: ["Uploading…", "bg-brass-100 text-brass-600"],
  failed: ["Failed", "bg-clay-100 text-clay"],
};

const StatusBadge = ({ document }) => {
  const [label, style] = STYLES[document.status] || ["Not indexed", "bg-paper-200 text-ink-500"];
  return (
    <>
      <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${style}`}>{label}</span>
      {document.status === "failed" && document.processingError && (
        <span className="mt-1 block text-xs text-clay">{document.processingError}</span>
      )}
    </>
  );
};

export default StatusBadge;
