import { runOp } from "./hub-vault.mjs";

export const FILL_FIELDS = {
  "card number": { card: true, hide: true, secret: true, ids: ["ccnum"] },
  "expiry": { card: true, hide: true, secret: false, ids: ["expiry"] },
  "expiry month": { card: true, hide: false, secret: false, ids: ["expiry"] },
  "expiry year": { card: true, hide: false, secret: false, ids: ["expiry"] },
  "security code": { card: true, hide: true, secret: true, ids: ["cvv"] },
  "cardholder name": { card: true, hide: false, secret: false, ids: ["cardholder"] },
  "username": { card: false, hide: false, secret: false, purpose: "USERNAME", ids: ["username"] },
  "password": { card: false, hide: true, secret: true, purpose: "PASSWORD", ids: ["password"] },
  "one-time code": { card: false, hide: true, secret: true, type: "OTP", ids: [] }
};

const OTHER_FIELD = { card: false, hide: true, secret: true, ids: [] };
const PERSONAL_HOST = /^(https:\/\/)?my\.1password\./i;
const MOST_CHOICES = 12;

export const fillFieldOf = (name) => FILL_FIELDS[name] || OTHER_FIELD;

const plain = (text) => String(text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

const parsed = (text) => {
  try { return JSON.parse(text); } catch { return null; }
};

export function monthOf(text) {
  const said = String(text || "").trim();
  const wide = /^(\d{4})[/-]?(\d{2})$/.exec(said);
  if (wide) return { month: wide[2], year: wide[1] };
  const short = /^(\d{1,2})\s*[/-]\s*(\d{4}|\d{2})$/.exec(said);
  if (short) return { month: short[1].padStart(2, "0"), year: short[2].length === 2 ? `20${short[2]}` : short[2] };
  return null;
}

export function shapedFor(name, text) {
  const known = fillFieldOf(name);
  const said = known.card || known.type === "OTP" ? String(text ?? "").trim() : String(text ?? "");
  const when = name.startsWith("expiry") ? monthOf(said) : null;
  if (!when) return { text: said };
  if (name === "expiry month") return { text: when.month };
  if (name === "expiry year") return { text: when.year.slice(2) };
  return { text: `${when.month}/${when.year.slice(2)}`, long: `${when.month}/${when.year}` };
}

export function valueInItem(item, name) {
  const known = fillFieldOf(name);
  const fields = item?.fields || [];
  const named = (one) => plain(one.label) === plain(name) || plain(one.id) === plain(name);
  const found = (known.type && fields.find((one) => one.type === known.type))
    || (known.purpose && fields.find((one) => one.purpose === known.purpose))
    || fields.find((one) => known.ids.includes(one.id))
    || fields.find(named);
  const text = known.type === "OTP" ? found?.totp : found?.value;
  return text ? shapedFor(name, text) : null;
}

const siteOf = (host) => String(host || "").toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");

const belongsTo = (host, site) => host === site || (site.includes(".") && host.endsWith(`.${site}`));

export function hostOfAddress(text) {
  const said = String(text || "").trim();
  try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(said) ? said : `https://${said}`).host; } catch { return ""; }
}

export function strangerTo(item, hosts) {
  if (item?.category !== "LOGIN") return "";
  const own = (item.urls || []).map((one) => hostOfAddress(one?.href)).filter(Boolean);
  if (!own.length) return "";
  return hosts.every((host) => own.some((one) => belongsTo(siteOf(host), siteOf(one)))) ? "" : own[0];
}

function speaksOf(item, query) {
  const words = plain(query).split(" ").filter(Boolean);
  return words.length > 0 && words.every((word) => plain(`${item.title} ${item.hint}`).includes(word));
}

export function pickedFrom(items, query, { cards = false, logins = false } = {}) {
  const pool = cards ? items.filter((one) => one.category === "CREDIT_CARD") : logins ? items.filter((one) => one.category === "LOGIN" || one.category === "PASSWORD") : items;
  const exact = pool.filter((one) => one.id === query || plain(one.title) === plain(query));
  if (exact.length) return { items: exact, sure: exact.length === 1 };
  const close = pool.filter((one) => speaksOf(one, query));
  if (close.length || !cards) return { items: close, sure: close.length === 1 };
  return { items: pool, sure: false };
}

const opSaid = (error) => (error === "ENOENT" ? "the op command of 1Password is not installed" : String(error || "").replace(/^.*\[ERROR\] \S+ \S+ /, "") || "1Password did not answer");

function accountsFor(accounts, asked) {
  const want = plain(asked);
  if (!want) return accounts;
  if (want === "personal") return accounts.filter((one) => PERSONAL_HOST.test(one.url || ""));
  return accounts.filter((one) => plain(`${one.url} ${one.email}`).includes(want));
}

export async function findItems({ query, account = "", cards = false, logins = false, op = runOp }) {
  const listed = await op(["account", "list", "--format", "json"]);
  if (!listed.ok) return { error: opSaid(listed.error) };
  const accounts = accountsFor(parsed(listed.out) || [], account);
  if (!accounts.length) return { error: account ? `no 1Password account here matches "${account}"` : "the 1Password CLI has no account on this machine" };
  const items = [];
  let wrong = "";
  for (const one of accounts) {
    const seen = await op(["item", "list", "--account", one.account_uuid || one.url, "--format", "json"]);
    if (!seen.ok) { wrong ||= opSaid(seen.error); continue; }
    for (const item of parsed(seen.out) || []) items.push({ id: item.id, title: item.title || "", category: item.category || "", hint: item.additional_information || "", vault: item.vault?.name || "", account: one.account_uuid || one.url });
  }
  if (!items.length && wrong) return { error: wrong };
  const found = pickedFrom(items, query, { cards, logins });
  if (!found.items.length) return { error: `no 1Password item matches "${query}"` };
  return { items: found.items.slice(0, MOST_CHOICES), sure: found.sure };
}

export async function valuesOfItem({ item, fields, op = runOp }) {
  const seen = await op(["item", "get", item.id, "--account", item.account, "--format", "json"]);
  const whole = seen.ok ? parsed(seen.out) : null;
  if (!whole) return { error: opSaid(seen.error) };
  const stranger = strangerTo(whole, fields.map((one) => one.host));
  if (stranger) return { error: `"${item.title}" belongs to ${stranger}, not to this page` };
  const values = fields.map((one) => valueInItem(whole, one.name));
  const missing = fields.filter((one, at) => !values[at]).map((one) => one.name);
  if (missing.length) return { error: `"${item.title}" has no ${missing.join(", ")}` };
  return { values };
}

export async function readForFill({ query, account, fields, picked = null, op = runOp }) {
  if (picked) return valuesOfItem({ item: picked, fields, op });
  const known = fields.map((one) => fillFieldOf(one.name));
  const found = await findItems({ query, account, cards: known.some((one) => one.card), logins: known.some((one) => one.purpose), op });
  if (found.error) return found;
  if (!found.sure) return { choices: found.items };
  return valuesOfItem({ item: found.items[0], fields, op });
}
