const SPARE_EVERY_MS = 60000;

const SPARE_SETTLE_MS = 120;

let asked = { key: "", at: 0 };

let settling = null;

function tellTheServer(body) {
  return fetch("/api/spare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
}

function spareIsDue(last, { key, touched = false, now }) {
  if (last.key !== key) return true;
  return touched && now - last.at >= SPARE_EVERY_MS;
}

function warmDraft(id, payload, { touched = false, now = Date.now() } = {}) {
  const { prompt: unsaid, images: unseen, name: unnamed, ...choices } = payload;
  const key = `${id}|${JSON.stringify(choices)}`;
  if (!spareIsDue(asked, { key, touched, now })) return false;
  asked = { key, at: now };
  clearTimeout(settling);
  settling = setTimeout(() => { settling = null; tellTheServer(choices); }, SPARE_SETTLE_MS);
  return true;
}

function sendingDraft() {
  clearTimeout(settling);
  settling = null;
}

function coolDraft(id) {
  if (!asked.key.startsWith(`${id}|`)) return false;
  sendingDraft();
  asked = { key: "", at: 0 };
  tellTheServer({ drop: true });
  return true;
}

export { SPARE_EVERY_MS, SPARE_SETTLE_MS, coolDraft, sendingDraft, spareIsDue, warmDraft };
