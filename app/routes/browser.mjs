import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createHush } from "../lib/secret-hush.mjs";
import { fillFieldOf } from "../lib/secret-items.mjs";
import { downloadLine, keepInFolder, keepOnTheServer } from "../lib/keep-download.mjs";

const browserWants = new Map();
let browserSeq = Date.now();
const browserOps = new Map();
const browserJobs = new Map();
const fillTickets = new Map();
const pageHush = createHush();

const UPLOAD_CEILING = 500 * (1 << 20);
const UPLOAD_MOST = 10;
const SECRET_PATHS = [/\/\.ssh\//, /\/\.aws\//, /\/\.gnupg\//, /\/\.hive\//, /\/\.config\/gh\//, /\/\.claude\//, /\/\.codex\//, /\/\.kimi\//, /\/\.kiro\//, /\/\.cursor\//, /\/\.config\/cursor\//, /\/\.gemini\//, /\/\.config\/antigravity\//, /\/\.opencode\//, /\/\.config\/opencode\//, /\/\.local\/share\/opencode\//, /\/\.env(\.|$)/, /credentials/i];
const SECRET_KINDS = /\.(pem|key|p12|pfx|keychain|kdbx)$/i;

const refuseFile = (path) => {
  if (!path.startsWith("/")) return `${path} is not a full path — say where the file is from the root`;
  if (SECRET_PATHS.some((one) => one.test(path)) || SECRET_KINDS.test(path)) return `${path} looks like a secret, and a page is never where one goes`;
  let stat = null;
  try { stat = statSync(path); } catch { return `there is no file at ${path}`; }
  if (!stat.isFile()) return `${path} is not a file`;
  if (stat.size > UPLOAD_CEILING) return `${path} is bigger than ${Math.round(UPLOAD_CEILING / (1 << 20))}MB`;
  return "";
};

const BROWSER_OP_WAIT = 20000;
const BROWSER_OP_HOLD = 12000;
const FILL_WAIT = 60000;
const LANDING_SECONDS = 5;
const DOWNLOAD_WAIT_MOST = 300;
const PDF_WAIT = 60000;
const FORM_WAIT = 60000;
const FORM_MOST = 40;
const TEXT_CEILING = 4000;

const holdBrowserOp = (seat, op, { wait = BROWSER_OP_WAIT, timeout = "", moved = () => {} } = {}) => {
  const id = randomUUID();
  const ops = browserOps.get(seat) || [];
  ops.push({ id, ...op });
  browserOps.set(seat, ops);
  moved();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      browserJobs.delete(id);
      browserOps.set(seat, (browserOps.get(seat) || []).filter((o) => o.id !== id));
      resolve({ error: timeout || `the ${op.op} timed out — the page did not answer` });
    }, wait);
    browserJobs.set(id, { resolve, timer, seat });
  });
};

export const browserState = (name) => {
  const want = browserWants.get(name) || null;
  const ops = browserOps.get(name) || [];
  return want || ops.length ? { want, ops } : null;
};

const onlyNumbers = (one, names) => Object.fromEntries(names.filter((name) => Number.isInteger(one?.[name])).map((name) => [name, one[name]]));
const clean = (v, n) => String(v || "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

const REF_SHAPE = /^e\d{1,4}$/;
const REF_HINT = "a ref looks like e12 and comes from browser_snapshot — or give x and y from browser_screenshot";
const BUTTONS = ["left", "right", "middle"];
const MODIFIERS = ["Alt", "Control", "Meta", "Shift"];
const POINT_CEILING = 10000;
const pointOf = (asked) => {
  if (asked.ref) return null;
  const x = Number(asked.x);
  const y = Number(asked.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > POINT_CEILING || y > POINT_CEILING) return null;
  return { x: Math.round(x), y: Math.round(y) };
};

export function registerBrowserRoutes(on, ctx) {
  const { isSeatName, bodyOf, fleet, saveFiles, onTheServer, cloudReach, typeText, moved = () => {} } = ctx;

  const held = (op, timeout, wait = BROWSER_OP_HOLD) => async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const built = op(asked);
    if (built.error) return json({ error: built.error }, 400);
    const done = await holdBrowserOp(asked.name, built, { wait, timeout, moved });
    return json(done, done.error ? 502 : 200);
  };
  const waiting = (op) => held(op, "", BROWSER_OP_WAIT);

  const seatSide = (name) => {
    const seat = [...fleet.values()].find((x) => x.name === name);
    return { seat, where: seat?.where === "cloud" ? "cloud" : "local" };
  };

  const copyCrop = async (crop, name, where) => {
    if (!crop) return "";
    const saved = await saveFiles(crop, name);
    if (!saved.files || !saved.files.length) return "";
    if (where !== "cloud") return ` · ${saved.files[0]}`;
    const at = `/workspace/hive/assets/${saved.files[0].split("/").pop()}`;
    await onTheServer('mkdir -p "$HIVE_STATE_DIR/assets"', [], { timeout: 10000 }).catch(() => {});
    const put = await cloudReach.putFile(at, await readFile(saved.files[0])).catch(() => ({}));
    return ` · ${put?.path || at}`;
  };

  on("POST", "/api/browser/navigate", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const target = String(asked.url || "").trim();
    if (!target) return json({ error: "there is nothing to open" }, 400);
    browserWants.set(asked.name, { url: target, seq: ++browserSeq });
    const landing = await holdBrowserOp(asked.name, { op: "landed", seconds: LANDING_SECONDS }, { wait: (LANDING_SECONDS + 1.5) * 1000, moved });
    const { url: at = "", title = "", wrong = "", download = null } = landing.value || {};
    return json({ ok: true, url: target, ...(at ? { landed: { url: String(at), title: clean(title, 120) } } : {}), ...(wrong ? { wrong: clean(wrong, 200) } : {}), ...(download ? { download } : {}) });
  });

  on("POST", "/api/browser/shoot", held((asked) => {
    const ref = String(asked.ref || "").trim();
    if (ref && !REF_SHAPE.test(ref)) return { error: REF_HINT };
    return { op: "shoot", ...(ref ? { ref } : asked.full === true ? { full: true } : {}) };
  },
    "the shot timed out — open the browser pane on this seat and try again"));

  on("POST", "/api/browser/eval", held((asked) => {
    const code = String(asked.code || "").trim();
    if (!code) return { error: "there is nothing to run" };
    return { op: "eval", code };
  }, "the eval timed out — open the browser pane on this seat and try again"));

  on("POST", "/api/browser/print", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (asked.oversized) return json({ error: "that print is too big" }, 413);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const pageUrl = clean(asked.url, 300);
    const { seat, where } = seatSide(asked.name);
    const cropLine = await copyCrop(asked.crop, asked.name, where);
    const line = `[hive] print do navegador: ${pageUrl}${cropLine}`;
    const submit = seat && seat.state !== "needs";
    await typeText(asked.name, where, line, submit).catch(() => {});
    return json({ ok: true });
  });

  on("POST", "/api/browser/review", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const pageUrl = String(asked.url || "").replace(/[\u0000-\u001f\u007f]+/g, "").trim().slice(0, 300);
    if (!pageUrl) return json({ error: "navigate to a page first" }, 400);
    const { seat, where } = seatSide(asked.name);
    const line = `[hive] revisar esta tela: ${pageUrl}  ·  nos viewports 390 e 1440  ·  passa as 10 heurísticas de Nielsen e o copy check da tela`;
    const submit = seat && seat.state !== "needs";
    await typeText(asked.name, where, line, submit).catch(() => {});
    return json({ ok: true });
  });

  on("POST", "/api/browser/reference", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (asked.oversized) return json({ error: "that crop is too big" }, 413);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const selector = clean(asked.selector, 200);
    if (!selector) return json({ error: "nothing pointed at" }, 400);
    const text = clean(asked.text, 120);
    const pageUrl = clean(asked.url, 300);
    const st = asked.styles || {};
    const bits = [st["font-size"], st["font-weight"], st["color"], st["padding"] ? `pad ${clean(st["padding"], 40)}` : ""].map((x) => clean(x, 40)).filter(Boolean);
    const { seat, where } = seatSide(asked.name);
    const cropLine = await copyCrop(asked.crop, asked.name, where);
    const said = clean(asked.said, 2000);
    const line = `[hive] ${said ? `${said} · ` : ""}referência do navegador: <${selector}>${text ? ` "${text}"` : ""}${pageUrl ? ` · ${pageUrl}` : ""}${bits.length ? ` · ${bits.join(" ")}` : ""}${cropLine}`;
    const submit = seat && seat.state !== "needs";
    await typeText(asked.name, where, line, submit).catch(() => {});
    return json({ ok: true });
  });

  on("POST", "/api/browser/profile", held((asked) => {
    const profile = String(asked.profile || "");
    if (!["teacher", "principal", "teacher2", "student"].includes(profile)) return { error: "use teacher, principal, teacher2 or student" };
    return { op: "profile", profile };
  }, "the profile change timed out — open the browser pane and navigate to the page first"));

  on("POST", "/api/browser/set-cookie", held((asked) => {
    const cookieName = String(asked.cookieName || "");
    if (!/^[A-Za-z0-9_-]+$/.test(cookieName)) return { error: "cookie name must be letters, numbers, _ or -" };
    return { op: "setcookie", cookieName, value: String(asked.value || "").slice(0, 4096) };
  }, "the cookie write timed out — open the browser pane and navigate to the page first"));

  on("POST", "/api/browser/cookies", held(() => ({ op: "cookies" }),
    "the cookie read timed out — open the browser pane and navigate to the page first"));

  on("POST", "/api/browser/viewport", held((asked) => {
    const reset = asked.reset === true;
    const width = Math.round(Number(asked.width) || 0);
    const height = Math.round(Number(asked.height) || 0);
    if (!reset && (width < 200 || width > 3840 || height < 200 || height > 3840)) return { error: "give a width and height between 200 and 3840, or reset:true" };
    return { op: "viewport", reset, width, height, mobile: asked.mobile === true };
  }, "the viewport change timed out — open the browser pane on this seat and try again"));

  on("POST", "/api/browser/console", held(() => ({ op: "console" }),
    "the console read timed out — open the browser pane and navigate to the page first"));

  on("POST", "/api/browser/map", waiting(() => ({ op: "map" })));

  on("POST", "/api/browser/click", waiting((asked) => {
    const button = String(asked.button || "left").trim().toLowerCase();
    if (!BUTTONS.includes(button)) return { error: "a click is left, right or middle" };
    const modifiers = (Array.isArray(asked.modifiers) ? asked.modifiers : []).map(String);
    if (modifiers.some((one) => !MODIFIERS.includes(one))) return { error: `the modifiers are ${MODIFIERS.join(", ")}` };
    const how = { ...(button === "left" ? {} : { button }), ...(asked.double === true ? { double: true } : {}), ...(modifiers.length ? { modifiers } : {}) };
    const point = pointOf(asked);
    if (point) return { op: "click", ...point, ...how };
    const ref = String(asked.ref || "").trim();
    if (!REF_SHAPE.test(ref)) return { error: REF_HINT };
    return { op: "click", ref, ...how };
  }));

  on("POST", "/api/browser/hover", waiting((asked) => {
    const point = pointOf(asked);
    if (point) return { op: "hover", ...point };
    const ref = String(asked.ref || "").trim();
    if (!REF_SHAPE.test(ref)) return { error: REF_HINT };
    return { op: "hover", ref };
  }));

  on("POST", "/api/browser/type", waiting((asked) => {
    const ref = String(asked.ref || "").trim();
    if (!REF_SHAPE.test(ref)) return { error: REF_HINT };
    const text = String(asked.text ?? "");
    if (text.length > TEXT_CEILING) return { error: "that is more text than a field takes" };
    return { op: "type", ref, text, submit: asked.submit === true };
  }));

  on("POST", "/api/browser/key", waiting((asked) => {
    const key = String(asked.key || "").trim();
    if (!key) return { error: "there is no key to press" };
    return { op: "key", key };
  }));

  on("POST", "/api/browser/wait", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const text = String(asked.text || "").trim();
    if (!text && !Number(asked.seconds)) return json({ error: "there is nothing to wait for — say a text, or how many seconds" }, 400);
    const seconds = Math.min(60, Math.max(1, Number(asked.seconds) || 10));
    const done = await holdBrowserOp(asked.name, { op: "wait", text, gone: asked.gone === true, seconds }, { wait: (seconds + 5) * 1000, moved });
    return json(done, done.error ? 502 : 200);
  });

  on("POST", "/api/browser/choose", waiting((asked) => {
    const ref = String(asked.ref || "").trim();
    if (!REF_SHAPE.test(ref)) return { error: REF_HINT };
    const option = String(asked.option || "").trim();
    if (!option) return { error: "there is no option to choose" };
    return { op: "choose", ref, option };
  }));

  on("POST", "/api/browser/tabs", waiting((asked) => {
    const act = String(asked.act || "list").trim();
    if (!["list", "open", "select", "close"].includes(act)) return { error: "tabs can list, open, select or close" };
    return { op: "tabs", act, url: String(asked.url || ""), index: Number(asked.index) || 0 };
  }));

  on("POST", "/api/browser/step", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const way = String(asked.way || "").trim();
    if (!["back", "forward", "reload"].includes(way)) return json({ error: "a step is back, forward or reload" }, 400);
    const done = await holdBrowserOp(asked.name, { op: "step", way }, { wait: 30000, moved });
    return json(done, done.error ? 502 : 200);
  });

  on("POST", "/api/browser/upload", waiting((asked) => {
    const ref = String(asked.ref || "").trim();
    if (!REF_SHAPE.test(ref)) return { error: REF_HINT };
    const files = (Array.isArray(asked.files) ? asked.files : []).map((one) => String(one || "").trim()).filter(Boolean);
    if (!files.length) return { error: "there is no file to hand over" };
    if (files.length > UPLOAD_MOST) return { error: `${UPLOAD_MOST} files is as many as one call takes` };
    for (const file of files) {
      const no = refuseFile(file);
      if (no) return { error: no };
    }
    return { op: "upload", ref, files, ...(asked.drop === true ? { drop: true } : {}) };
  }));

  on("POST", "/api/browser/drag", waiting((asked) => {
    const from = String(asked.from || "").trim();
    const to = String(asked.to || "").trim();
    if (!REF_SHAPE.test(from) || !REF_SHAPE.test(to)) return { error: "a drag goes from one ref to another, and refs come from browser_snapshot" };
    return { op: "drag", from, to };
  }));

  on("POST", "/api/browser/form", held((asked) => {
    const fields = (Array.isArray(asked.fields) ? asked.fields : []).map((one) => ({ ref: String(one?.ref || "").trim(), value: String(one?.value ?? "") }));
    if (!fields.length) return { error: "there is no field to fill" };
    if (fields.length > FORM_MOST) return { error: `${FORM_MOST} fields is as many as one call fills` };
    if (fields.some((one) => !REF_SHAPE.test(one.ref))) return { error: "every field needs its ref from browser_snapshot, like e12" };
    if (fields.some((one) => one.value.length > TEXT_CEILING)) return { error: "that is more text than a field takes" };
    return { op: "form", fields };
  }, "", FORM_WAIT));

  on("POST", "/api/browser/dialog", waiting((asked) => ({ op: "dialog", accept: asked.accept !== false, ...(asked.text === undefined ? {} : { text: String(asked.text).slice(0, TEXT_CEILING) }) })));

  async function keepFor(name, one, saveTo) {
    const { seat, where } = seatSide(name);
    try {
      return where === "cloud" ? await keepOnTheServer({ path: one.path, putFile: (at, bytes) => cloudReach.putFile(at, bytes) }) : await keepInFolder({ path: one.path, cwd: seat?.cwd || "", folder: saveTo });
    } catch (err) { return { error: String(err?.message || err) }; }
  }

  async function filesSaid(name, done, saveTo) {
    const list = Array.isArray(done.value?.list) ? done.value.list : [];
    const lines = list.map(downloadLine);
    const last = saveTo ? list.filter((one) => one.state === "done").at(-1) : null;
    if (saveTo && !last) lines.push("nothing finished yet, so nothing was copied into this chat's folder");
    if (last) {
      const kept = await keepFor(name, last, saveTo);
      lines.push(kept.error ? `could not copy ${last.name}: ${kept.error}` : `copied ${last.name} to ${kept.path}`);
    }
    return lines.join("\n");
  }

  const saving = (op, waitOf) => async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const built = op(asked);
    const done = await holdBrowserOp(asked.name, built, { wait: waitOf(built), moved });
    if (done.error) return json(done, 502);
    return json({ ok: true, value: pageHush.hush(asked.name, await filesSaid(asked.name, done, String(asked.saveTo || "").trim())) });
  };

  on("POST", "/api/browser/downloads", saving((asked) => ({ op: "downloads", seconds: Math.min(DOWNLOAD_WAIT_MOST, Math.max(0, Number(asked.seconds) || 0)) }), ({ seconds }) => seconds * 1000 + BROWSER_OP_HOLD));

  on("POST", "/api/browser/pdf", saving(() => ({ op: "pdf" }), () => PDF_WAIT));

  on("POST", "/api/browser/network", waiting((asked) => ({ op: "network", about: String(asked.about || "").slice(0, 200), failedOnly: asked.failedOnly === true })));

  on("POST", "/api/browser/fill-values", async (req, res, url, json) => {
    const { ticket } = await bodyOf(req);
    const values = fillTickets.get(String(ticket || ""));
    fillTickets.delete(String(ticket || ""));
    return values ? json({ values }) : json({ error: "this fill is over" }, 404);
  });

  on("POST", "/api/browser/result", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const job = browserJobs.get(asked.id);
    if (!job) return json({ ok: true, stale: true });
    const hush = (said) => pageHush.hush(job.seat, said);
    clearTimeout(job.timer);
    browserJobs.delete(asked.id);
    for (const [seat, ops] of browserOps) browserOps.set(seat, ops.filter((o) => o.id !== asked.id));
    if (asked.error) job.resolve({ error: hush(String(asked.error)) });
    else if (asked.image !== undefined) job.resolve({ ok: true, image: String(asked.image), ...(asked.about ? { about: clean(asked.about, 200) } : {}) });
    else if (asked.value !== undefined) job.resolve({ ok: true, value: hush(asked.value) });
    else if (asked.lines !== undefined) job.resolve({ ok: true, lines: Array.isArray(asked.lines) ? asked.lines.map((line) => ({ ...line, text: hush(line?.text) })) : asked.lines });
    else if (asked.cookies !== undefined) job.resolve({ ok: true, cookies: asked.cookies });
    else if (asked.profile !== undefined) job.resolve({ ok: true, profile: asked.profile });
    else job.resolve({ ok: true });
    return json({ ok: true });
  });

  async function aimFields(seat, fields) {
    if (!isSeatName(seat)) return { error: "unknown session" };
    const spots = fields.map((one) => pointOf(one) || (REF_SHAPE.test(String(one?.ref || "").trim()) ? { ref: String(one.ref).trim() } : null));
    if (spots.some((one) => !one)) return { error: REF_HINT };
    const mark = randomUUID().replaceAll("-", "");
    const done = await holdBrowserOp(seat, { op: "aim", mark, spots }, { wait: FILL_WAIT, moved });
    if (done.error) return done;
    const seen = Array.isArray(done.value?.spots) ? done.value.spots : [];
    if (seen.length !== spots.length) return { error: "the page did not answer for every field" };
    return { mark, page: String(done.value.page || ""), spots: seen.map((one) => ({ host: clean(one?.host, 200), said: clean(one?.said, 80), ...onlyNumbers(one, ["boxes", "room", "joins"]) })) };
  }

  async function typeFields({ seat, mark, fields, values }) {
    const ticket = randomUUID();
    const typed = values.map((one, at) => ({ text: one.text, ...(one.long ? { long: one.long } : {}), hide: fillFieldOf(fields[at].name).hide, ...(fields[at].code ? { code: true } : {}), ...(Number.isInteger(fields[at].at) && fields[at].at !== at ? { at: fields[at].at } : {}) }));
    pageHush.hold(seat, values.filter((one, at) => fillFieldOf(fields[at].name).secret).map((one) => one.text.trim()));
    fillTickets.set(ticket, typed);
    try {
      const done = await holdBrowserOp(seat, { op: "fill", mark, ticket }, { wait: FILL_WAIT, moved });
      if (done.error) return { error: done.error, filled: [] };
      const spots = Array.isArray(done.value?.spots) ? done.value.spots : [];
      return { error: done.value?.wrong ? pageHush.hush(seat, String(done.value.wrong)) : "", filled: spots.map((one, at) => ({ name: fields[at]?.name || "", host: clean(one?.host, 200), kept: one?.kept === true })) };
    } finally {
      fillTickets.delete(ticket);
    }
  }

  return { aimFields, typeFields };
}
