// Atlas Vector Search index for the `chunks` collection.
module.exports = (dimensions = 768) => ({
  fields: [
    { type: "vector", path: "embedding", numDimensions: dimensions, similarity: "cosine" },
    { type: "filter", path: "userId" },
    { type: "filter", path: "notebookId" },
    { type: "filter", path: "documentId" },
    { type: "filter", path: "embeddingModel" },
  ],
});
