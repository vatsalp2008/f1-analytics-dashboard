/** Small ways of putting names, places and times. */

// "Andrea Kimi Antonelli" -> "Antonelli"
export const lastName = (name) => String(name ?? "").trim().split(/\s+/).pop();

// 1 -> "1st", 12 -> "12th"
export const ordinal = (n) => {
  const tens = n % 100;
  const suffix = tens > 10 && tens < 14 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
  return `${n}${suffix}`;
};

// 88.111 -> "1:28.111"
export const lapTime = (seconds) => {
  const ms = Math.round(seconds * 1000);
  return `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, "0")}`;
};

// "1 point", "2 points", "12.5 points"
export const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
