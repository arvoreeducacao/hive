import { cellOn } from "./cell-on.js";
import { phrase } from "/assets/i18n.mjs";
import { plainStep } from "./timeline-rows.js";

const ASKS = {
  file_path: () => phrase("File"),
  notebook_path: () => phrase("File"),
  path: () => phrase("Place"),
  cwd: () => phrase("Place"),
  pattern: () => phrase("Looks for"),
  query: () => phrase("Looks for"),
  url: () => phrase("Address"),
  command: () => phrase("Command"),
  description: () => phrase("About"),
  prompt: () => phrase("Request"),
  arguments: () => phrase("Request"),
  server: () => phrase("Service"),
  tool: () => phrase("Action"),
  offset: () => phrase("From line"),
  limit: () => phrase("How many")
};

const upFirst = (words) => words.charAt(0).toUpperCase() + words.slice(1);

const sayUp = (words) => (cellOn() ? upFirst(String(words)) : words);

function askWords(key) {
  if (!cellOn()) return key;
  return ASKS[key]?.() || upFirst(String(key).replace(/_+/g, " ").trim());
}

function stepWords(name, face) {
  if (!cellOn()) return face.server ? `${face.server} ${face.label}` : face.label;
  const plain = plainStep({ kind: "tool", tool: name, face: face.kind, name: face.label, server: face.server }, phrase);
  return face.server ? `${plain} · ${face.server}` : plain;
}

export { askWords, sayUp, stepWords };
