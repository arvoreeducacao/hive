import { closeSeatPicker, paintPills, refreshCatalog } from "./chat-and-panes.js";
import { svCmd } from "./chat-stretches.js";
import { esc, phrase, raycastOn } from "./core.js";
import { pull } from "./focus-navigation.js";
import { providerName } from "./providers.js";
import { refreshContext } from "./structured-seats.js";

const TRANSFER_STEP = { preparing: "2/3", starting: "3/3" };

const PROVIDER_WORDS = {
  labels: {
    waiting: "waiting for the current turn before changing providers…",
    preparing: "preparing the conversation for {agent}…",
    starting: "connecting to {agent}…",
    recovering: "restoring the previous provider…"
  },
  failed: "could not change providers: {error}",
  cancel: "cancel provider change"
};

const FRESH_WORDS = {
  labels: {
    waiting: "waiting for the current turn before starting fresh…",
    preparing: "saving the conversation for the fresh start…",
    starting: "starting a new session…",
    recovering: "restoring the previous session…"
  },
  failed: "could not start fresh: {error}",
  cancel: "cancel the fresh start"
};

export function providerTransferState(e, job) {
  e.providerTransfer = job && !["done", "failed"].includes(job.phase) ? job : null;
  const composer = e.host.querySelector(".sv-composer");
  let status = e.host.querySelector(".sv-provider-transfer");
  if (!status && job) {
    status = document.createElement("div");
    status.className = "sv-provider-transfer";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    composer?.before(status);
  }
  if (!status) return;
  const words = job?.fresh ? FRESH_WORDS : PROVIDER_WORDS;
  const labels = words.labels;
  if (raycastOn()) return paintTransferBar(e, job, status, composer, words);
  if (status.classList.contains("failed")) status.classList.remove("failed");
  status.textContent = job?.phase === "failed" ? phrase(words.failed, { error: job.error })
    : e.providerTransfer ? phrase(labels[job.phase] || labels.preparing, { agent: providerName(job.agent) }) : "";
  status.hidden = !status.textContent;
  if (job?.phase === "waiting") {
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = phrase(words.cancel);
    cancel.addEventListener("click", () => svCmd(e, { type: "control", op: "cancelTransfer" }));
    status.appendChild(cancel);
  }
  composer?.setAttribute("aria-busy", e.providerTransfer ? "true" : "false");
}

function paintTransferBar(e, job, status, composer, words) {
  const labels = words.labels;
  const failed = job?.phase === "failed";
  const said = failed ? phrase(words.failed, { error: esc(job.error || "") })
    : e.providerTransfer ? phrase(labels[job.phase] || labels.preparing, { agent: `<b>${esc(providerName(job.agent))}</b>` }) : "";
  status.hidden = !said;
  status.classList.toggle("failed", failed);
  if (!said) {
    status.textContent = "";
    return void composer?.setAttribute("aria-busy", "false");
  }
  const mark = failed ? `<svg class="warn" aria-hidden="true"><use href="#i-warn"/></svg>` : `<i class="spin" aria-hidden="true"></i>`;
  const step = TRANSFER_STEP[job.phase] ? `<span class="r">${TRANSFER_STEP[job.phase]}</span>` : "";
  status.innerHTML = `${mark}<span class="tx">${said}</span>${step}`;
  if (job.phase === "waiting") {
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.innerHTML = `${phrase(words.cancel)}<span class="rc-key">esc</span>`;
    cancel.addEventListener("click", () => svCmd(e, { type: "control", op: "cancelTransfer" }));
    status.appendChild(cancel);
  }
  if (failed && (job.fresh || (job.agent && job.model))) {
    const again = document.createElement("button");
    again.type = "button";
    again.textContent = phrase("Try again");
    again.addEventListener("click", () => job.fresh ? startFresh(e) : switchSeatProvider(e, job.agent, job.model));
    status.appendChild(again);
  }
  composer?.setAttribute("aria-busy", e.providerTransfer ? "true" : "false");
}

function finishTransfer(e, job) {
  providerTransferState(e, job);
  if (!job.fresh) {
    const selected = job.phase === "done" ? job : job.source;
    if (selected) { e.agent = selected.agent; e.model = selected.model; }
    e.catalog = null;
    e.catalogPull = null;
    e.catalogError = "";
    e.effort = "";
    e.account = undefined;
    paintPills(e);
    const refreshed = refreshCatalog(e, true);
    refreshContext(e);
    pull();
    return refreshed;
  }
  refreshContext(e);
  pull();
  return Promise.resolve();
}

function resetTransferWatch(e) {
  const epoch = (e.transferEpoch || 0) + 1;
  e.transferEpoch = epoch;
  e.transferSettled = null;
  e.transferWatch = null;
  const wake = e.transferWake;
  e.transferWake = null;
  if (wake) wake(null);
  return epoch;
}

function transferPause(e, ms) {
  return new Promise((done) => {
    const wake = (job) => {
      clearTimeout(timer);
      if (e.transferWake === wake) e.transferWake = null;
      done(job);
    };
    const timer = setTimeout(() => {
      if (e.transferWake === wake) e.transferWake = null;
      done(null);
    }, ms);
    e.transferWake = wake;
  });
}

export function settleProviderTransfer(e, { fresh = false, agent = "", model = "" } = {}) {
  const current = e.providerTransfer;
  if (!current || !!current.fresh !== !!fresh) return false;
  const job = {
    ...current,
    ...(agent ? { agent } : {}),
    ...(model ? { model } : {}),
    phase: "done"
  };
  e.transferEpoch = (e.transferEpoch || 0) + 1;
  e.transferSettled = job;
  const wake = e.transferWake;
  e.transferWake = null;
  if (wake) wake(job);
  void finishTransfer(e, job);
  return true;
}

export async function watchProviderTransfer(e) {
  if (e.transferWatch) return e.transferWatch;
  const run = (async () => {
    while (e.host.isConnected || (e.providerTransfer && e.ws?.readyState === 1)) {
      const epoch = e.transferEpoch || 0;
      const result = await svCmd(e, { type: "control", op: "transferStatus" });
      if ((e.transferEpoch || 0) !== epoch) {
        const settled = e.transferSettled;
        if (settled) e.transferSettled = null;
        return settled || null;
      }
      if (!result?.ok) {
        if (!e.providerTransfer) return null;
        const settled = await transferPause(e, 1500);
        if (settled) { e.transferSettled = null; return settled; }
        continue;
      }
      const job = result.data;
      if (!job) { providerTransferState(e, null); return null; }
      const wasChanging = !!e.providerTransfer;
      if (["done", "failed"].includes(job.phase)) {
        if (!wasChanging) { providerTransferState(e, job); return job; }
        await finishTransfer(e, job);
        return job;
      }
      providerTransferState(e, job);
      const settled = await transferPause(e, 1000);
      if (settled) { e.transferSettled = null; return settled; }
    }
    return null;
  })();
  e.transferWatch = run;
  try { return await run; }
  finally { if (e.transferWatch === run) e.transferWatch = null; }
}

export async function switchSeatProvider(e, agent, model) {
  closeSeatPicker(e);
  if (e.providerTransfer) return;
  const epoch = resetTransferWatch(e);
  providerTransferState(e, { agent, model, phase: "preparing" });
  const result = await svCmd(e, { type: "control", op: "switchProvider", agent, model });
  if ((e.transferEpoch || 0) !== epoch) return;
  if (!result?.ok && !result?.silent) {
    providerTransferState(e, { phase: "failed", error: result.error || phrase("the session did not answer") });
    return;
  }
  if (result?.data && !["done", "failed"].includes(result.data.phase)) providerTransferState(e, result.data);
  void watchProviderTransfer(e);
}

export async function startFresh(e, { clean = false } = {}) {
  closeSeatPicker(e);
  if (e.providerTransfer) return null;
  const epoch = resetTransferWatch(e);
  providerTransferState(e, { agent: e.agent, fresh: true, phase: "preparing" });
  const result = await svCmd(e, { type: "control", op: "startFresh", ...(clean ? { clean: true } : {}) });
  if ((e.transferEpoch || 0) !== epoch) {
    const settled = e.transferSettled;
    if (settled) e.transferSettled = null;
    return settled || { fresh: true, phase: "done" };
  }
  if (!result?.ok && !result?.silent) {
    const failed = { fresh: true, phase: "failed", error: result.error || phrase("the session did not answer") };
    providerTransferState(e, failed);
    return failed;
  }
  if (result?.data && !["done", "failed"].includes(result.data.phase)) providerTransferState(e, result.data);
  return watchProviderTransfer(e);
}
