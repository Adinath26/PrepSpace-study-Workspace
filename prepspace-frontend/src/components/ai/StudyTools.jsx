import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { explainTopic, generateFlashcards, generateQuiz, generateSummary } from "../../services/aiService";
import { saveFlashcardSet } from "../../services/flashcardService";
import { saveQuiz } from "../../services/quizService";

const TOOLS = [
  ["summary", "Summary"],
  ["explain", "Explain"],
  ["flashcards", "Flashcards"],
  ["quiz", "Quiz"],
];

const StudyTools = ({ scope, parent, title, onWriteUp }) => {
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState("medium");
  const [busy, setBusy] = useState(null);
  const navigate = useNavigate();

  const run = async (tool) => {
    if (tool === "explain" && !topic.trim()) return toast.error("Type the concept to explain.");
    const body = { ...scope, topic: topic.trim() || undefined };
    setBusy(tool);
    try {
      if (tool === "summary" || tool === "explain") {
        const { text, sources } = await (tool === "summary" ? generateSummary : explainTopic)(body);
        onWriteUp({ role: "assistant", content: text, sources });
      } else if (tool === "flashcards") {
        const cards = await generateFlashcards({ ...body, count, difficulty });
        const saved = await saveFlashcardSet({ ...parent, title: `${title} — Flashcards`, cards });
        navigate(`/flashcards/${saved._id}`);
      } else {
        const { questions } = await generateQuiz({ ...body, count, difficulty });
        const saved = await saveQuiz({ ...parent, title: `${title} — Quiz`, questions });
        navigate(`/quizzes/${saved._id}`);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || "That didn't work. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
      <input className="input !w-44 !py-1.5" placeholder="Topic (optional)" value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} />
      <select className="input !w-auto !py-1.5" aria-label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
        {["easy", "medium", "hard"].map((d) => (
          <option key={d}>{d}</option>
        ))}
      </select>
      <select className="input !w-auto !py-1.5" aria-label="Number of items" value={count} onChange={(e) => setCount(Number(e.target.value))}>
        {[5, 10, 15, 20].map((n) => (
          <option key={n} value={n}>
            {n} items
          </option>
        ))}
      </select>
      {TOOLS.map(([id, label]) => (
        <button key={id} className="btn-secondary !px-3 !py-1.5" disabled={Boolean(busy) || !scope} onClick={() => run(id)}>
          {busy === id ? "Working…" : label}
        </button>
      ))}
    </div>
  );
};

export default StudyTools;
