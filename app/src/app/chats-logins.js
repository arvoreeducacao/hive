import { phrase, st } from "./core.js";

const CHATS_VIEW = "chats";

st.chatsLoginsQuery = "";

st.chatsLoginsAgent = "";

st.chatsLoginsAlong = new Map();

st.chatsLoginsSaid = new Map();

st.chatsLoginsPicked = new Map();

const isChat = (one) => one.where === "local" && !one.anon && !one.of && one.kind !== "shell";

const PICK_HOLDS_MS = 15000;

const SAID_FADES_MS = 5000;

function loginOf(one, now = Date.now()) {
  const listed = one.account || "default";
  const picked = st.chatsLoginsPicked.get(one.name);
  if (!picked) return listed;
  if (picked.account === listed || now - picked.at > PICK_HOLDS_MS) {
    st.chatsLoginsPicked.delete(one.name);
    return listed;
  }
  return picked.account;
}

function stateSay(one) {
  const raw = one.raw ?? one.state;
  if (raw === "working") return { say: phrase("working"), tone: "working" };
  if (raw === "needs" || raw === "asking") return { say: phrase("needs you"), tone: "needs" };
  return { say: phrase("idle"), tone: "idle" };
}

function chatsOnScreen(sessions = st.data?.sessions || []) {
  return sessions.filter(isChat);
}

function roomSay(account, sayRoom) {
  const room = sayRoom(account);
  return room ? { say: room, tone: "warn" } : { say: phrase("has room"), tone: "ok" };
}

function descendantsOf(name, kidsOf, seen = new Set([name]), memo = null) {
  if (memo?.has(name)) return memo.get(name);
  const out = [];
  for (const kid of kidsOf.get(name) || []) {
    if (seen.has(kid.name)) continue;
    seen.add(kid.name);
    out.push(kid, ...descendantsOf(kid.name, kidsOf, seen, memo));
  }
  memo?.set(name, out);
  return out;
}

function chatTree(chats) {
  const shown = new Set(chats.map((one) => one.name));
  const kidsOf = new Map();
  const roots = [];
  for (const one of chats) {
    const by = one.by && one.by !== one.name && shown.has(one.by) ? one.by : "";
    if (by) kidsOf.set(by, [...(kidsOf.get(by) || []), one]);
    else roots.push(one);
  }
  const placed = new Set();
  const lines = [];
  const walk = (one, depth) => {
    if (placed.has(one.name)) return;
    placed.add(one.name);
    lines.push({ one, depth });
    for (const kid of kidsOf.get(one.name) || []) walk(kid, depth + 1);
  };
  for (const one of roots) walk(one, 0);
  for (const one of chats) walk(one, 0);
  return { lines, kidsOf };
}

function matches(one, query, agent) {
  if (agent && (one.agent || "claude") !== agent) return false;
  if (!query) return true;
  const q = query.toLowerCase();
  return String(one.title || "").toLowerCase().includes(q) || one.name.toLowerCase().includes(q);
}

function loginRow(one, ctx) {
  const agent = one.agent || "claude";
  const provider = ctx.providerOf(agent);
  const held = (provider?.accounts || []).filter((a) => a.loggedIn);
  const current = loginOf(one);
  const name = ctx.providerName(agent);
  const options = held.map((a) => {
    const room = a.apiKey ? ctx.apiKeyRoom(a) : ctx.accountRoom(a);
    return {
      key: a.name, value: a.name,
      label: room ? `${ctx.displayName(a)} · ${room}` : `${ctx.displayName(a)} · ${phrase("has room")}`
    };
  });
  if (!options.some((o) => o.value === current)) options.unshift({ key: current, value: current, label: current });
  const kids = ctx.kidsOf.get(one.name) ? descendantsOf(one.name, ctx.kidsOf, new Set([one.name]), ctx.memo) : [];
  const alike = kids.filter((kid) => (kid.agent || "claude") === agent);
  const apart = kids.length - alike.length;
  const along = alike.length > 0 && st.chatsLoginsAlong.get(one.name) !== false;
  const said = st.chatsLoginsSaid.get(one.name) || null;
  const pending = typeof one.accountPending === "string" ? one.accountPending : "";
  const pendingName = pending ? ctx.displayName(held.find((a) => a.name === pending) || { name: pending }) : "";
  return {
    key: one.name, name: one.name, title: one.title || one.name, depth: ctx.depth,
    agent, providerName: name, providerColor: ctx.providerColor(agent), model: one.model || "",
    ...(() => { const s = stateSay(one); return { stateSay: s.say, stateTone: s.tone }; })(),
    dot: one.state || "idle",
    current,
    locked: options.length < 2 || !one.structured,
    lockedSay: !one.structured ? phrase("this chat runs in the provider's own terminal — change its login there")
      : phrase("the only {provider} login on this machine", { provider: name }),
    lockedTitle: phrase("A chat only moves between logins of its own provider. To use a login of another provider, pick a model of that provider in the chat."),
    options,
    pickSay: phrase("login of {chat}", { chat: one.title || one.name }),
    kidsCount: alike.length,
    along,
    alongSay: phrase(alike.length === 1 ? "take its subchat along" : "take its {n} subchats along", { n: alike.length }),
    alongTitle: [phrase(alike.length === 1 ? "take its subchat along" : "take its {n} subchats along", { n: alike.length }), apart ? phrase(apart === 1 ? "1 subchat runs on another provider and stays as it is" : "{n} subchats run on another provider and stay as they are", { n: apart }) : ""].filter(Boolean).join(" · "),
    pending,
    pendingSay: pending ? phrase("moves to {login} when this turn ends", { login: pendingName }) : "",
    undoSay: phrase("undo"),
    said: said?.text || "", saidTone: said?.tone || ""
  };
}

function loginStrips(chats, ctx) {
  return (st.providers || [])
    .filter((p) => p.enabled && p.installed && p.accounts.filter((a) => a.loggedIn).length > 1)
    .map((p) => ({
      key: p.id, name: phrase("{provider} logins", { provider: p.name }),
      logins: p.accounts.filter((a) => a.loggedIn).map((a) => {
        const room = roomSay(a, (one) => (one.apiKey ? ctx.apiKeyRoom(one) : ctx.accountRoom(one)));
        const n = chats.filter((one) => (one.agent || "claude") === p.id && loginOf(one) === a.name).length;
        return { key: a.name, name: ctx.displayName(a), room: room.say, tone: room.tone, chats: phrase(n === 1 ? "1 chat" : "{n} chats", { n }) };
      })
    }));
}

function chatsLoginsViewModel(ctx) {
  const chats = chatsOnScreen();
  const query = st.chatsLoginsQuery.trim();
  const agents = [...new Set(chats.map((one) => one.agent || "claude"))];
  if (st.chatsLoginsAgent && !agents.includes(st.chatsLoginsAgent)) st.chatsLoginsAgent = "";
  const { lines, kidsOf } = chatTree(chats);
  const shownLines = query || st.chatsLoginsAgent ? lines.filter(({ one }) => matches(one, query, st.chatsLoginsAgent)) : lines;
  return {
    title: phrase("Chats and logins"),
    sub: phrase("Pick the login of each chat. A chat only moves to another login of the same provider."),
    help: phrase("Moving a chat changes its login now and the login it comes back to. When a login runs out of room, the chat goes down the order and returns to the login picked here once it has room again. A chat in the middle of a turn moves when the turn ends."),
    helpSay: phrase("how moving a chat works"),
    strips: loginStrips(chats, ctx),
    query: st.chatsLoginsQuery,
    queryHint: phrase("filter by name or title"),
    filters: [
      { key: "", label: phrase("All"), count: String(chats.length), on: !st.chatsLoginsAgent },
      ...agents.map((id) => ({ key: id, label: ctx.providerName(id), count: String(chats.filter((one) => (one.agent || "claude") === id).length), on: st.chatsLoginsAgent === id }))
    ],
    columns: { chat: phrase("Chat"), provider: phrase("Provider and model"), state: phrase("State"), login: phrase("Login") },
    rows: (() => { const memo = new Map(); return shownLines.map(({ one, depth }) => loginRow(one, { ...ctx, kidsOf, memo, depth })); })(),
    none: chats.length ? phrase("no chat matches this filter") : phrase("no chat open on this machine")
  };
}

function chatsLoginsItem() {
  const chats = chatsOnScreen();
  const agents = new Set(chats.map((one) => one.agent || "claude"));
  return {
    key: CHATS_VIEW, id: CHATS_VIEW, name: phrase("Chats and logins"),
    status: phrase(chats.length === 1 ? "1 open" : "{n} open", { n: chats.length }) + " · " + phrase(agents.size === 1 ? "1 provider" : "{n} providers", { n: agents.size }),
    here: st.providerOpen === CHATS_VIEW
  };
}

function targetsOf(name, chats = chatsOnScreen()) {
  const one = chats.find((s) => s.name === name);
  if (!one) return [];
  const agent = one.agent || "claude";
  const { kidsOf } = chatTree(chats);
  const along = st.chatsLoginsAlong.get(name) !== false;
  const kids = along ? descendantsOf(name, kidsOf).filter((kid) => (kid.agent || "claude") === agent && kid.structured) : [];
  return [one.name, ...kids.map((kid) => kid.name)];
}

function saySummary(results, account) {
  const failed = results.filter((r) => !r.ok);
  const waiting = results.filter((r) => r.ok && r.pending);
  if (failed.length) return { text: failed[0].error, tone: "warn" };
  if (results.length > 1 && waiting.length) return { text: phrase("{n} chats moved to {login}; {m} move when their turn ends", { n: results.length - waiting.length, m: waiting.length, login: account }), tone: "ok" };
  if (results.length > 1) return { text: phrase("{n} chats moved to {login}", { n: results.length, login: account }), tone: "ok" };
  return null;
}

async function moveChatLogin(name, account, label, { refresh, repaint }) {
  const names = targetsOf(name);
  if (!names.length || !account) return;
  for (const one of names) st.chatsLoginsPicked.set(one, { account, at: Date.now() });
  st.chatsLoginsSaid.delete(name);
  repaint();
  const d = await fetch("/api/seat/account", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ names, account }) })
    .then((r) => r.json())
    .catch(() => ({ error: phrase("the app lost the server") }));
  const said = d.error ? { text: d.error, tone: "warn" } : saySummary(d.results || [], label || account);
  if (said) {
    st.chatsLoginsSaid.set(name, said);
    if (said.tone === "ok") setTimeout(() => { if (st.chatsLoginsSaid.get(name) === said) { st.chatsLoginsSaid.delete(name); repaint(); } }, SAID_FADES_MS);
  }
  for (const r of d.results || []) if (!r.ok || r.pending) st.chatsLoginsPicked.delete(r.name);
  await refresh();
  repaint();
}

async function undoChatLogin(name, { refresh, repaint }) {
  await fetch("/api/seat/account", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ names: [name], cancel: true }) }).catch(() => {});
  await refresh();
  repaint();
}

function setChatsAlong(name, on, repaint) {
  st.chatsLoginsAlong.set(name, !!on);
  repaint();
}

export { CHATS_VIEW, chatTree, chatsLoginsItem, chatsLoginsViewModel, chatsOnScreen, descendantsOf, moveChatLogin, setChatsAlong, targetsOf, undoChatLogin };
