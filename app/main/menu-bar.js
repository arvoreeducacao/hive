const { badgeText } = require("./dock-badge.js");

const TITLE_MAX = 48;
const ROWS_MAX = 12;

const WORDS = {
  waiting: "Waiting for you",
  working: "Working",
  newChat: "New chat",
  open: "Open the Hive",
  dock: "Show the side dock",
  edge: "Side of the screen",
  top: "Top",
  bottom: "Bottom",
  left: "Left",
  right: "Right",
  hide: "Hide the side dock"
};

function wordsOf(raw) {
  const words = { ...WORDS };
  for (const name of Object.keys(WORDS)) {
    const said = typeof raw?.[name] === "string" ? raw[name].trim() : "";
    if (said && said.length <= 80) words[name] = said;
  }
  return words;
}

function rowLabel(title) {
  const text = String(title || "").replace(/\s+/g, " ").trim();
  const short = text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1).trimEnd()}…` : text;
  return short.replace(/&/g, "&&");
}

const everyChat = (said) => [...(said?.chats || []), ...(said?.rest || [])];

const waitingCount = (said) => everyChat(said).filter((one) => one.state === "needs").length;

const titleOf = (said) => badgeText(waitingCount(said));

function edgeRows({ words, side, shut, act }) {
  return ["top", "bottom", "left", "right"].map((edge) => ({
    label: words[edge], type: "radio", checked: side === edge, enabled: shut !== edge, click: () => act({ do: "side", side: edge })
  }));
}

function chatRows({ label, chats, headers, act }) {
  if (!chats.length) return [];
  return [
    headers ? { label, type: "header" } : { label, enabled: false },
    ...chats.slice(0, ROWS_MAX).map((one) => ({ label: rowLabel(one.title || one.name), click: () => act({ do: "open", chat: one.name }) }))
  ];
}

function menuBarTemplate({ said, dock = {}, headers = true, act }) {
  const words = wordsOf(said?.menu);
  const chats = everyChat(said);
  const waiting = chatRows({ label: words.waiting, chats: chats.filter((one) => one.state === "needs"), headers, act });
  const working = chatRows({ label: words.working, chats: chats.filter((one) => one.state === "working"), headers, act });
  return [
    ...waiting,
    ...working,
    ...(waiting.length || working.length ? [{ type: "separator" }] : []),
    { label: words.newChat, click: () => act({ do: "new" }) },
    { label: words.open, click: () => act({ do: "show" }) },
    { type: "separator" },
    { label: words.dock, type: "checkbox", checked: !!dock.on, click: () => act({ do: "dock", on: !dock.on }) },
    { label: words.edge, enabled: !!dock.on, submenu: edgeRows({ words, side: dock.side, shut: dock.shut, act }) }
  ];
}

function sideDockTemplate({ said, dock = {}, act }) {
  const words = wordsOf(said?.menu);
  return [
    ...edgeRows({ words, side: dock.side, shut: dock.shut, act }),
    { type: "separator" },
    { label: words.open, click: () => act({ do: "show" }) },
    { label: words.hide, click: () => act({ do: "dock", on: false }) }
  ];
}

function createMenuBar({ Tray, Menu, picture, template }) {
  let tray = null;
  let shown = "";
  let rows = "";
  let isOpen = false;
  let stale = false;

  function dress() {
    if (!tray) return;
    if (isOpen) {
      stale = true;
      return;
    }
    stale = false;
    const wanted = template();
    const key = JSON.stringify(wanted);
    if (key === rows) return;
    rows = key;
    const menu = Menu.buildFromTemplate(wanted);
    menu.on("menu-will-show", () => { isOpen = true; });
    menu.on("menu-will-close", () => {
      isOpen = false;
      if (stale) setImmediate(dress);
    });
    tray.setContextMenu(menu);
  }

  return {
    wear(on) {
      if (!on) {
        tray?.destroy();
        tray = null;
        isOpen = false;
        return;
      }
      if (tray) return;
      const image = picture();
      image.setTemplateImage(true);
      tray = new Tray(image);
      tray.setToolTip("Hive");
      shown = "";
      rows = "";
    },
    show(said) {
      if (!tray) return;
      const title = titleOf(said);
      if (title !== shown) tray.setTitle(title, { fontType: "monospacedDigit" });
      shown = title;
      dress();
    }
  };
}

module.exports = { ROWS_MAX, TITLE_MAX, createMenuBar, menuBarTemplate, rowLabel, sideDockTemplate, titleOf, waitingCount, wordsOf };
