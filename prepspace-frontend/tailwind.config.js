/** @type {import('tailwindcss').Config} */
const c = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      // Values live in index.css so that light and dark themes share class names.
      colors: {
        paper: { DEFAULT: c("paper"), 50: c("paper-50"), 100: c("paper-100"), 200: c("paper-200") },
        ink: { DEFAULT: c("ink"), 700: c("ink-700"), 500: c("ink-500"), 300: c("ink-300") },
        pine: { DEFAULT: c("pine"), 50: c("pine-50"), 100: c("pine-100"), 400: c("pine-400"), 600: c("pine-600"), 700: c("pine-700") },
        brass: { DEFAULT: c("brass"), 100: c("brass-100"), 400: c("brass-400"), 600: c("brass-600") },
        clay: { DEFAULT: c("clay"), 100: c("clay-100") },
        line: { DEFAULT: c("line") },
      },
      fontFamily: {
        display: ["\"Source Serif 4\"", "Georgia", "serif"],
        sans: ["\"Inter\"", "system-ui", "sans-serif"],
        mono: ["\"IBM Plex Mono\"", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(28, 35, 51, 0.06), 0 1px 12px rgba(28, 35, 51, 0.04)",
        pop: "0 8px 30px rgba(28, 35, 51, 0.12)",
      },
      borderRadius: {
        xl2: "0.875rem",
      },
    },
  },
  plugins: [],
};
