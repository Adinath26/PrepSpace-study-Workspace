import axiosInstance from "../utils/axiosinstance";
import { API_PATHS, BASE_URL } from "../utils/apiPaths";

const post = async (path, body) => (await axiosInstance.post(path, body, { timeout: 180000 })).data;

export const generateFlashcards = async (body) => (await post(API_PATHS.AI.FLASHCARDS, body)).flashcards;
export const generateQuiz = async (body) => (await post(API_PATHS.AI.QUIZ, body)).quiz;
export const generateSummary = (body) => post(API_PATHS.AI.SUMMARY, body);
export const explainTopic = (body) => post(API_PATHS.AI.EXPLAIN, body);

export const getConversation = async (params) =>
  (await axiosInstance.get(API_PATHS.AI.CONVERSATIONS, { params })).data.conversation;

/** Reads the server-sent events of a chat answer. Axios can't stream in browsers. */
export async function streamChat(body, { onMeta, onDelta, signal }) {
  const res = await fetch(`${BASE_URL}${API_PATHS.AI.STREAM}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${localStorage.getItem("prepspace_token")}`,
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || "The assistant couldn't respond.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = block.match(/^event: (.*)$/m)?.[1];
      const data = JSON.parse(block.match(/^data: (.*)$/m)?.[1] || "{}");
      if (event === "meta") onMeta?.(data);
      if (event === "delta") onDelta?.(data.text);
      if (event === "error") throw new Error(data.message);
      if (event === "done") return data;
    }
  }
  throw new Error("The connection closed before the answer finished.");
}
