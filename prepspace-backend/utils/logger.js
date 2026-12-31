// Structured JSON logs. Log ids, counts and timings only, never document text,
// prompts, questions, tokens or API keys.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

function write(level, event, fields = {}) {
  if (LEVELS[level] < LEVELS[process.env.LOG_LEVEL || "info"]) return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  (level === "error" ? process.stderr : process.stdout).write(line + "\n");
}

module.exports = {
  debug: (e, f) => write("debug", e, f),
  info: (e, f) => write("info", e, f),
  warn: (e, f) => write("warn", e, f),
  error: (e, f) => write("error", e, f),
};
