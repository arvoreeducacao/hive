import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";

export const DRIVE_SCOPES = "drive:read drive:write offline_access";
export const DRIVE_CLIENT_NAME = "Hive";
export const DRIVE_HTML_INLINE_MAX = 900000;
export const DRIVE_BLOB_MAX_BYTES = 25 * 1024 * 1024;
export const DRIVE_MARKDOWN_MAX = 200000;
export const DRIVE_FRESH_MARGIN_MS = 60000;
export const DRIVE_LOCK_STALE_MS = 30000;
export const DRIVE_PENDING_TTL_MS = 10 * 60 * 1000;

export const DRIVE_TABS = { documento: "document", plano: "plan", lente: "lens", telas: "screens" };
export const DRIVE_MARKDOWN_TABS = { documento: "document", contexto: "context" };

export class DriveSignedOut extends Error {}
export class DriveRefused extends Error {}

const trimOrigin = (origin) => String(origin || "").trim().replace(/\/+$/, "");

export function driveOriginOf(raw) {
  const origin = trimOrigin(raw);
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname)) return "";
    if (url.pathname !== "/" && url.pathname !== "") return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function driveEndpoints(origin) {
  const base = trimOrigin(origin);
  return {
    register: `${base}/gateway/drive/oauth/register`,
    authorize: `${base}/gateway/drive/oauth/authorize`,
    token: `${base}/gateway/drive/oauth/token`,
    revoke: `${base}/gateway/drive/oauth/revoke`,
    mcp: `${base}/gateway/drive/mcp`,
    blobs: `${base}/gateway/drive/blobs`,
    item: (id) => `${base}/drive/i/${encodeURIComponent(id)}`,
  };
}

export function pkcePair(random = randomBytes) {
  const verifier = random(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

async function readJson(said) {
  try {
    return await said.json();
  } catch {
    return {};
  }
}

export async function registerDriveClient({ origin, redirectUri, ask = fetch, timeoutMs = 15000 }) {
  const said = await ask(driveEndpoints(origin).register, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_name: DRIVE_CLIENT_NAME,
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: DRIVE_SCOPES,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await readJson(said);
  if (!said.ok || typeof data.client_id !== "string") {
    throw new DriveRefused(`the Drive refused to register the hive: ${data.error_description || data.error || said.status}`);
  }
  return data.client_id;
}

export function driveAuthorizeUrl({ origin, clientId, redirectUri, challenge, state }) {
  const endpoints = driveEndpoints(origin);
  const url = new URL(endpoints.authorize);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: DRIVE_SCOPES,
    state,
    resource: endpoints.mcp,
  }).toString();
  return url.toString();
}

function grantFrom(data, clientId, now) {
  if (typeof data.access_token !== "string" || !data.access_token) throw new DriveRefused("the Drive gave no access token");
  const seconds = Number(data.expires_in) || 900;
  return {
    client_id: clientId,
    access_token: data.access_token,
    refresh_token: typeof data.refresh_token === "string" ? data.refresh_token : "",
    expires_at: now + seconds * 1000,
    scope: typeof data.scope === "string" ? data.scope : DRIVE_SCOPES,
  };
}

async function askToken(origin, body, { ask, timeoutMs }) {
  const said = await ask(driveEndpoints(origin).token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { said, data: await readJson(said) };
}

export async function exchangeDriveCode({ origin, clientId, redirectUri, code, verifier, ask = fetch, now = Date.now(), timeoutMs = 15000 }) {
  const { said, data } = await askToken(
    origin,
    { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier },
    { ask, timeoutMs },
  );
  if (!said.ok) throw new DriveRefused(`the Drive refused the sign-in: ${data.error_description || data.error || said.status}`);
  return grantFrom(data, clientId, now);
}

export async function refreshDriveGrant(grant, { origin, ask = fetch, now = Date.now(), timeoutMs = 15000 }) {
  if (!grant.refresh_token) throw new DriveSignedOut("the Drive sign-in has no refresh token — connect the Drive again");
  const { said, data } = await askToken(
    origin,
    { grant_type: "refresh_token", refresh_token: grant.refresh_token, client_id: grant.client_id },
    { ask, timeoutMs },
  );
  if (said.status === 400 || said.status === 401) {
    throw new DriveSignedOut("the Drive sign-in ended — connect the Drive again");
  }
  if (!said.ok) throw new Error(`the Drive answered the refresh with ${said.status}`);
  return grantFrom(data, grant.client_id, now);
}

export function driveGrantFile(root) {
  return join(root, "drive", "grant.json");
}

export function driveGrantStore(root, { fs, now = Date.now }) {
  const file = driveGrantFile(root);
  const dir = join(root, "drive");
  const lock = join(dir, "grant.lock");
  return {
    read() {
      try {
        const grant = JSON.parse(fs.readFileSync(file, "utf8"));
        return typeof grant?.access_token === "string" && typeof grant?.client_id === "string" ? grant : null;
      } catch {
        return null;
      }
    },
    write(grant) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = `${file}.tmp.${process.pid}.${Math.random().toString(16).slice(2, 10)}`;
      fs.writeFileSync(tmp, `${JSON.stringify(grant, null, 2)}\n`, { mode: 0o600 });
      try {
        fs.renameSync(tmp, file);
      } catch (wrong) {
        try { fs.unlinkSync(tmp); } catch {}
        throw wrong;
      }
    },
    forget() {
      try { fs.rmSync(file, { force: true }); } catch {}
    },
    lock() {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      try { fs.mkdirSync(lock, { recursive: false }); return true; } catch {}
      let age = 0;
      try { age = now() - fs.statSync(lock).mtimeMs; } catch { return false; }
      if (age < DRIVE_LOCK_STALE_MS) return false;
      try { fs.rmSync(lock, { recursive: true, force: true }); fs.mkdirSync(lock, { recursive: false }); return true; } catch { return false; }
    },
    unlock() {
      try { fs.rmSync(lock, { recursive: true, force: true }); } catch {}
    },
  };
}

export const driveGrantIsFresh = (grant, now) => Number(grant?.expires_at) - DRIVE_FRESH_MARGIN_MS > now;

export async function freshDriveToken(store, { origin, ask = fetch, now = Date.now() }) {
  const held = store.read();
  if (!held) throw new DriveSignedOut("the hive is not connected to the Drive yet");
  if (driveGrantIsFresh(held, now)) return held.access_token;
  if (!store.lock()) throw new Error("another publish is renewing the Drive sign-in — try again in a moment");
  try {
    const again = store.read() || held;
    if (driveGrantIsFresh(again, now)) return again.access_token;
    try {
      const renewed = await refreshDriveGrant(again, { origin, ask, now });
      store.write(renewed);
      return renewed.access_token;
    } catch (wrong) {
      if (wrong instanceof DriveSignedOut) store.forget();
      throw wrong;
    }
  } finally {
    store.unlock();
  }
}

let rpcCount = 0;

export async function callDriveTool({ origin, token, name, args, ask = fetch, timeoutMs = 60000 }) {
  rpcCount += 1;
  const said = await ask(driveEndpoints(origin).mcp, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: rpcCount, method: "tools/call", params: { name, arguments: args } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (said.status === 401) throw new DriveSignedOut("the Drive sign-in ended — connect the Drive again");
  if (said.status === 403) throw new DriveRefused("this Drive sign-in may not write — connect the Drive again");
  const data = await readJson(said);
  if (!said.ok || data.error) throw new DriveRefused(`the Drive answered ${data.error?.message || said.status}`);
  const result = data.result || {};
  const text = String(result.content?.[0]?.text || "");
  if (result.isError) throw new DriveRefused(text || "the Drive refused");
  try {
    return JSON.parse(text);
  } catch {
    throw new DriveRefused("the Drive answered something the hive could not read");
  }
}

export async function uploadDriveBlob({ origin, token, upload, ask = fetch, timeoutMs = 120000 }) {
  const said = await ask(`${driveEndpoints(origin).blobs}?sha256=${upload.sha256}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "text/html;charset=utf-8" },
    body: upload.bytes,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (said.status === 401) throw new DriveSignedOut("the Drive sign-in ended — connect the Drive again");
  if (!said.ok) {
    const data = await readJson(said);
    if (said.status === 403 && data.error === "insufficient_scope") throw new DriveRefused("this Drive sign-in may not write — connect the Drive again");
    throw new DriveRefused(typeof data.error_description === "string" && data.error_description ? data.error_description : `the Drive refused the page file: ${data.error || said.status}`);
  }
  return { sha256: upload.sha256, size: upload.bytes.byteLength, mediaType: "text/html;charset=utf-8", name: upload.name };
}

const APPROVAL_ID = /approvalId "([^"]+)"/;
const APPROVAL_LINK = /(https:\/\/[^\s"]+\/gateway\/drive\/approvals\/[^\s"]+)/;
export const DRIVE_APPROVAL_WAIT_MS = 10 * 60 * 1000;
export const DRIVE_APPROVAL_POLL_MS = 3000;

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function callDriveToolApproved({ origin, token, name, args, ask = fetch, openUrl = null, sleep = pause, now = Date.now, waitMs = DRIVE_APPROVAL_WAIT_MS }) {
  try {
    return await callDriveTool({ origin, token, name, args, ask });
  } catch (wrong) {
    const id = wrong instanceof DriveRefused ? APPROVAL_ID.exec(wrong.message)?.[1] : null;
    if (!id) throw wrong;
    const link = APPROVAL_LINK.exec(wrong.message)?.[1];
    if (link && openUrl) {
      const opened = await openUrl(link);
      if (opened && opened.ok === false) {
        throw new DriveRefused(`the hive could not open the browser to approve the publish: open ${link}, allow it (Always allow stops the asking), then publish again`);
      }
    }
    const until = now() + waitMs;
    while (now() < until) {
      await sleep(DRIVE_APPROVAL_POLL_MS);
      try {
        return await callDriveTool({ origin, token, name, args: { ...args, approvalId: id }, ask });
      } catch (again) {
        if (!(again instanceof DriveRefused) || !APPROVAL_ID.test(again.message)) throw again;
      }
    }
    throw new DriveRefused(`nobody approved the publish in the browser in time${link ? ` (${link})` : ""} — publish again`);
  }
}

export function driveTabOf(shelfTab) {
  return DRIVE_TABS[shelfTab] || "";
}

export function markdownTabOf(hint) {
  const asked = String(hint || "").trim().toLowerCase() || "documento";
  const driveTab = DRIVE_MARKDOWN_TABS[asked];
  if (!driveTab) return { error: `a Markdown page goes on the ${Object.keys(DRIVE_MARKDOWN_TABS).join(" or ")} tab, not on "${asked}"` };
  return { tab: asked, driveTab };
}

export function driveAddressOfShelfPage(origin, slug, shelfTab = "") {
  const base = trimOrigin(origin);
  if (!base || !slug) return "";
  const driveTab = driveTabOf(shelfTab);
  return `${base}/drive/a/shelf:${slug}${driveTab ? `?tab=${driveTab}` : ""}`;
}

export function drivePublishArgs({ title, folderId, tab, html, link, markdown, documentVersion, label, reopen, model }) {
  const isMarkdown = typeof markdown === "string";
  const picked = isMarkdown ? markdownTabOf(tab) : { driveTab: driveTabOf(tab) };
  if (picked.error) return { error: picked.error };
  const driveTab = picked.driveTab;
  if (!driveTab) return { error: `the Drive has no tab for "${tab}"` };
  const args = { title, tab: driveTab, ...(folderId ? { folderId } : {}) };
  if (label) args.label = label;
  if (reopen) args.reopen = true;
  if (model) args.model = model;
  if (link) args.link = link;
  else if (isMarkdown) {
    if (markdown.length > DRIVE_MARKDOWN_MAX) return { error: `the Markdown has ${markdown.length.toLocaleString("en-US")} characters and the Drive takes up to ${DRIVE_MARKDOWN_MAX.toLocaleString("en-US")}: cut it down or split it across pages` };
    args.markdown = markdown;
    if (driveTab === "document" && documentVersion) args.documentVersion = documentVersion;
  } else if (typeof html === "string") {
    if (html.length > DRIVE_HTML_INLINE_MAX) {
      const bytes = Buffer.from(html, "utf8");
      if (bytes.byteLength > DRIVE_BLOB_MAX_BYTES) return { error: "the page is larger than the Drive takes (25 MB)" };
      return { args, upload: { bytes, sha256: createHash("sha256").update(bytes).digest("hex"), name: `${driveTab}.html` } };
    }
    args.html = html;
  } else return { error: "a page needs html, markdown or a link" };
  return { args };
}

export function createDrivePending({ now = Date.now, random = randomBytes } = {}) {
  const waiting = new Map();
  const sweep = () => {
    for (const [state, held] of waiting) if (now() - held.at > DRIVE_PENDING_TTL_MS) waiting.delete(state);
  };
  return {
    open(entry) {
      sweep();
      const state = random(24).toString("base64url");
      waiting.set(state, { ...entry, at: now() });
      return state;
    },
    take(state) {
      sweep();
      const held = waiting.get(String(state || ""));
      if (!held) return null;
      waiting.delete(String(state));
      return held;
    },
  };
}

const CALLBACK_PAGE = (ok) => `<!doctype html><meta charset="utf-8"><title>Hive · Drive</title>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0">
<p>${ok ? "The hive is connected to the Drive. You can close this tab." : "The Drive sign-in did not finish. Go back to the hive and try again."}</p></body>`;

export function listenForDriveCallback({ createServer, timeoutMs = DRIVE_PENDING_TTL_MS }) {
  return new Promise((ready, broke) => {
    let settle = () => {};
    const done = new Promise((resolve) => { settle = resolve; });
    const server = createServer((req, res) => {
      const url = new URL(String(req.url || "/"), "http://127.0.0.1");
      if (url.pathname !== "/callback") {
        res.writeHead(404, { "content-type": "text/plain" });
        return res.end("not found");
      }
      const answer = {
        code: url.searchParams.get("code") || "",
        state: url.searchParams.get("state") || "",
        error: url.searchParams.get("error") || "",
      };
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(CALLBACK_PAGE(Boolean(answer.code) && !answer.error));
      settle(answer);
    });
    const timer = setTimeout(() => settle({ code: "", state: "", error: "timeout" }), timeoutMs);
    timer.unref?.();
    const close = () => { clearTimeout(timer); server.close(); };
    server.once("error", broke);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      ready({ redirectUri: `http://127.0.0.1:${port}/callback`, done: done.finally(close), close });
    });
  });
}

export async function connectDrive({ origin, store, createServer, openUrl, ask = fetch, now = Date.now, random = randomBytes, timeoutMs = DRIVE_PENDING_TTL_MS }) {
  const listening = await listenForDriveCallback({ createServer, timeoutMs });
  try {
    const clientId = await registerDriveClient({ origin, redirectUri: listening.redirectUri, ask });
    const { verifier, challenge } = pkcePair(random);
    const state = random(24).toString("base64url");
    const url = driveAuthorizeUrl({ origin, clientId, redirectUri: listening.redirectUri, challenge, state });
    const opened = await openUrl(url);
    if (opened && opened.ok === false) {
      throw new DriveSignedOut("the hive could not open the browser to sign in to the Drive — check that this computer has a default browser, then publish again");
    }
    const answer = await listening.done;
    if (answer.error === "timeout") throw new DriveSignedOut("nobody finished the Drive sign-in in the browser in time");
    if (answer.error) throw new DriveSignedOut(`the Drive sign-in was not allowed (${answer.error})`);
    if (answer.state !== state) throw new DriveRefused("the Drive sign-in came back for another request");
    const grant = await exchangeDriveCode({ origin, clientId, redirectUri: listening.redirectUri, code: answer.code, verifier, ask, now: now() });
    store.write(grant);
    return { connected: true, url };
  } finally {
    listening.close();
  }
}

export async function driveToken({ origin, store, connect, ask = fetch, now = Date.now }) {
  try {
    return await freshDriveToken(store, { origin, ask, now: now() });
  } catch (wrong) {
    if (!(wrong instanceof DriveSignedOut) || !connect) throw wrong;
    await connect();
    return freshDriveToken(store, { origin, ask, now: now() });
  }
}

export async function driveItemTitle({ origin, store, connect, ask = fetch, now = Date.now, itemId }) {
  try {
    const token = await driveToken({ origin, store, connect, ask, now });
    const read = await callDriveTool({ origin, token, name: "drive_read", args: { itemId }, ask });
    return String(read?.item?.title || "").trim();
  } catch {
    return "";
  }
}

export async function publishToDrive({ origin, folderId, help = "", store, connect, ask = fetch, now = Date.now, openUrl = null, sleep = pause, page }) {
  const built = drivePublishArgs({ ...page, folderId });
  if (built.error) return { error: built.error };
  try {
    const token = await driveToken({ origin, store, connect, ask, now });
    const args = built.upload ? { ...built.args, blob: await uploadDriveBlob({ origin, token, upload: built.upload, ask }) } : built.args;
    const published = await callDriveToolApproved({ origin, token, name: "drive_publish_page", args, ask, openUrl, sleep, now });
    return {
      drive: {
        id: String(published.id || ""),
        title: String(published.title || page.title || ""),
        tab: String(published.tab || built.args.tab),
        version: Number(published.tabVersion) || 0,
        status: String(published.status || ""),
        label: String(published.statusLabel || published.status || ""),
        moved: published.statusMoved === true,
        created: published.created === true,
        unchanged: published.unchanged === true,
        url: String(published.tabLink || published.link || ""),
        ...(published.document ? { document: { id: String(published.document.id || ""), version: Number(published.document.version) || 0, link: String(published.document.link || "") } } : {}),
      },
    };
  } catch (wrong) {
    return { error: explainDriveRefusal(String(wrong?.message || wrong), { origin, folderId, help }) };
  }
}

export function explainDriveRefusal(said, { origin, folderId, help = "" }) {
  const next = help ? ` ${help}` : " Ask the team to add you to the group that edits the folder.";
  if (folderId && said === "Not found, or you cannot open it.") {
    return `you cannot open the team's pages folder in the Drive yet. Sign in once at ${origin} with the company account.${next} Then publish again.`;
  }
  if (folderId && said === "You cannot do this on that item.") {
    return `you can open the team's pages folder in the Drive but not add to it.${next} Then publish again.`;
  }
  return said;
}
