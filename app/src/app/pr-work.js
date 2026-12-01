import { phrase, st } from "./core.js";
import { focusSeat, pull } from "./focus-navigation.js";
import { jobName, justCreated } from "./leader-key.js";
import { render } from "./arrange.js";
import { saveBlocks } from "./blocks.js";

const WORK_POLL_MS = 500;
const WORK_GIVE_UP_MS = 5 * 60 * 1000;
const PHASE_SAYS = { branch: "Fetching the branch…", chat: "Opening the chat…" };

const working = { key: "", phase: "", trouble: "", troubleKey: "" };

const failed = (wrong) => ({ error: String(wrong?.message || wrong) });

const askJson = (url, init) => fetch(url, init).then((answer) => answer.json()).catch(failed);

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function followWork(said, repaint) {
  const giveUp = Date.now() + WORK_GIVE_UP_MS;
  while (said?.state === "working") {
    if (said.phase && said.phase !== working.phase) {
      working.phase = said.phase;
      repaint();
    }
    if (Date.now() > giveUp) return { error: phrase("the chat did not open") };
    await pause(WORK_POLL_MS);
    said = await askJson(`/api/prs/work?id=${encodeURIComponent(said.work)}`);
  }
  return said;
}

async function openWorkChat(p, intent, place = "worktree", repaint = render) {
  if (working.key) return;
  Object.assign(working, { key: p.key, phase: intent === "explain" ? "chat" : "branch", trouble: "", troubleKey: "" });
  repaint();
  const started = await askJson("/api/prs/work", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: p.key, intent, place }) });
  const said = await followWork(started, repaint);
  working.key = "";
  working.phase = "";
  if (said?.state !== "done") {
    working.trouble = said?.error || phrase("the chat did not open");
    working.troubleKey = p.key;
    repaint();
    return false;
  }
  const jobKey = `job:${said.id}`;
  if (said.name) jobName.set(said.id, said.name);
  justCreated.set(said.id, Date.now());
  const block = st.blocks[st.block];
  if (block && !block.keys.includes(jobKey)) block.keys.push(jobKey);
  saveBlocks();
  st.open = jobKey;
  render();
  await pull();
  focusSeat(jobKey);
  render();
  return true;
}

const workTrouble = (p) => (working.troubleKey === p?.key ? working.trouble : "");

const workBusy = (p) => working.key === p?.key;

const workSay = () => phrase(PHASE_SAYS[working.phase] || PHASE_SAYS.chat);

export { openWorkChat, workBusy, workSay, workTrouble };
