import { esc, phrase } from "./core.js";
import { lucide } from "./lucide.js";
import { encode } from "../vendor/uqr.mjs";

const FAILED = {
  none: (one) => phrase("This phone has no passkey for {host}.", one),
  declined: () => phrase("The phone did not approve."),
  late: () => phrase("The code expired."),
  lost: () => phrase("The connection with the phone dropped."),
  unsupported: (one) => phrase("This phone cannot save a passkey for {host}.", one),
  strange: () => phrase("It did not work this time.")
};

const RADIO = {
  off: () => phrase("Turn on the Bluetooth of this Mac. The phone uses it to know that you are near."),
  denied: () => phrase("Let the Hive use Bluetooth in System Settings, so that it can find your phone."),
  missing: () => phrase("This Mac has no Bluetooth, and the phone needs it to know that you are near.")
};

const STEPS = {
  scan: () => phrase("Scan the code with your phone's camera, with its Bluetooth on."),
  found: () => phrase("Phone found. Connecting…"),
  approve: () => phrase("Now approve on your phone."),
  chrome: (one) => phrase("Go on in {browser}.", one),
  failed: (one) => (FAILED[one.why] || FAILED.strange)(one)
};

const FACES = { off: "bluetoothOff", denied: "bluetoothOff", missing: "bluetoothOff", failed: "warning", chrome: "globe" };

const blockedBy = (one) => (one.step === "scan" && RADIO[one.radio] ? one.radio : "");
const passkeyWords = (one) => (RADIO[blockedBy(one)] || STEPS[one.step] || STEPS.scan)(one);

function codeSvg(code) {
  const { size, data } = encode(code, { border: 3, ecc: "L" });
  let d = "";
  data.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x} ${y}h1v1h-1z`; }));
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="${esc(phrase("QR code to scan with your phone"))}"><path d="${d}"/></svg>`;
}

function passkeyCard(one, send) {
  const el = document.createElement("section");
  el.className = "web-ask";
  const title = one.making ? phrase("Save a passkey of {host} on your phone", { host: one.host }) : phrase("Sign in to {host} with your phone", { host: one.host });
  el.innerHTML = `<form class="web-ask-card web-key" role="dialog" tabindex="-1" aria-labelledby="${one.id}-who" aria-describedby="${one.id}-text"><h3 class="web-key-title" id="${one.id}-who">${esc(title)}</h3><div class="web-key-stage"></div><p class="web-key-text" id="${one.id}-text" role="status"></p><div class="web-ask-do"><button type="button" class="web-ask-no" data-way="stop">${esc(phrase("Cancel"))}</button><button type="button" class="web-ask-no" data-way="chrome">${esc(phrase("Use {browser}", { browser: one.browser }))}</button><button type="submit" class="web-ask-yes"></button></div></form>`;
  const stage = el.querySelector(".web-key-stage");
  const text = el.querySelector(".web-key-text");
  const main = el.querySelector(".web-ask-yes");
  let painted = "";

  el.refresh = () => {
    const blocked = blockedBy(one);
    const code = one.step === "scan" && !blocked ? one.code : "";
    const face = code || FACES[blocked || one.step] || "smartphone";
    el.dataset.step = blocked ? "blocked" : one.step || "scan";
    if (painted !== face) {
      painted = face;
      stage.innerHTML = code ? codeSvg(code) : lucide(face);
    }
    const words = passkeyWords(one);
    if (text.textContent !== words) text.textContent = words;
    const act = one.step === "failed" ? ["again", phrase("Try again")] : blocked === "denied" ? ["settings", phrase("Open System Settings")] : null;
    main.hidden = !act;
    main.dataset.way = act?.[0] || "";
    main.textContent = act?.[1] || "";
    el.querySelector('[data-way="chrome"]').hidden = !one.browser || !["scan", "failed"].includes(one.step);
  };
  el.leave = () => send({ ok: false });
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    const way = event.target.closest("button[type=button]")?.dataset.way;
    if (way) send({ way: way === "stop" ? "" : way });
  });
  el.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (main.dataset.way) send({ way: main.dataset.way });
  });
  el.refresh();
  return el;
}

export { passkeyCard, passkeyWords };
