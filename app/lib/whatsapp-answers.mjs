import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { WHATSAPP_DIR } from "./env.mjs";

const MEDIA = { audio: "audio", voice_note: "voice message", image: "picture", video: "video", sticker: "sticker", document: "file" };
const ADDRESS = /^[\w.:-]+@(?:s\.whatsapp\.net|lid|g\.us)$/;
const READ_AT_MOST = 60;

export const whatsappFolder = (env = process.env) => env.WHATSAPP_MCP_DATA_DIR || WHATSAPP_DIR;

export function whatsappTarget(raw) {
  const said = String(raw || "").trim();
  if (ADDRESS.test(said)) return said;
  const digits = said.replace(/[\s().+-]/g, "");
  return /^\d{8,15}$/.test(digits) ? `${digits}@s.whatsapp.net` : "";
}

export function sameNumber(address) {
  const [digits, host] = String(address).split("@");
  if (host !== "s.whatsapp.net") return [address];
  const long = /^55(\d{2})9(\d{8})$/.exec(digits);
  const short = /^55(\d{2})(\d{8})$/.exec(digits);
  const other = long ? `55${long[1]}${long[2]}` : short ? `55${short[1]}9${short[2]}` : "";
  return other ? [address, `${other}@${host}`] : [address];
}

export function whatsappListening(folder, alive = (pid) => process.kill(pid, 0)) {
  let pid = 0;
  try { pid = Number(JSON.parse(readFileSync(join(folder, "daemon.json"), "utf8")).pid) || 0; } catch { return true; }
  if (!pid) return true;
  try { alive(pid); return true; } catch (wrong) { return wrong?.code === "EPERM"; }
}

async function openStore(folder, sqlite) {
  const file = join(folder || "", "messages.db");
  if (!folder || !existsSync(file)) throw new Error("WhatsApp is not connected on this machine: connect it with its own tools first");
  if (!whatsappListening(folder)) throw new Error("WhatsApp is not listening on this machine: call one of its tools to start it");
  const { DatabaseSync } = await sqlite().catch(() => { throw new Error("reading WhatsApp needs Node 22.13 or newer"); });
  return new DatabaseSync(file, { readOnly: true });
}

const marks = (list) => list.map(() => "?").join(", ");

function addressesOf(db, target) {
  const known = sameNumber(target);
  const twins = db.prepare(`SELECT lid, pn FROM lid_mappings WHERE pn IN (${marks(known)}) OR lid IN (${marks(known)})`).all(...known, ...known);
  return [...new Set([...known, ...twins.flatMap((one) => [one.lid, one.pn])])];
}

const phoneSaid = (address) => {
  const [digits, host] = String(address).split("@");
  return host === "s.whatsapp.net" ? `+${digits}` : "";
};

function bookName(db, addresses) {
  const inList = marks(addresses);
  const book = db.prepare(`SELECT name, push_name FROM contacts WHERE jid IN (${inList}) OR lid IN (${inList})`).all(...addresses, ...addresses);
  const chats = db.prepare(`SELECT name, push_name FROM chats WHERE jid IN (${inList})`).all(...addresses);
  const named = [...chats, ...book];
  return named.find((one) => one.name)?.name || named.find((one) => one.push_name)?.push_name || "";
}

const nameOf = (db, addresses) => bookName(db, addresses) || addresses.map(phoneSaid).find(Boolean) || "";

function whoWrote(db, row, chat) {
  if (row.direction === "out") return "";
  if (chat) return chat;
  const sender = row.sender_jid || "";
  return bookName(db, [sender]) || row.push_name || phoneSaid(sender);
}

function wordsOf(row) {
  const media = row.media_type ? `(${MEDIA[row.media_type] || row.media_type})` : "";
  return [media, String(row.body || "").trim()].filter(Boolean).join(" ");
}

export function createWhatsappReader({ folder = whatsappFolder(), sqlite = () => import("node:sqlite") } = {}) {
  async function withStore(read) {
    const db = await openStore(folder, sqlite);
    try { return read(db); } finally { db.close(); }
  }

  const open = (target) => withStore((db) => {
    const addresses = addressesOf(db, target);
    const last = db.prepare(`SELECT MAX(timestamp) AS at, MAX(CASE WHEN direction = 'out' THEN timestamp END) AS mine FROM messages WHERE jid IN (${marks(addresses)})`).get(...addresses);
    if (!last?.at) throw new Error("no WhatsApp conversation with that number or group on this machine");
    return { name: nameOf(db, addresses) || target, mineAt: Number(last.mine) || 0 };
  });

  const read = (target, after) => withStore((db) => {
    const addresses = addressesOf(db, target);
    const rows = db.prepare(`SELECT * FROM messages WHERE jid IN (${marks(addresses)}) AND timestamp > ? ORDER BY timestamp LIMIT ${READ_AT_MOST}`).all(...addresses, after);
    const chat = target.endsWith("@g.us") ? "" : nameOf(db, addresses);
    return rows.filter((row) => row.media_type !== "reaction" && !row.deleted_at && wordsOf(row)).map((row) => ({
      at: Number(row.timestamp),
      mine: row.direction === "out",
      app: false,
      who: whoWrote(db, row, chat),
      text: wordsOf(row)
    }));
  });

  return { open, read };
}
