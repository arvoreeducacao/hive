import { phrase } from "./core.js";

const EFFORT_WORDS = { minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Maximum", on: "On", off: "Off" };

const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

function effortSays(value, label = "") {
  const known = EFFORT_WORDS[String(value || "").toLowerCase()];
  return known ? phrase(known) : capital(String(label || value || ""));
}

export { effortSays };
