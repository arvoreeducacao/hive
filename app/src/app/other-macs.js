import { apiGet, apiPost, phrase, st } from "./core.js";
import { lucide } from "./lucide.js";

const FORM = { open: false, link: "", code: "", asksCode: false, busy: false, why: "" };

st.macs = [];
st.macForm = { ...FORM };
st.macStuck = "";

const opensMacs = () => !!window.hiveOtherMac?.open;

function whyNot(reason) {
  if (reason === "address") return phrase("That is not a link of the Hive. Copy it again on the other computer.");
  if (reason === "wrong-code") return phrase("That code does not work any more. Make a new one on the other computer.");
  if (reason === "not-a-computer") return phrase("That code is for a phone or a service. On the other computer, choose Connect another computer.");
  if (reason === "network") return phrase("The server did not answer. Check the internet of this computer and try again.");
  return phrase("The two computers did not connect. Make a new code and try again.");
}

async function connectMac({ link, code = "" }) {
  const said = await fetch("/api/macs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: link, code }) })
    .then((response) => response.json())
    .catch(() => ({ reason: "network" }));
  if (said.mac) return { mac: said.mac };
  if (said.reason === "no-code") return { asksCode: true };
  return { why: whyNot(said.reason) };
}

async function openMac(id) {
  const said = await window.hiveOtherMac.open(id).catch(() => null);
  st.macStuck = said?.ok ? "" : id;
  return !!said?.ok;
}

async function pullMacs() {
  if (!opensMacs()) return;
  const said = await apiGet("/api/macs").catch(() => null);
  if (said?.macs) st.macs = said.macs;
}

const forgetMac = (id) => apiPost("/api/macs/forget", { id }).catch(() => ({}));

function macSaid(one) {
  if (st.macStuck === one.id && one.state !== "gone") return phrase("Its window did not open. Try again.");
  if (one.state === "up") return phrase("Connected");
  if (one.state === "waiting") return phrase("Allow this computer there. The code must be {code}", { code: one.check });
  if (one.state === "off") return phrase("It is not taking other computers now");
  if (one.state === "gone") return phrase("It does not know this computer any more. Connect it again with a new link.");
  return phrase("It is not answering. It has to be on, with the Hive open.");
}

function macRow(one) {
  return {
    key: `mac:${one.id}`, icon: lucide("laptop"), title: one.name, said: macSaid(one), state: "",
    acts: [
      ...(one.state === "gone" ? [] : [{ key: "mac-open", op: "mac-open", dataKey: one.id, say: phrase("Open"), label: phrase("Open the Hive of {name}", { name: one.name }) }]),
      { key: "mac-forget", op: "mac-forget", dataKey: one.id, say: phrase("Remove"), label: phrase("Remove {name}", { name: one.name }) }
    ]
  };
}

function macsModel() {
  if (window.hiveVisit?.home) return { say: phrase("This window"), rows: [], none: phrase("It shows the Hive of another computer. What you do here happens there."), homeSay: phrase("Use this computer"), form: null };
  if (!opensMacs()) return null;
  const form = st.macForm;
  return {
    say: phrase("Computers you open here"), rows: st.macs.map(macRow), none: phrase("Your chats of another computer can open here, with the same screens."),
    connectSay: phrase("Use the Hive of another computer"),
    form: form.open ? {
      ...form, linkSay: phrase("The link that the other computer shows"), codeSay: phrase("The code that the other computer shows"),
      goSay: form.busy ? phrase("Connecting…") : phrase("Connect"), closeSay: phrase("Cancel"),
      help: phrase("On the other computer, open Devices and people and choose Connect another computer.")
    } : null
  };
}

const setMacForm = (more) => { st.macForm = { ...st.macForm, ...more }; };

const closeMacForm = () => { st.macForm = { ...FORM }; };

async function sendMacForm() {
  const { link, code, busy } = st.macForm;
  if (busy || !link.trim()) return null;
  setMacForm({ busy: true, why: "" });
  const said = await connectMac({ link, code });
  if (said.mac) closeMacForm();
  else setMacForm({ busy: false, asksCode: st.macForm.asksCode || !!said.asksCode, why: said.why || "" });
  return said.mac || null;
}

export { closeMacForm, connectMac, forgetMac, macsModel, openMac, opensMacs, pullMacs, sendMacForm, setMacForm };
