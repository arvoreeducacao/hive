import { cellOn } from "./cell-on.js";
import { $, esc, phrase } from "./core.js";
import { ask, bytes } from "./pod.js";
import { saveConfig } from "./brand-face.js";
import { waitHtml } from "./waiting.js";

const STORAGE_ROWS = {
  events: { title: "screen history of closed chats", says: "A closed chat that comes back from the archive brings its conversation, not its old screen." },
  videos: { title: "videos", says: "Videos the chats rendered." },
  shots: { title: "screenshots and pasted files of closed chats", says: "Screenshots and files dropped into chats that are closed." },
  scratch: { title: "temporary files of closed chats", says: "The folder a chat uses for drafts. It goes a day after the chat went quiet." },
  worktrees: { title: "repository copies nobody uses", says: "Copies untouched for 3 days with everything on GitHub. A copy with work that only this computer has always stays." },
  traces: { title: "records of slow moments", says: "What the Hive writes down to explain a slow or broken moment." },
  shelf: { title: "old copy of the team pages", says: "The pages live on the company Drive now, and nothing reads this copy." },
  stt: { title: "dictation model", says: "Kept: the dictation needs it." }
};

let storage = null;
let storageBusy = false;
let storageLost = false;

function storageRowHtml(row, biggest) {
  const words = STORAGE_ROWS[row.key];
  const share = biggest ? Math.max(1, Math.round((row.bytes / biggest) * 100)) : 0;
  const cleanable = row.key in { events: 1, videos: 1, shots: 1, scratch: 1, worktrees: 1, traces: 1 };
  const ctl = cleanable
    ? `<button class="ghost flip${row.cleaned ? " on" : ""}" type="button" data-storage-flip="${row.key}" aria-pressed="${row.cleaned ? "true" : "false"}" aria-label="${esc(phrase("clear {what} by itself", { what: phrase(words.title) }))}">${phrase(row.cleaned ? "on" : "off")}</button>`
    : row.key === "shelf" ? `<button class="ghost" type="button" data-storage-shelf>${phrase("delete the copy")}</button>` : "";
  return `<div class="set-row storage-row" data-storage="${row.key}"><div class="set-text"><span class="set-title">${esc(phrase(words.title))}</span><p class="set-says">${esc(phrase(words.says))}</p></div><div class="set-ctl"><span class="storage-size"><span>${esc(bytes(row.bytes))}</span><i class="track"><i style="width:${share}%"${cleanable && row.cleaned ? "" : ' class="kept"'}></i></i></span><span class="storage-act">${ctl}</span></div></div>`;
}

function storageSays() {
  if (!storage) return phrase("Once a day, and when the Hive opens. Nothing from an open chat is ever cleared. 0 turns this off.");
  if (!storage.days) return phrase("Off: nothing is cleared by itself. The Hive keeps {size} in ~/.hive.", { size: bytes(storage.total) });
  const last = storage.lastAt
    ? phrase("Last cleaned {when}, {size} freed.", { when: new Date(storage.lastAt).toLocaleString(), size: bytes(storage.lastFreed) })
    : phrase("Not cleaned yet.");
  return `${phrase("Once a day, and when the Hive opens. Nothing from an open chat is ever cleared.")} ${last} ${phrase("The Hive keeps {size} in ~/.hive.", { size: bytes(storage.total) })}`;
}

function paintStorage() {
  const list = $("storage-list");
  if (!list) return;
  $("storage-says").textContent = storageSays();
  $("storage-clean").disabled = storageBusy || !storage?.days;
  $("storage-clean").textContent = storageBusy ? phrase("clearing…") : phrase("clear now");
  if (!storage && storageLost) {
    list.innerHTML = `<div class="set-row storage-lost" role="alert"><div class="set-text"><span class="set-title">${phrase("Could not measure the storage")}</span></div><div class="set-ctl"><button class="ghost" type="button" data-storage-again>${phrase("try again")}</button></div></div>`;
    return;
  }
  if (!storage) { list.innerHTML = cellOn() ? waitHtml("rows", phrase("measuring…")) : `<p class="hint storage-wait">${phrase("measuring…")}</p>`; return; }
  const rows = storage.rows.filter((row) => STORAGE_ROWS[row.key] && (row.key !== "shelf" || (storage.shelf?.unused && row.bytes > 0)));
  const biggest = Math.max(1, ...rows.map((row) => row.bytes));
  list.innerHTML = rows.map((row) => storageRowHtml(row, biggest)).join("");
}

async function readStorage(path, options) {
  try {
    const said = await (await fetch(path, options)).json();
    if (said?.rows) storage = said;
    storageLost = !said?.rows;
  } catch {
    storageLost = true;
  }
}

async function pullStorage() {
  storageLost = false;
  if (!storage) paintStorage();
  await readStorage("/api/storage");
  paintStorage();
}

async function cleanStorageNow(at) {
  if (storageBusy) return;
  storageBusy = true;
  paintStorage();
  await readStorage("/api/storage/clean", { method: "POST" });
  storageBusy = false;
  paintStorage();
  if (at) at.focus();
}

async function flipStorageFolder(key) {
  const row = storage?.rows.find((one) => one.key === key);
  if (!row) return;
  row.cleaned = !row.cleaned;
  paintStorage();
  await saveConfig({ cleanupFolders: { [key]: row.cleaned } }).catch(() => {});
  pullStorage();
}

async function dropShelfCopy(button) {
  const yes = await ask(
    phrase("Delete the old copy of the team pages?"),
    phrase("{size} is freed. The pages stay on the company Drive; only the old copy on this computer goes.", { size: bytes(storage?.shelf?.bytes || 0) }),
    phrase("delete the copy"),
    { at: button.getBoundingClientRect() }
  );
  if (!yes) return;
  try { await fetch("/api/storage/shelf/remove", { method: "POST" }); } catch {}
  pullStorage();
}

$("storage-list")?.addEventListener("click", (ev) => {
  if (ev.target.closest("[data-storage-again]")) return pullStorage();
  const flip = ev.target.closest("[data-storage-flip]");
  if (flip) return flipStorageFolder(flip.dataset.storageFlip);
  const shelf = ev.target.closest("[data-storage-shelf]");
  if (shelf) return dropShelfCopy(shelf);
});

$("storage-clean")?.addEventListener("click", (ev) => cleanStorageNow(ev.currentTarget));

document.addEventListener("hive:pref-pane", (event) => { if (event.detail === (cellOn() ? "machines" : "conversation")) pullStorage(); });

export { STORAGE_ROWS, cleanStorageNow, paintStorage, pullStorage, storageSays };
