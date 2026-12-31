import { useEffect } from "react";
import { getDocuments } from "../services/documentService";

/** Refreshes the list every few seconds while anything is still processing. */
export default function useDocumentPolling(documents, notebookId, setDocuments) {
  const busy = documents.some((d) => d.status === "processing" || d.status === "uploading");
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(async () => {
      try {
        setDocuments(await getDocuments(notebookId));
      } catch {
        // Try again on the next tick.
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [busy, notebookId, setDocuments]);
}
