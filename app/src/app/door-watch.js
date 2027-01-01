import { cellOn } from "./cell-on.js";
import { earcon, showNotice } from "./chimes-and-notices.js";
import { toast } from "./composer-toast.js";
import { phrase } from "./core.js";
import { openPortaria, portariaOnScreen, pullPortaria } from "./pod.js";

const CARD_STAYS_MS = 20000;

const TOLD_KEY = "hive.doorTold";

const TOLD_FOR_MS = 24 * 60 * 60 * 1000;

const TOLD_MAX = 40;

const told = new Map(toldBefore());

const markOf = (one) => `${one.fingerprint}|${one.check}`;

const toldLately = (one) => Date.now() - (told.get(markOf(one)) || 0) < TOLD_FOR_MS;

function toldBefore() {
  try {
    const kept = JSON.parse(localStorage.getItem(TOLD_KEY) || "[]");
    return kept.filter((one) => Array.isArray(one) && Date.now() - one[1] < TOLD_FOR_MS);
  } catch {
    return [];
  }
}

function keepTold(rows) {
  for (const one of rows) told.set(markOf(one), Date.now());
  try { localStorage.setItem(TOLD_KEY, JSON.stringify([...told].slice(-TOLD_MAX))); } catch {}
}

const deviceSaid = (one) => ({
  title: phrase("{name} wants to read your chats", { name: one.name }),
  text: cellOn()
    ? phrase("Allow it in Devices and people. The code on it must be {code}.", { code: one.check })
    : phrase("allow it under who gets in · the code on it must be {code}", { code: one.check })
});

const serviceSaid = (one) => ({
  title: phrase("{name} wants to open new chats for you", { name: one.name }),
  text: cellOn()
    ? phrase("Allow it in Devices and people, only if you connected it yourself.")
    : phrase("allow it under who gets in · only if you connected it yourself")
});

const screenSaid = (one) => ({
  title: phrase("{name} wants to open this Hive", { name: one.name }),
  text: deviceSaid(one).text
});

const SAID = { service: serviceSaid, screen: screenSaid };

function takeWaiting(rows) {
  const asking = Array.isArray(rows) ? rows : [];
  const fresh = asking.filter((one) => !toldLately(one));
  if (!fresh.length) return;
  keepTold(fresh);
  if (portariaOnScreen()) return void pullPortaria();
  earcon("asked");
  for (const one of fresh) {
    const { title, text } = (SAID[one.kind] || deviceSaid)(one);
    toast({ title, description: text, tone: "info", stays: CARD_STAYS_MS });
    showNotice(title, text, `door-${one.fingerprint}`, openPortaria);
  }
}

export { takeWaiting };
