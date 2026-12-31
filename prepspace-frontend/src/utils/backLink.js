export default function backLink(item) {
  if (item?.documentId) return `/documents/${item.documentId}`;
  if (item?.notebookId) return `/notebooks/${item.notebookId}/study`;
  return "/dashboard";
}
