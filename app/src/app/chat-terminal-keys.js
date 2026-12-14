const DRAWER_CODES = { KeyD: ["split", "split-down"], KeyN: ["new", ""], KeyW: ["close", ""] };

const cycleOf = (event) => (event.ctrlKey && !event.metaKey ? (event.shiftKey ? "previous" : "next") : "");

function chordOf(event, { mac, inTerminal, inDrawer }) {
  if (event.type !== "keydown" || event.altKey || !mac || !inDrawer) return "";
  if (event.code === "Tab") return cycleOf(event);
  if (!event.metaKey || event.ctrlKey) return "";
  if (event.code === "KeyK") return inTerminal && !event.shiftKey ? "clear" : "";
  return DRAWER_CODES[event.code]?.[event.shiftKey ? 1 : 0] || "";
}

const shortcutText = (code, { mac, shift = false }) => (mac ? `${shift ? "⇧" : ""}⌘${code}` : "");

const cycleText = ({ mac, shift = false }) => (mac ? `⌃${shift ? "⇧" : ""}Tab` : "");

const withShortcut = (said, key) => (key ? `${said} (${key})` : said);

export { chordOf, cycleText, shortcutText, withShortcut };
