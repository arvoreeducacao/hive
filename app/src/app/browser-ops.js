import { fieldOf, endsOfDrag, selectField, setField } from "/assets/page-map.mjs";
import { chooseOption, phrase } from "./core.js";
import { browserAnswer, handStage, inThePage, noPageOf, pageOfSeat, reachInPage, tabTheToolsAreOn, typeAsAHand } from "./chat-and-panes.js";
import { handKeys, handPresses, handSays, handTo, sayPoint, sayTyping } from "./page-hand.js";
import { downloadsOf, waitForDownloads } from "./web-downloads.js";
import { answerQuestion, questionOn } from "./web-questions.js";

const FOCUS_SETTLE = 60;
const AFTER_AN_ANSWER = 250;
const LANDING_LOOK = 100;
const QUIET_LOOKS = 4;
const TICKS_ON = new Set(["true", "yes", "on", "1", "checked"]);
const TICKS_OFF = new Set(["false", "no", "off", "0", "", "unchecked"]);

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const saidOfField = (frame, ref) => frame.executeJavaScript(`(() => { const el = window.__hiveRefs?.get(${JSON.stringify(ref)}); const field = el?.el || el; return String(field?.getAttribute?.("aria-label") || field?.labels?.[0]?.textContent || field?.getAttribute?.("placeholder") || ""); })()`).catch(() => "");

async function clickOnField(name, frame, ref, saying) {
  const found = await reachInPage(name, frame, ref);
  if (found.error) return found;
  await handTo(handStage(name), found.at, saying);
  handPresses(handStage(name));
  const clicked = await window.seatBrowser.input(found.wcId, { kind: "click", x: found.at.x, y: found.at.y });
  return clicked?.error ? { error: clicked.error } : found;
}

async function writeInField(name, frame, ref, text) {
  const saying = handStage(name) ? sayTyping(await saidOfField(frame, ref)) : "";
  const kind = await inThePage(frame, fieldOf, ref);
  if (kind?.kind === "set") {
    const found = await reachInPage(name, frame, ref);
    if (found.error) return found;
    await handTo(handStage(name), found.at, saying);
    const done = await inThePage(frame, setField, ref, text);
    return done.error ? done : found;
  }
  const found = await clickOnField(name, frame, ref, saying);
  if (found.error) return found;
  await pause(FOCUS_SETTLE);
  await inThePage(frame, selectField, ref).catch(() => {});
  const typed = text
    ? await typeAsAHand(name, found.wcId, text, saying)
    : await window.seatBrowser.input(found.wcId, { kind: "key", key: "Delete" });
  return typed?.error ? { error: typed.error } : found;
}

async function runBrowserType(name, id, job) {
  const post = browserAnswer(id, name);
  const frame = await pageOfSeat(name);
  if (!frame) return post({ error: noPageOf(name) });
  try {
    const found = await writeInField(name, frame, job.ref, job.text);
    if (found.error) return post({ error: found.error });
    if (job.submit) {
      handKeys(handStage(name), "Enter");
      const sent = await window.seatBrowser.input(found.wcId, { kind: "key", key: "Enter" });
      if (sent && sent.error) return post({ error: sent.error });
      await pause(AFTER_AN_ANSWER);
    }
    post({ value: `typed into ${found.at.tag}${found.at.said ? ` "${found.at.said}"` : ""}${job.submit ? " and pressed Enter" : ""}` });
  } catch (err) {
    post({ error: String(err && err.message || err) });
  }
}

async function fillOne(name, frame, { ref, value }) {
  const field = await inThePage(frame, fieldOf, ref);
  if (field.error) return field;
  if (field.kind === "file") return { error: `${ref} takes a file — browser_upload hands one over` };
  if (field.kind === "choice") return inThePage(frame, chooseOption, ref, value);
  if (field.kind !== "tick") return writeInField(name, frame, ref, value);
  const said = value.trim().toLowerCase();
  if (!TICKS_ON.has(said) && !TICKS_OFF.has(said)) return { error: `${ref} is a ${field.radio ? "radio button" : "checkbox"}, so its value is true or false` };
  const on = TICKS_ON.has(said);
  if (field.on === on) return { ok: true };
  if (field.radio && !on) return { error: `${ref} is a radio button — choose another one of the group instead of turning it off` };
  const clicked = await clickOnField(name, frame, ref, sayPoint(""));
  if (clicked.error) return clicked;
  await pause(FOCUS_SETTLE);
  const now = await inThePage(frame, fieldOf, ref);
  return now.error || now.on === on ? { ok: true } : { error: `${ref} did not take the click — look at the page with browser_snapshot` };
}

async function runBrowserForm(name, id, job) {
  const post = browserAnswer(id, name);
  const frame = await pageOfSeat(name);
  if (!frame) return post({ error: noPageOf(name) });
  const done = [];
  try {
    for (const { ref, value } of job.fields) {
      const one = await fillOne(name, frame, { ref: String(ref), value: String(value) });
      if (one.error) return post({ error: `${done.length ? `filled ${done.join(", ")}, then stopped: ` : ""}${one.error}` });
      done.push(ref);
    }
    post({ value: `filled ${done.length} field${done.length === 1 ? "" : "s"}: ${done.join(", ")}` });
  } catch (err) {
    post({ error: String(err && err.message || err) });
  }
}

async function runBrowserDrag(name, id, job) {
  const post = browserAnswer(id, name);
  const frame = await pageOfSeat(name);
  if (!frame) return post({ error: noPageOf(name) });
  if (!window.seatBrowser) return post({ error: "driving a page needs the desktop app" });
  try {
    const ends = await inThePage(frame, endsOfDrag, String(job.from), String(job.to));
    if (ends.error) return post({ error: ends.error });
    const said = ends.from.said || ends.from.tag;
    await handTo(handStage(name), ends.from, phrase("Dragging"));
    handPresses(handStage(name));
    const done = await window.seatBrowser.input(frame.getWebContentsId(), { kind: "drag", from: { x: ends.from.x, y: ends.from.y }, to: { x: ends.to.x, y: ends.to.y } });
    if (done && done.error) return post({ error: done.error });
    await handTo(handStage(name), ends.to, phrase("Dragging"));
    await pause(AFTER_AN_ANSWER);
    post({ value: `dragged "${said}" onto "${ends.to.said || ends.to.tag}" — browser_snapshot shows whether the page took it` });
  } catch (err) {
    post({ error: String(err && err.message || err) });
  }
}

async function runBrowserDialog(name, id, job) {
  const post = browserAnswer(id, name, { calm: true });
  const one = questionOn(name);
  if (!one) return post({ error: "no page of this chat has an alert or a question open" });
  const done = await answerQuestion(one, { ok: job.accept !== false, text: job.text === undefined ? one.value || "" : String(job.text) });
  if (done.error) return post({ error: done.error });
  await pause(AFTER_AN_ANSWER);
  if (one.kind === "passkey") return post({ value: "canceled the passkey request — the page goes on without it" });
  post({ value: `answered ${job.accept === false && one.kind !== "alert" ? "Cancel" : "OK"} to "${one.text}"` });
}

async function runBrowserDownloads(name, id, job) {
  const post = browserAnswer(id, name, { calm: true, plain: true });
  const list = await waitForDownloads(name, Number(job.seconds) || 0);
  post({ value: { list } });
}

async function runBrowserPdf(name, id) {
  const post = browserAnswer(id, name, { plain: true });
  const frame = await pageOfSeat(name);
  if (!frame) return post({ error: noPageOf(name) });
  if (!window.seatBrowser?.pdf) return post({ error: "saving a page needs the desktop app" });
  try {
    handSays(handStage(name), phrase("Saving the page as PDF"));
    const done = await window.seatBrowser.pdf(frame.getWebContentsId());
    if (done.error) return post({ error: done.error });
    const { id: at, name: file, path, bytes } = done.download;
    post({ value: { list: [{ id: at, name: file, path, state: "done", bytes, total: bytes, from: "" }] } });
  } catch (err) {
    post({ error: String(err && err.message || err) });
  }
}

async function runBrowserLanded(name, id, job) {
  const post = browserAnswer(id, name, { plain: true });
  const until = Date.now() + (Number(job.seconds) || 5) * 1000;
  let quiet = 0;
  while (Date.now() < until) {
    await pause(LANDING_LOOK);
    const { tab, frame } = tabTheToolsAreOn(name);
    const got = downloadsOf(name).find((one) => one.at >= (tab?.since || 0) && (!tab || one.tab === tab.id));
    if (got) return post({ value: { download: { name: got.file, state: got.state, path: got.path } } });
    if (!tab || !frame || (frame.dataset.here !== tab.url && tab.kind !== "artifact")) continue;
    if (tab.wrong) return post({ value: { wrong: tab.wrong } });
    let busy = true;
    try { busy = frame.isLoading(); } catch {}
    quiet = busy ? 0 : quiet + 1;
    if (tab.settled >= tab.since || quiet >= QUIET_LOOKS) return post({ value: { url: frame.getURL?.() || tab.url, title: frame.getTitle?.() || tab.title || "" } });
  }
  post({ value: {} });
}

export { fillOne, runBrowserDialog, runBrowserDownloads, runBrowserDrag, runBrowserForm, runBrowserLanded, runBrowserPdf, runBrowserType, writeInField };
