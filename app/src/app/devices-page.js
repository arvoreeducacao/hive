import { phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { macsModel } from "./other-macs.js";
import { ptAgo, ptIn, ptLeft } from "./pod.js";
import { sentence } from "./sentence.js";

const ICONS = { phone: "smartphone", mac: "laptop", pod: "cloud", service: "plug", screen: "laptop" };

const seen = (at) => phrase("Seen {when}", { when: ptAgo(at) });

const joined = (...parts) => parts.filter(Boolean).join(" · ");

const whole = (code) => String(code || "").replaceAll(" ", "\u00a0");

function waitingSaid(one) {
  if (one.kind === "service") return phrase("It will only open new chats");
  if (one.hosted) return phrase("Your server will read the chats that the T3 Code app shows");
  if (one.kind === "screen") return joined(phrase("It will open this whole Hive, with the files and the terminal"), phrase("The code on it must be {code}", { code: whole(one.check) }));
  return phrase("The code on it must be {code}", { code: whole(one.check) });
}

function deviceSaid(one) {
  if (one.waiting) return joined(one.changed ? phrase("Its keys changed since you allowed it") : phrase("Waiting for you to allow it"), waitingSaid(one));
  if (one.hosted) return joined(phrase("The T3 Code app"), phrase("Your server reads the chats it shows"));
  if (one.kind === "phone") return joined(one.app ? phrase("With the {name} app", { name: one.app }) : "", one.online ? phrase("Reading now") : seen(one.lastSeen));
  if (one.kind === "service") return phrase("Only opens new chats");
  if (one.kind === "screen") return joined(phrase("Opens this whole Hive"), one.online ? phrase("Connected now") : seen(one.lastSeen));
  if (one.here) return one.check ? joined(one.name, phrase("Its code is {code}", { code: one.check })) : one.name;
  if (one.fromFile) return phrase("In the trust file, never came in");
  return joined(one.kind === "pod" ? phrase("Server") : phrase("Your other computer"), one.lastSeen ? seen(one.lastSeen) : "");
}

const dropAct = (op, key, name) => ({ key: op, op, dataKey: key, say: phrase("Remove"), label: phrase("Remove {name}", { name }) });

const allowAct = (one) => ({ key: "allow", op: "allow", dataKey: one.fingerprint, dataCheck: one.check, say: phrase("Allow"), label: phrase("Allow {name}", { name: one.name }) });

const deviceRank = (one) => (one.waiting ? 2 : one.here ? 1 : 0);

function deviceRow(one) {
  const goes = ["phone", "service", "screen"].includes(one.kind) || one.waiting;
  return {
    key: one.fingerprint, icon: lucide(ICONS[one.kind] || "laptop"),
    title: one.here ? phrase("This computer") : one.name, said: deviceSaid(one),
    state: one.here ? phrase("On now") : "",
    acts: [...(one.waiting ? [allowAct(one)] : []), ...(goes ? [dropAct("revoke", one.fingerprint, one.name)] : [])]
  };
}

function personRow(one) {
  const name = one.name && one.name !== "peer" ? one.name : one.fingerprint.slice(7, 19);
  return {
    key: `peer:${one.fingerprint}`, icon: "", title: sentence(name),
    said: one.fromFile ? phrase("In the signers file, never came in") : phrase("Sees the names of your chats and can ask for the keyboard"),
    state: "", acts: [dropAct("forget", one.fingerprint, name)]
  };
}

function inviteRow(one) {
  return {
    key: `invite:${one.link}`, icon: lucide("users"), title: phrase("Open invite"),
    said: phrase("Works once, closes {when}", { when: ptIn(one.expiresAt) }),
    state: "",
    acts: [
      { key: "copy", op: "copy", dataLink: one.link, say: phrase("Copy the link"), label: phrase("Copy the link") },
      { key: "cancel", op: "cancel", dataLink: one.link, say: phrase("Cancel"), label: phrase("Cancel this invite") }
    ]
  };
}

const screenLink = (host, code) => (host ? `${new URL(host).origin}/#code=${code}` : "");

function screenCode(pairing, host, left) {
  const copies = screenLink(host, pairing.code);
  return {
    num: pairing.code, link: "", copies, copySay: phrase("Copy the link"), copiedSay: phrase("The link is copied. Paste it in the Hive of the other computer."), closeSay: phrase("Cancel"),
    say: phrase("On the other computer, open the Hive, choose Use the Hive of another computer and paste the link."),
    left: phrase("Works once, for {left}", { left })
  };
}

function codeModel() {
  const { pairing, phone = {} } = st.portaria;
  if (!pairing) return null;
  const left = ptLeft(pairing.expiresAt);
  const page = phone.host ? phone.host.replace(/\/sync$/, "/phone/") : "";
  const service = pairing.kind === "service";
  if (pairing.kind === "screen") return screenCode(pairing, phone.host, left);
  const link = !service && page ? `${page}?code=${pairing.code}#token=${pairing.code}` : "";
  return {
    num: pairing.code, link, qrSay: phrase("QR code that pairs the phone"), closeSay: phrase("Cancel"),
    say: service
      ? phrase("Give the service this code and the address {url}.", { url: phone.host || "/sync" })
      : page ? phrase("Point the camera of the phone here, or open {url} and type the code.", { url: page }) : phrase("Open the address of your Hive on the phone and type the code."),
    left: phrase("Works once, for {left}", { left })
  };
}

function devicesPageModel() {
  const base = { cell: true, zones: false, title: phrase("Devices and people"), waiting: "", lost: null, code: null, devices: [], people: [], said: st.portariaSaid, macs: macsModel() };
  if (!st.portaria) return { ...base, waiting: phrase("reading…") };
  if (st.portaria.error) return { ...base, lost: { title: phrase("Could not read your devices"), said: sentence(phrase(st.portaria.error)), again: phrase("Try again") } };
  const { devices = [], peers = [], invites = [], phone = {} } = st.portaria;
  return {
    ...base, code: codeModel(),
    devicesSay: phrase("Devices"), devices: [...devices].sort((a, b) => deviceRank(b) - deviceRank(a)).map(deviceRow),
    devicesNone: phrase("No device of yours is here yet."),
    behind: phone.error ? phrase("The phones could not be listed: {why}", { why: phone.error }) : phone.why || "",
    peopleSay: phrase("People"), people: [...peers.map(personRow), ...invites.map(inviteRow)],
    peopleNone: phrase("Nobody else sees your chats."),
    pairSay: phrase("Connect a phone"), inviteSay: phrase("Invite a person"), serviceSay: phrase("Connect a service"), screenSay: phrase("Connect another computer")
  };
}

const DROP_SAYS = {
  revoke: ["Remove this device?", "It stops reading your chats now. To come back it needs a new code."],
  forget: ["Remove this person?", "They stop seeing your chats now. To come back they need a new invite."],
  "mac-forget": ["Remove this computer?", "Its Hive stops opening here now. To come back it needs a new link."],
  cancel: ["Cancel this invite?", "The link stops working now."]
};

const dropQuestion = (op) => DROP_SAYS[op].map((one) => phrase(one));

export { devicesPageModel, dropQuestion, screenLink };
