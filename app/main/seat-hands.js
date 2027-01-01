const { writeFile } = require("node:fs/promises");

const BUTTONS = { left: 1, right: 2, middle: 4 };
const MODIFIER_BITS = { alt: 1, control: 2, meta: 4, shift: 8 };
const MODIFIER_NAMES = { alt: "alt", option: "alt", control: "control", ctrl: "control", meta: "meta", cmd: "meta", command: "meta", shift: "shift" };

const NAMED_KEYS = {
  Enter: { keyCode: "Enter", text: "\r" },
  Tab: { keyCode: "Tab" },
  Escape: { keyCode: "Escape" },
  Backspace: { keyCode: "Backspace" },
  Delete: { keyCode: "Delete" },
  Space: { keyCode: "Space", text: " " },
  ArrowUp: { keyCode: "Up" },
  ArrowDown: { keyCode: "Down" },
  ArrowLeft: { keyCode: "Left" },
  ArrowRight: { keyCode: "Right" },
  PageUp: { keyCode: "PageUp" },
  PageDown: { keyCode: "PageDown" },
  Home: { keyCode: "Home" },
  End: { keyCode: "End" },
  ...Object.fromEntries(Array.from({ length: 12 }, (_, at) => [`F${at + 1}`, { keyCode: `F${at + 1}` }]))
};

const CHOOSER_WAIT_MS = 1800;
const CHOOSER_AFTER_CLICK_MS = 250;
const DRAG_STEPS = 10;
const DRAG_STEP_MS = 16;
const PICTURE_CEILING = 7800;
const PICTURE_QUALITY = 82;

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const keyOfLetter = (letter) => {
  if (letter === " ") return "Space";
  return /^[A-Za-z0-9`\-=[\];',./\\]$/.test(letter) ? letter : "";
};

function modifiersOf(asked) {
  const found = [];
  for (const one of Array.isArray(asked) ? asked : []) {
    const name = MODIFIER_NAMES[String(one).trim().toLowerCase()];
    if (name && !found.includes(name)) found.push(name);
  }
  return found;
}

const bitsOf = (modifiers) => modifiers.reduce((sum, one) => sum + MODIFIER_BITS[one], 0);

function strokeOf(asked) {
  const said = String(asked || "").trim();
  const plus = said === "+" || said.endsWith("++");
  const parts = (plus ? said.slice(0, -1) : said).split("+").filter(Boolean);
  const key = plus ? "+" : parts.pop() || "";
  const modifiers = modifiersOf(parts);
  if (modifiers.length !== parts.length) return { error: `${said} has a modifier this browser does not know — Alt, Control, Meta and Shift are the ones it holds` };
  const named = NAMED_KEYS[key];
  if (named) return { ...named, key, modifiers };
  if ([...key].length === 1) return { keyCode: key, text: key, key, modifiers };
  return { error: `${key || said} is not a key this browser sends — a single character, ${Object.keys(NAMED_KEYS).join(", ")}` };
}

const EDITS = { a: "selectAll", z: "undo" };

function editOf(stroke) {
  const held = stroke.modifiers;
  if (!held.includes("meta") && !held.includes("control")) return null;
  if (held.includes("alt")) return null;
  const letter = stroke.key.toLowerCase();
  if (["c", "x", "v"].includes(letter)) return { error: "the clipboard is the person's, so copy, cut and paste stay with them — browser_eval reads a text and browser_type writes one" };
  if (letter === "z" && held.includes("shift")) return { act: "redo" };
  return EDITS[letter] && !held.includes("shift") ? { act: EDITS[letter] } : null;
}

function createSeatHands({ debuggerOf, mac = process.platform === "darwin" }) {
  const quietMenus = new Map();
  const send = async (wc, method, params = {}) => debuggerOf(wc).sendCommand(method, params);
  const mouse = (wc, type, at, more = {}) => send(wc, "Input.dispatchMouseEvent", { type, x: Math.round(at.x), y: Math.round(at.y), ...more });

  const heard = (wc, wanted, ms) => {
    const link = debuggerOf(wc);
    let stop = () => {};
    const said = new Promise((done) => {
      const listen = (_event, method, params) => { if (method === wanted) stop(params); };
      const timer = setTimeout(() => stop(null), ms);
      stop = (params) => { clearTimeout(timer); link.off("message", listen); done(params); };
      link.on("message", listen);
    });
    return { said, stop: () => stop(null) };
  };

  async function click(wc, act) {
    const button = BUTTONS[act.button] ? act.button : "left";
    const modifiers = bitsOf(modifiersOf(act.modifiers));
    if (button === "right") quietMenus.set(wc.id, Date.now());
    await mouse(wc, "mouseMoved", act, { button: "none", modifiers });
    for (let count = 1; count <= (act.double ? 2 : 1); count += 1) {
      await mouse(wc, "mousePressed", act, { button, buttons: BUTTONS[button], clickCount: count, modifiers });
      await mouse(wc, "mouseReleased", act, { button, clickCount: count, modifiers });
    }
    return { ok: true };
  }

  async function withChooser(wc, act, ms, take) {
    await send(wc, "Page.enable");
    await send(wc, "Page.setInterceptFileChooserDialog", { enabled: true });
    const chooser = heard(wc, "Page.fileChooserOpened", ms + 4000);
    const late = {};
    let failed = "";
    try {
      const clicked = click(wc, act).catch((err) => { failed = String(err?.message || err); });
      const first = await Promise.race([chooser.said, clicked.then(() => (failed || wc.isDestroyed() ? null : pause(ms))).then(() => late)]);
      if (wc.isDestroyed()) return { ok: true, gone: true };
      if (first !== late) return await take(first);
      return failed ? { error: failed } : await take(null);
    } finally {
      chooser.stop();
      await send(wc, "Page.setInterceptFileChooserDialog", { enabled: false }).catch(() => {});
      await send(wc, "Page.disable").catch(() => {});
    }
  }

  const clickLikeAPerson = (wc, act) => withChooser(wc, act, CHOOSER_AFTER_CLICK_MS, (said) => ({ ok: true, ...(said ? { chooser: said.mode === "selectMultiple" ? "several" : "one" } : {}) }));

  async function drag(wc, { from, to }) {
    const link = debuggerOf(wc);
    let carried = null;
    const listen = (_event, method, params) => { if (method === "Input.dragIntercepted") carried = params.data; };
    const over = (type, at) => send(wc, "Input.dispatchDragEvent", { type, x: Math.round(at.x), y: Math.round(at.y), data: carried });
    link.on("message", listen);
    let entered = false;
    try {
      await send(wc, "Input.setInterceptDrags", { enabled: true });
      await mouse(wc, "mouseMoved", from, { button: "none" });
      await mouse(wc, "mousePressed", from, { button: "left", buttons: 1, clickCount: 1 });
      for (let step = 1; step <= DRAG_STEPS; step += 1) {
        const at = { x: from.x + ((to.x - from.x) * step) / DRAG_STEPS, y: from.y + ((to.y - from.y) * step) / DRAG_STEPS };
        if (carried) {
          if (!entered) await over("dragEnter", at);
          entered = true;
          await over("dragOver", at);
        } else {
          await mouse(wc, "mouseMoved", at, { button: "left", buttons: 1 });
        }
        await pause(DRAG_STEP_MS);
      }
      if (carried) {
        if (!entered) await over("dragEnter", to);
        await over("dragOver", to);
        await over("drop", to);
      }
      await mouse(wc, "mouseReleased", to, { button: "left", clickCount: 1 });
      return { ok: true, carried: !!carried };
    } finally {
      link.off("message", listen);
      await send(wc, "Input.setInterceptDrags", { enabled: false }).catch(() => {});
    }
  }

  function type(wc, text) {
    for (const letter of String(text || "")) {
      const pressed = keyOfLetter(letter);
      if (pressed) wc.sendInputEvent({ type: "keyDown", keyCode: pressed });
      wc.sendInputEvent({ type: "char", keyCode: letter });
      if (pressed) wc.sendInputEvent({ type: "keyUp", keyCode: pressed });
    }
    return { ok: true };
  }

  function press(wc, asked) {
    const stroke = strokeOf(asked);
    if (stroke.error) return stroke;
    const edit = editOf(stroke);
    if (edit?.error) return edit;
    const { keyCode, text, modifiers } = stroke;
    wc.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    if (text && !modifiers.some((one) => one !== "shift")) wc.sendInputEvent({ type: "char", keyCode: text, modifiers });
    wc.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    if (edit && modifiers.includes(mac ? "meta" : "control")) wc[edit.act]();
    return { ok: true };
  }

  async function act(wc, asked) {
    if (asked.kind === "click") return asked.button === "right" || asked.button === "middle" ? click(wc, asked) : clickLikeAPerson(wc, asked);
    if (asked.kind === "hover") {
      await mouse(wc, "mouseMoved", asked, { button: "none" });
      return { ok: true };
    }
    if (asked.kind === "drag") return drag(wc, asked);
    if (asked.kind === "text") return type(wc, asked.text);
    if (asked.kind === "key") return press(wc, asked.key);
    return { error: "unknown input" };
  }

  async function fileField(wc) {
    const held = await send(wc, "Runtime.evaluate", { expression: "window.__hiveUpload", objectGroup: "hive-upload" });
    return held?.result?.objectId || "";
  }

  async function handFiles(wc, files) {
    try {
      const objectId = await fileField(wc);
      if (!objectId) return { error: "the field went away before the file could be handed to it" };
      await send(wc, "DOM.setFileInputFiles", { objectId, files });
      return { ok: true, how: "field" };
    } finally {
      await send(wc, "Runtime.releaseObjectGroup", { objectGroup: "hive-upload" }).catch(() => {});
    }
  }

  const handThroughTheChooser = (wc, at, files) => withChooser(wc, at, CHOOSER_WAIT_MS, async (said) => {
    if (!said) return { ok: false };
    if (!said.backendNodeId) return { error: "this page opens the file chooser in a way that only a person can answer — ask them to choose the file" };
    if (files.length > 1 && said.mode !== "selectMultiple") return { error: "this page takes one file at a time" };
    await send(wc, "DOM.setFileInputFiles", { backendNodeId: said.backendNodeId, files });
    return { ok: true, how: "chooser" };
  });

  async function dropFiles(wc, at, files) {
    const data = { items: [], files, dragOperationsMask: 1 };
    const spot = { x: Math.round(at.x), y: Math.round(at.y), data };
    for (const kind of ["dragEnter", "dragOver", "drop"]) {
      await send(wc, "Input.dispatchDragEvent", { type: kind, ...spot });
      await pause(DRAG_STEP_MS);
    }
    return { ok: true, how: "drop" };
  }

  async function upload(wc, files, at) {
    if (!at) return handFiles(wc, files);
    if (at.how === "drop") return dropFiles(wc, at, files);
    const done = await handThroughTheChooser(wc, at, files);
    return done.ok || done.error ? done : dropFiles(wc, at, files);
  }

  async function picture(wc, { full = false, box = null } = {}) {
    const [{ cssContentSize: page }, dots] = await Promise.all([send(wc, "Page.getLayoutMetrics"), send(wc, "Runtime.evaluate", { expression: "devicePixelRatio" })]);
    const scale = 1 / (Number(dots?.result?.value) || 1);
    const clip = full
      ? { x: 0, y: 0, width: Math.ceil(page.width), height: Math.min(PICTURE_CEILING, Math.ceil(page.height)) }
      : { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.ceil(box.w), height: Math.min(PICTURE_CEILING, Math.ceil(box.h)) };
    const format = full ? "jpeg" : "png";
    const shot = await send(wc, "Page.captureScreenshot", { format, ...(full ? { quality: PICTURE_QUALITY } : {}), captureBeyondViewport: true, clip: { ...clip, scale } });
    return { ok: true, image: `data:image/${format};base64,${shot.data}`, cut: full && page.height > PICTURE_CEILING ? Math.ceil(page.height) : 0 };
  }

  async function pdf(wc, path) {
    await writeFile(path, await wc.printToPDF({ printBackground: true, preferCSSPageSize: true }));
    return { ok: true, path };
  }

  const menuStaysQuiet = (wcId, now = Date.now()) => now - (quietMenus.get(wcId) || 0) < 1500;

  return { act, upload, picture, pdf, menuStaysQuiet };
}

module.exports = { NAMED_KEYS, bitsOf, createSeatHands, editOf, keyOfLetter, modifiersOf, strokeOf };
