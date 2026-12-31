const KEY = "prepspace_theme";

export const getTheme = () =>
  localStorage.getItem(KEY) ||
  (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

const apply = (theme) => document.documentElement.classList.toggle("dark", theme === "dark");

export const toggleTheme = () => {
  const next = getTheme() === "dark" ? "light" : "dark";
  localStorage.setItem(KEY, next);
  apply(next);
  return next;
};

apply(getTheme());
