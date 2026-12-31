// Small formatting helpers shared by RaceMenu and PredictionsView.

// "AU" -> "🇦🇺". Returns empty string if code is missing/invalid.
// Modern browsers + macOS render this as a real flag; on Windows it falls
// back to the two regional-indicator letters, which is still legible.
export const flagFromCountryCode = (code) => {
  if (!code || code.length !== 2) return "";
  return code
    .toUpperCase()
    .split("")
    .map((c) => String.fromCodePoint(127397 + c.charCodeAt(0)))
    .join("");
};

// "2025-03-16" -> "Mar 16, 2025"
// Returns "" if dateStr is falsy / unparseable.
export const formatRaceDate = (dateStr) => {
  if (!dateStr) return "";
  // "2025-03-16" parses as UTC midnight; format it in UTC too, otherwise
  // anyone west of Greenwich sees the race a day early.
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
};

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
