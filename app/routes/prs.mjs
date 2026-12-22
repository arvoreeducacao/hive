import { createHash, randomUUID } from "node:crypto";
import { prKey, MERGE_SETTINGS, allowedMergeMethod, headIs, isCommitSha, mergeArgs, readPrRegistry, writePrRegistry, readPrNotes, writePrNotes, retirePrs, readPrLinks, writePrLinks, withLink, withoutLink, ownersWithLinks, readPrCache, writePrCache } from "../lib/prs.mjs";
import { isPrKey, prChunks, prQuery, readPrAnswer } from "../lib/pr-graphql.mjs";
import { createPrReads } from "../lib/pr-reads.mjs";
import { addNote, batchText, cleanNote, editNote, openNotes, removeNote } from "../assets/review-notes.mjs";
import { reviewCommentsOf, reviewPayload } from "../lib/review-comments.mjs";
import { attributeFiles, linesWrittenIn } from "../lib/attribution.mjs";
import { existsSync } from "node:fs";
import { checksSummary, readJobLog } from "../lib/pr-checks.mjs";
import { PR_TOOL_NEEDS, PR_TOOL_WRITES, createPrTools } from "../lib/pr-tools.mjs";
import { allows } from "../../server/peer/ceilings.mjs";

const PR_FRESH_OPEN = 60000;
const PR_FRESH_RUNNING = 20000;
const PR_FRESH_SETTLED = 6 * 60 * 60 * 1000;
const PR_RETIRE_AFTER = 24 * 60 * 60 * 1000;
const PR_LANES = 4;
const PR_RETRY_AFTER = 5000;
const PR_GRAPHQL_WAIT = 30000;
const PR_GRAPHQL_BUFFER = 32 << 20;
const GITHUB_LOGIN_RETRY = 60000;
const PR_NOT_THERE = /could not resolve to (a|an) (repository|pullrequest)|no pull requests found|could not find|\b404\b/i;
const REVIEW_SAID = { APPROVED: "approved", CHANGES_REQUESTED: "asked for changes", DISMISSED: "review dismissed" };
const SPEAKS_ALONE = ["APPROVED", "CHANGES_REQUESTED"];
const HTML_NOTE = /<!--[\s\S]*?-->/g;
const NOISE = /(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock|Cargo\.lock|mix\.lock|\.min\.(js|css)$|\.snap$|\.icns$|\.woff2?$|\.map$|(^|\/)(dist|build|vendor|__generated__)\/)/i;
const PICTURE_KIND = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  svg: "image/svg+xml"
};
const PICTURE = new RegExp(`\\.(${Object.keys(PICTURE_KIND).join("|")})$`, "i");
const FILE_LINE_CAP = 1200;
const PICTURE_CAP = 12 << 20;
const PR_SHAS_FRESH = 60000;

const pictureKind = (path) => PICTURE_KIND[String(path).split(".").pop().toLowerCase()] || "";
const prSettled = (state) => state === "merged" || state === "closed";
const prFreshFor = (data) => {
  if (prSettled(data?.state)) return PR_FRESH_SETTLED;
  return data?.ci === "running" ? PR_FRESH_RUNNING : PR_FRESH_OPEN;
};
const clockAt = (ms) => new Date(ms).toTimeString().slice(0, 5);
const branchRef = (branch) => String(branch).split("/").map(encodeURIComponent).join("/");
const BRANCH_ALREADY_GONE = /reference does not exist/i;
const HEAD_MODIFIED = /head branch was modified|expected head/i;
const REVIEW_EVENT = { comment: "COMMENT", approve: "APPROVE", changes: "REQUEST_CHANGES" };
const lastLines = (error, count = 1) => String(error || "").split("\n").filter(Boolean).slice(-count).join(" ");

async function inLanes(items, work) {
  let taken = 0;
  await Promise.all(Array.from({ length: Math.min(PR_LANES, items.length) }, async () => {
    for (let index = taken++; index < items.length; index = taken++) await work(items[index]);
  }));
}

function oneCommit(commit) {
  return {
    sha: String(commit.oid || "").slice(0, 7),
    title: commit.messageHeadline || "",
    body: String(commit.messageBody || "").slice(0, 400),
    who: commit.authors?.[0]?.login || commit.authors?.[0]?.name || "",
    when: commit.committedDate || commit.authoredDate || ""
  };
}

function said(who, when, body, kind, extra = {}) {
  const text = String(body || "").replace(HTML_NOTE, "").trim();
  return { who: who || "someone", when: when || "", body: text.slice(0, 6000), kind, ...extra };
}

function diffMap(raw) {
  const before = [];
  const after = [];
  const map = [];
  let oldLine = 0;
  let newLine = 0;
  let newEnd = 0;
  let first = true;
  for (const line of raw) {
    const head = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (head) {
      oldLine = Number(head[1]);
      newLine = Number(head[2]);
      const gap = newEnd ? newLine - newEnd : newLine - 1;
      if (!(first && gap <= 0)) map.push({ t: "gap", n: gap });
      first = false;
      continue;
    }
    if (line.startsWith("\\")) {
      map.push({ t: "note" });
      continue;
    }
    const text = line.slice(1);
    if (line.startsWith("+")) {
      after.push(text);
      map.push({ t: "added", d: newLine, i: after.length - 1 });
      newLine++;
      newEnd = newLine;
      continue;
    }
    if (line.startsWith("-")) {
      before.push(text);
      map.push({ t: "removed", a: oldLine, i: before.length - 1 });
      oldLine++;
      continue;
    }
    before.push(text);
    after.push(text);
    map.push({ t: "same", a: oldLine, d: newLine, i: after.length - 1 });
    oldLine++;
    newLine++;
    newEnd = newLine;
  }
  return { map, before, after };
}

function sliceRaw(raw) {
  const files = [];
  let current = null;
  for (const line of raw.split("\n")) {
    const header = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (header) {
      current = { path: header[2], added: 0, removed: 0, mode: "changed", binary: false, raw: [] };
      files.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith("new file")) {
      current.mode = "new";
      continue;
    }
    if (line.startsWith("deleted file")) {
      current.mode = "deleted";
      continue;
    }
    if (line.startsWith("rename to")) {
      current.mode = "renamed";
      continue;
    }
    if (line.startsWith("Binary files")) {
      current.binary = true;
      continue;
    }
    if (/^(index |--- |\+\+\+ |similarity |rename |old mode|new mode|GIT binary)/.test(line)) continue;
    if (line.startsWith("+")) current.added++;
    else if (line.startsWith("-")) current.removed++;
    current.raw.push(line);
  }
  return files;
}

export function createPrDomain({
  sh,
  shr,
  extractJson,
  languageOf,
  paintLines,
  liveSessions = () => [],
  ceilingOfChat = () => "read",
  readRegistry = readPrRegistry,
  writeRegistry = writePrRegistry,
  retire = retirePrs,
  readLinks = readPrLinks,
  writeLinks = writePrLinks,
  readNotes = readPrNotes,
  writeNotes = writePrNotes,
  newId = randomUUID,
  now = Date.now,
  transcriptOf = async () => ({ text: "", seat: "" }),
  fetchImpl = fetch,
  placeExists = existsSync,
  cacheFile = "",
  moved = () => {},
  soon = setImmediate
}) {
  const prCache = new Map();
  const forgotten = new Map();
  let forgets = 0;
  const rawDiffs = new Map();
  const prShas = new Map();
  let linksTurn = Promise.resolve();
  const inLinksTurn = (work) => {
    const run = linksTurn.then(work);
    linksTurn = run.catch(() => {});
    return run;
  };
  const isLiveChat = (name) => liveSessions().some((one) => one?.name === name);
  let ghPausedUntil = 0;
  let meOnGithub = "";
  let meAsking = null;
  let meFailedAt = -Infinity;
  let ghToken = null;
  let refreshing = null;
  let doubting = null;
  let saving = null;
  let saveAgain = false;

  const loaded = readPrCache(cacheFile, now()).then((held) => {
    for (const [key, one] of held) if (!prCache.has(key) && !forgotten.has(key)) prCache.set(key, one);
  });

  function whoAmIOnGithub() {
    if (meOnGithub) return Promise.resolve(meOnGithub);
    if (now() - meFailedAt < GITHUB_LOGIN_RETRY) return Promise.resolve("");
    meAsking ||= sh("gh", ["api", "user", "-q", ".login"], { timeout: 12000 }).then((out) => {
      const login = String(out || "").trim();
      if (/^[A-Za-z0-9-]{1,39}$/.test(login)) meOnGithub = login;
      else meFailedAt = now();
      return meOnGithub;
    }).finally(() => { meAsking = null; });
    return meAsking;
  }

  async function pauseGithub() {
    if (Date.now() < ghPausedUntil) return;
    const raw = (await sh("gh", ["api", "rate_limit", "--jq", ".resources.graphql.reset"], { timeout: 8000 })).trim();
    const reset = Number(raw) * 1000;
    ghPausedUntil = reset > Date.now() ? reset + 5000 : Date.now() + 600000;
  }

  const isFresh = (saved) => now() - saved.at < prFreshFor(saved.data);

  const retryAt = (data) => now() - prFreshFor(data) + PR_RETRY_AFTER;

  function unreadData(key, error = "the pull request was not read yet") {
    const [repo, number] = key.split("#");
    return { key, repo, number: Number(number), state: "?", ci: "none", error };
  }

  function dataOf(key, raw, me) {
    const [repo] = key.split("#");
    const rollup = checksSummary(raw.statusCheckRollup);
    return {
      key,
      repo,
      number: raw.number,
      title: raw.title,
      url: raw.url,
      state: raw.state === "OPEN" ? (raw.isDraft ? "draft" : "open") : raw.state.toLowerCase(),
      author: raw.author?.login || "",
      mine: me === (raw.author?.login || ""),
      branch: raw.headRefName,
      head: raw.headRefOid || "",
      branchLeft: raw.state !== "OPEN" && !raw.isCrossRepository && !!raw.headRefName && !!raw.headRefExists,
      base: raw.baseRefName,
      added: raw.additions,
      removed: raw.deletions,
      files: raw.changedFiles,
      review: (raw.reviewDecision || "").toLowerCase(),
      mergeable: (raw.mergeable || "").toLowerCase(),
      autoMerge: !!raw.autoMergeRequest,
      ci: rollup.ci,
      ciDetail: rollup.detail,
      checks: rollup.checks,
      body: String(raw.body || "").slice(0, 8000),
      labels: (raw.labels || []).map((label) => ({ name: label.name || "", color: label.color || "" })),
      reviewers: (raw.reviewRequests || []).map((asked) => asked.login || asked.name || asked.slug || "").filter(Boolean),
      createdAt: raw.createdAt || "",
      updatedAt: raw.updatedAt
    };
  }

  function whyNotRead(outcome) {
    if (outcome.rateLimited) return { reason: `GitHub rate limit until ${clockAt(ghPausedUntil)}`, gone: false };
    const error = String(outcome.error || "");
    const gone = !!outcome.missing || PR_NOT_THERE.test(error);
    if (gone) return { reason: "GitHub says this pull request does not exist", gone };
    if (/503|502|timeout/i.test(error)) return { reason: "GitHub is down", gone };
    return { reason: (lastLines(error) || "gh did not return this PR").slice(0, 90), gone };
  }

  function settled(key, outcome, me, startedAt) {
    const saved = prCache.get(key);
    if (outcome.raw) return { at: startedAt, data: dataOf(key, outcome.raw, me) };
    if (outcome.rateLimited && saved && isFresh(saved)) return saved;
    const { reason, gone } = whyNotRead(outcome);
    if (saved?.data && !saved.data.error) {
      const data = { ...saved.data, stale: reason };
      return { at: outcome.rateLimited ? saved.at : retryAt(data), data };
    }
    const data = outcome.rateLimited ? unreadData(key, reason) : { ...unreadData(key, reason), missing: gone };
    return { at: retryAt(data), data };
  }

  function keepOnDisk() {
    if (!cacheFile) return;
    if (saving) {
      saveAgain = true;
      return;
    }
    saving = writePrCache(cacheFile, prCache, now()).catch(() => {}).then(() => {
      saving = null;
      if (!saveAgain) return;
      saveAgain = false;
      keepOnDisk();
    });
  }

  const tellMoved = () => moved(now());

  async function askGithub(chunk, talk) {
    const { query, variables, places } = prQuery(chunk, talk);
    const said = await shr("gh", ["api", "graphql", "--input", "-"], { timeout: PR_GRAPHQL_WAIT, maxBuffer: PR_GRAPHQL_BUFFER, input: JSON.stringify({ query, variables }) });
    return readPrAnswer(said, places);
  }

  async function readFromGithub(keys, talk) {
    const read = new Map();
    for (const key of keys) if (!isPrKey(key)) read.set(key, { error: "not a pull request key" });
    const asked = keys.filter((key) => !read.has(key));
    const paused = Date.now() < ghPausedUntil;
    if (paused) for (const key of asked) read.set(key, { rateLimited: true });
    await inLanes(paused ? [] : prChunks(asked), async (chunk) => {
      for (const [key, outcome] of await askGithub(chunk, talk)) read.set(key, outcome);
    });
    if ([...read.values()].some((outcome) => outcome.rateLimited)) await pauseGithub();
    return read;
  }

  async function fetchPrs(keys, talk, startedAt) {
    const forgetsBefore = forgets;
    const read = await readFromGithub(keys, talk);
    const me = await whoAmIOnGithub();
    const answered = new Map();
    let changed = false;
    for (const [key, outcome] of read) {
      const entry = settled(key, outcome, me, startedAt);
      answered.set(key, { ...outcome, data: entry.data });
      if ((forgotten.get(key) ?? 0) > forgetsBefore) continue;
      forgotten.delete(key);
      const before = prCache.get(key)?.data;
      if (before?.head !== entry.data.head) {
        rawDiffs.delete(key);
        prShas.delete(key);
      }
      prCache.set(key, entry);
      changed ||= JSON.stringify(before) !== JSON.stringify(entry.data);
    }
    if (changed) {
      tellMoved();
      keepOnDisk();
    }
    return answered;
  }

  const reads = createPrReads({ fetch: fetchPrs, now, soon });

  function forget(key) {
    forgotten.set(key, ++forgets);
    prCache.delete(key);
    reads.drop(key);
    keepOnDisk();
  }

  function headMovedFrom(key, seen) {
    forget(key);
    rawDiffs.delete(key);
    prShas.delete(key);
    return { error: `new commits arrived: the PR is no longer at ${seen.slice(0, 7)}`, moved: true };
  }

  async function headStill(key, seen) {
    const [repo, number] = key.split("#");
    const result = await shr("gh", ["pr", "view", number, "-R", repo, "--json", "headRefOid"], { timeout: 25000 });
    const head = String((result.out ? extractJson(result.out) : null)?.headRefOid || "");
    if (!head) return { error: lastLines(result.error) || "gh did not say which commit the PR is at" };
    return headIs(head, seen) ? { head } : headMovedFrom(key, seen);
  }

  const shownData = (key, outcome) => prCache.get(key)?.data || outcome?.data || unreadData(key, outcome?.error || undefined);

  async function prData(key) {
    await loaded;
    const saved = prCache.get(key);
    if (saved && isFresh(saved)) return saved.data;
    return shownData(key, (await reads.read([key])).get(key));
  }

  function refreshStale(keys) {
    if (refreshing) return;
    const stale = keys.filter((key) => !prCache.has(key) || !isFresh(prCache.get(key)));
    if (stale.length) refreshing = reads.read(stale).catch(() => {}).finally(() => { refreshing = null; });
  }

  async function readForWatch(key) {
    const outcome = (await reads.read([key], { talk: true })).get(key);
    if (outcome.raw) return { raw: outcome.raw };
    if (outcome.rateLimited) return { rateLimited: true, error: outcome.error || "GitHub rate limit" };
    return { error: outcome.error || "gh did not return this pull request" };
  }

  async function idle() {
    for (let task = refreshing || doubting || saving; task; task = refreshing || doubting || saving) await task;
  }

  async function prTalk(key) {
    const [repo, number] = key.split("#");
    const [own, inline] = await Promise.all([
      sh("gh", ["pr", "view", number, "-R", repo, "--json", "comments,reviews"], { timeout: 25000 }),
      sh("gh", ["api", `repos/${repo}/pulls/${number}/comments?per_page=100`], { timeout: 25000 })
    ]);
    const mine = extractJson(own) || {};
    const talk = [];
    for (const comment of mine.comments || []) talk.push(said(comment.author?.login, comment.createdAt, comment.body, "comment", { url: comment.url || "" }));
    for (const review of mine.reviews || []) {
      if (!String(review.body || "").trim() && !SPEAKS_ALONE.includes(review.state)) continue;
      talk.push(said(review.author?.login, review.submittedAt, review.body, "review", { verdict: REVIEW_SAID[review.state] || "reviewed" }));
    }
    for (const comment of extractJson(inline) || []) {
      talk.push(said(comment.user?.login, comment.created_at, comment.body, "inline", {
        path: comment.path || "",
        line: comment.line || comment.original_line || 0,
        hunk: String(comment.diff_hunk || "").split("\n").slice(-4).join("\n"),
        url: comment.html_url || ""
      }));
    }
    return talk.sort((a, b) => String(a.when).localeCompare(String(b.when)));
  }

  function buildFile(file) {
    const language = languageOf(file.path);
    const { map, before, after } = diffMap(file.raw);
    const paintedAfter = paintLines(after.join("\n"), language);
    const paintedBefore = paintLines(before.join("\n"), language);
    const lines = map.slice(0, FILE_LINE_CAP).map((line) => {
      if (line.t === "gap" || line.t === "note") return line;
      const html = line.t === "removed" ? paintedBefore[line.i] : paintedAfter[line.i];
      return { t: line.t, a: line.a ?? null, d: line.d ?? null, h: html ?? "" };
    });
    return {
      path: file.path,
      added: file.added,
      removed: file.removed,
      mode: file.mode,
      binary: file.binary,
      picture: PICTURE.test(file.path),
      language,
      noise: NOISE.test(file.path),
      lines,
      truncated: Math.max(0, map.length - FILE_LINE_CAP)
    };
  }

  const sliceDiff = (raw) => sliceRaw(raw).map(buildFile);

  async function diffOf(key) {
    const held = rawDiffs.get(key);
    if (held && now() - held.at < 30000) return held.files;
    const [repo, number] = key.split("#");
    const raw = await sh("gh", ["pr", "diff", number, "-R", repo], { timeout: 40000 });
    const files = sliceDiff(raw);
    rawDiffs.set(key, { at: now(), files });
    return files;
  }

  async function shasOfPr(key) {
    const saved = prShas.get(key);
    if (saved && Date.now() - saved.at < PR_SHAS_FRESH) return saved.shas;
    const [repo, number] = key.split("#");
    const raw = extractJson(await sh("gh", ["api", `repos/${repo}/pulls/${number}`], { timeout: 25000 }));
    const shas = { after: raw?.head?.sha || "", before: raw?.base?.sha || "" };
    if (shas.after) prShas.set(key, { at: Date.now(), shas });
    return shas;
  }

  async function tokenForGithub() {
    if (ghToken !== null) return ghToken;
    ghToken = (await sh("gh", ["auth", "token"], { timeout: 10000 })).trim();
    return ghToken;
  }

  async function prPicture(key, path, side) {
    const kind = pictureKind(path);
    if (!kind) return { error: "that file is not an image", code: 400 };
    if (path.startsWith("/") || path.split("/").includes("..")) return { error: "that is not a path in a diff", code: 400 };
    const [repo] = key.split("#");
    const ref = (await shasOfPr(key))[side];
    if (!ref) return { error: "GitHub did not say which commit this side of the diff is", code: 502 };
    const token = await tokenForGithub();
    if (!token) return { error: "gh is not logged in on this machine", code: 502 };
    const where = `https://api.github.com/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${ref}`;
    let result;
    try {
      result = await fetchImpl(where, {
        headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github.raw", "user-agent": "hive" },
        signal: AbortSignal.timeout(25000)
      });
    } catch {
      return { error: "GitHub did not answer in time", code: 504 };
    }
    if (result.status === 404) return { error: "this image is not on that side of the diff", code: 404 };
    if (!result.ok) return { error: `GitHub answered ${result.status}`, code: 502 };
    if (Number(result.headers.get("content-length") || 0) > PICTURE_CAP) return { error: "that image is too heavy to open here", code: 413 };
    const bytes = Buffer.from(await result.arrayBuffer());
    if (bytes.length > PICTURE_CAP) return { error: "that image is too heavy to open here", code: 413 };
    return { ok: true, kind, bytes };
  }

  const prTools = createPrTools({
    gh: (args, options = {}) => shr("gh", args, { timeout: 30000, maxBuffer: 16 << 20, ...options }),
    git: (args, options = {}) => shr("git", args, { timeout: 30000, ...options }),
    readRegistry,
    writeRegistry,
    readLinks,
    talkOf: prTalk,
    now
  });

  function chatOf(name, where) {
    const seat = liveSessions().find((one) => one.name === name && (one.where || "local") === where) || null;
    const tree = (seat?.trees || []).find((one) => one?.path);
    const cwd = where === "local" ? tree?.path || seat?.cwd || "" : "";
    return { name, cwd: cwd && placeExists(cwd) ? cwd : "" };
  }

  const mayBeAnotherPr = (entry, session) => !!entry && Number.isFinite(Date.parse(entry.at)) && !(entry.checkedFor || []).includes(session);

  async function reopenedNumbers(doubtful, retired) {
    const reopened = new Map();
    const same = new Map();
    for (const [key, outcome] of await reads.read([...doubtful.keys()])) {
      if (!outcome.raw && !outcome.data?.missing) continue;
      if (Date.parse(outcome.raw?.createdAt || "") > Date.parse(retired.get(key).at)) reopened.set(key, doubtful.get(key));
      else same.set(key, doubtful.get(key));
    }
    if (!reopened.size && !same.size) return reopened;
    const at = new Date(now()).toISOString();
    const registry = (await readRegistry()).map((entry) => {
      if (reopened.has(entry.key)) return { key: entry.key, session: reopened.get(entry.key), at };
      return same.has(entry.key) ? { ...entry, checkedFor: [...new Set([...(entry.checkedFor || []), same.get(entry.key)])] } : entry;
    });
    await writeRegistry(registry);
    return reopened;
  }

  function checkDoubtful(doubtful, retired) {
    if (doubting || !doubtful.size) return;
    doubting = reopenedNumbers(doubtful, retired)
      .then((reopened) => { if (reopened.size) tellMoved(); })
      .catch(() => {})
      .finally(() => { doubting = null; });
  }

  async function collectPrs() {
    await loaded;
    const registry = await readRegistry();
    const retired = new Map(registry.filter((pr) => pr.retired).map((pr) => [pr.key, pr]));
    const chosen = new Set(registry.filter((pr) => pr.chosen && !pr.retired).map((pr) => pr.key));
    const fromHive = new Map();
    for (const pr of registry) if (!pr.retired) fromHive.set(pr.key, pr.session || "");
    const doubtful = new Map();
    for (const session of liveSessions()) {
      for (const link of session.prs) {
        const key = prKey(link);
        if (!key || fromHive.has(key) || doubtful.has(key)) continue;
        if (!retired.has(key)) fromHive.set(key, session.name);
        else if (mayBeAnotherPr(retired.get(key), session.name)) doubtful.set(key, session.name);
      }
    }
    checkDoubtful(doubtful, retired);
    const links = await readLinks();
    const linked = new Set(links.map((one) => one.key));
    const owners = ownersWithLinks(fromHive, links);
    const keys = [...owners.keys()];
    const unread = keys.filter((key) => !prCache.has(key));
    const firstReads = unread.length ? await reads.read(unread) : new Map();
    refreshStale(keys);
    const found = keys.map((key) => ({ ...shownData(key, firstReads.get(key)), session: owners.get(key), ...(linked.has(key) ? { linked: true } : {}) }));
    const me = await whoAmIOnGithub();
    const borrowed = me ? found.filter((pr) => fromHive.get(pr.key) && pr.author && pr.author !== me && !chosen.has(pr.key) && !pr.linked) : [];
    const done = found.filter((pr) => !pr.linked && (pr.missing || (prSettled(pr.state) && pr.updatedAt && Date.now() - Date.parse(pr.updatedAt) > PR_RETIRE_AFTER)));
    const gone = [...new Set([...done, ...borrowed])];
    if (gone.length) await retire(gone.map((pr) => pr.key));
    const list = found.filter((pr) => !gone.includes(pr));
    const order = { failed: 0, running: 1, passed: 2, none: 3 };
    return list.sort((a, b) => {
      const open = (pr) => (pr.state === "open" || pr.state === "draft" ? 0 : 1);
      return open(a) - open(b) || (order[a.ci] ?? 9) - (order[b.ci] ?? 9) || String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
  }

  const stampOfList = (prs, me) => createHash("sha1").update(JSON.stringify([me, prs])).digest("hex").slice(0, 16);

  function register(on, bodyOf) {
    on(null, "/api/prs", async (req, res, url, json) => {
      const [prs, me] = await Promise.all([collectPrs(), whoAmIOnGithub()]);
      const stamp = stampOfList(prs, me);
      if (url.searchParams.get("seen") === stamp) return json({ same: true, stamp, me });
      return json({ prs, me, stamp });
    });

    on("POST", "/api/prs/register", async (req, res, url, json) => {
      const { url: link, session } = await bodyOf(req);
      const key = prKey(link);
      if (!key) return json({ error: "send the PR url or owner/repo#number" }, 400);
      const registry = await readRegistry();
      const known = registry.find((pr) => pr.key === key);
      if (!known) registry.push({ key, session: session || "", chosen: true, at: new Date().toISOString() });
      else {
        delete known.retired;
        known.chosen = true;
        known.at = new Date().toISOString();
      }
      await writeRegistry(registry);
      forget(key);
      return json({ ok: true, key });
    });

    on("POST", "/api/prs/link", async (req, res, url, json) => {
      const { name, where, url: link } = await bodyOf(req);
      const session = String(name || "").trim();
      const key = prKey(link);
      if (!session) return json({ error: "say which chat the pull request goes with" }, 400);
      if (!key) return json({ error: "send the PR url or owner/repo#number" }, 400);
      if (!isLiveChat(session)) return json({ error: `there is no chat called ${session}` }, 404);
      await inLinksTurn(async () => writeLinks(withLink(await readLinks(), { session, where: where === "cloud" ? "cloud" : "local", key, at: new Date(now()).toISOString() })));
      forget(key);
      return json({ ok: true, key, linked: key });
    });

    on("POST", "/api/prs/unlink", async (req, res, url, json) => {
      const { name, url: link } = await bodyOf(req);
      const session = String(name || "").trim();
      if (!session) return json({ error: "say which chat to unlink" }, 400);
      const said = await inLinksTurn(async () => {
        const links = await readLinks();
        const held = links.find((one) => one.session === session);
        if (!held) return { status: 404, value: { error: "this chat has no pull request linked by hand" } };
        const key = link ? prKey(link) : held.key;
        if (key !== held.key) return { status: 409, value: { error: `${key || "that link"} is not the pull request linked to this chat; ${held.key} is` } };
        await writeLinks(withoutLink(links, session));
        return { status: 200, value: { ok: true, key: held.key, linked: "" } };
      });
      return json(said.value, said.status);
    });

    on("POST", "/api/prs/forget", async (req, res, url, json) => {
      const key = String((await bodyOf(req)).key || "");
      if (key) {
        await retire([key]);
        forget(key);
      }
      return json({ ok: true });
    });

    on(null, "/api/prs/notes", async (req, res, url, json) => {
      const key = prKey(url.searchParams.get("key"));
      if (!key) return json({ error: "missing key" }, 400);
      return json({ notes: (await readNotes())[key] || [] });
    });

    on("POST", "/api/prs/notes", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const key = prKey(body.key);
      if (!key) return json({ error: "missing key" }, 400);
      const note = cleanNote(body);
      if (note.error) return json({ error: note.error }, 400);
      const all = await readNotes();
      const said = addNote(all[key], note, { id: newId(), at: now() });
      if (said.error) return json({ error: said.error }, 400);
      all[key] = said.notes;
      await writeNotes(all);
      return json({ ok: true, note: said.note, notes: said.notes });
    });

    on("POST", "/api/prs/notes/edit", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const key = prKey(body.key);
      if (!key) return json({ error: "missing key" }, 400);
      const all = await readNotes();
      const said = editNote(all[key], String(body.id || ""), { text: body.text, resolved: body.resolved });
      if (said.error) return json({ error: said.error }, 400);
      all[key] = said.notes;
      await writeNotes(all);
      return json({ ok: true, note: said.note, notes: said.notes });
    });

    on("POST", "/api/prs/notes/remove", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const key = prKey(body.key);
      if (!key) return json({ error: "missing key" }, 400);
      const all = await readNotes();
      const said = removeNote(all[key], String(body.id || ""));
      if (said.error) return json({ error: said.error }, 400);
      all[key] = said.notes;
      if (!said.notes.length) delete all[key];
      await writeNotes(all);
      return json({ ok: true, notes: said.notes });
    });

    on("POST", "/api/prs/notes/batch", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const key = prKey(body.key);
      if (!key) return json({ error: "missing key" }, 400);
      const all = await readNotes();
      const open = openNotes(all[key]);
      if (!open.length) return json({ error: "every note on this PR is resolved — nothing to send" }, 400);
      const text = batchText({ key, url: String(body.url || ""), notes: open });
      const sentAt = now();
      all[key] = (all[key] || []).map((one) => (one.resolved ? one : { ...one, sentAt }));
      await writeNotes(all);
      return json({ ok: true, text, count: open.length, notes: all[key] });
    });

    on(null, "/api/prs/diff", async (req, res, url, json) => {
      const key = prKey(url.searchParams.get("key"));
      if (!key) return json({ error: "missing key" }, 400);
      const files = await diffOf(key);
      return json({ files: [...files.filter((file) => !file.noise), ...files.filter((file) => file.noise)] });
    });

    on(null, "/api/prs/attribution", async (req, res, url, json) => {
      const key = prKey(url.searchParams.get("key"));
      if (!key) return json({ error: "missing key" }, 400);
      const registry = await readRegistry();
      const session = String(url.searchParams.get("session") || registry.find((pr) => pr.key === key)?.session || "");
      if (!session) return json({ ok: true, seat: "", files: {}, added: 0, mine: 0, why: "no chat owns this PR" });
      const held = await transcriptOf(session);
      if (!held.text) return json({ ok: true, seat: session, files: {}, added: 0, mine: 0, why: held.why || "no transcript of that chat on this machine" });
      const files = await diffOf(key);
      const { written } = linesWrittenIn(held.text);
      return json({ ok: true, seat: session, ...attributeFiles(files, written) });
    });

    on(null, "/api/prs/picture", async (req, res, url, json) => {
      const key = prKey(url.searchParams.get("key"));
      const path = String(url.searchParams.get("path") || "");
      const side = url.searchParams.get("side") === "before" ? "before" : "after";
      if (!key || !path) return json({ error: "missing pr or path" }, 400);
      const out = await prPicture(key, path, side);
      if (!out.ok) return json({ error: out.error }, out.code || 404);
      res.writeHead(200, { "content-type": out.kind, "cache-control": "private, max-age=600", "content-length": out.bytes.length });
      return res.end(out.bytes);
    });

    on("POST", "/api/prs/tool", async (req, res, url, json) => {
      const asked = await bodyOf(req);
      const name = String(asked.name || "").trim();
      if (!name) return json({ error: "a PR tool runs for a chat of the hive, and no chat was named" }, 400);
      const tool = String(asked.tool || "");
      const need = PR_TOOL_NEEDS[tool];
      if (!need) return json({ error: `there is no PR tool called ${tool || "(none)"}` }, 400);
      if (!allows(ceilingOfChat(name), need)) return json({ error: `the chat ${name} may not use ${tool}: it needs ${need} access` }, 403);
      const done = await prTools.call(tool, asked.args, chatOf(name, asked.where === "cloud" ? "cloud" : "local"));
      if (done.error) return json({ error: done.error }, 400);
      if (PR_TOOL_WRITES.has(tool) && done.result?.repository && done.result?.number) forget(`${done.result.repository}#${done.result.number}`);
      return json({ ok: true, result: done.result });
    });

    on(null, "/api/prs/joblog", async (req, res, url, json) => {
      const key = prKey(url.searchParams.get("key"));
      const job = Number(url.searchParams.get("job") || 0);
      if (!key || !job) return json({ error: "missing pr or job" }, 400);
      const [repo] = key.split("#");
      const onlyFailed = url.searchParams.get("failed") === "1";
      const args = ["run", "view", "-R", repo, "--job", String(job), onlyFailed ? "--log-failed" : "--log"];
      const result = await shr("gh", args, { timeout: 45000 });
      if (result.out && result.out.trim()) return json(readJobLog(result.out));
      const why = /log not found|no logs|404/i.test(result.error)
        ? "GitHub did not keep a log for this job — it died before running any step"
        : (result.error.split("\n").filter(Boolean).pop() || "this job has no log to show").slice(0, 120);
      return json({ cut: 0, lines: [], empty: why });
    });

    on("POST", "/api/prs/rerun", async (req, res, url, json) => {
      const asked = await bodyOf(req);
      const key = prKey(asked.key);
      const run = Number(asked.run || 0);
      if (!key || !run) return json({ error: "missing pr or run" }, 400);
      const [repo] = key.split("#");
      const args = ["run", "rerun", String(run), "-R", repo];
      if (asked.failedOnly) args.push("--failed");
      const result = await shr("gh", args, { timeout: 40000 });
      forget(key);
      if (!result.ok) return json({ error: result.error.split("\n").filter(Boolean).pop() || "gh refused the rerun" }, 400);
      return json({ ok: true });
    });

    on(null, "/api/prs/talk", async (req, res, url, json) => {
      const key = prKey(url.searchParams.get("key"));
      if (!key) return json({ error: "missing key" }, 400);
      try {
        return json({ talk: await prTalk(key) });
      } catch (error) {
        return json({ error: String(error.message || error) }, 502);
      }
    });

    on(null, "/api/prs/commits", async (req, res, url, json) => {
      const key = prKey(url.searchParams.get("key"));
      if (!key) return json({ error: "missing key" }, 400);
      const [repo, number] = key.split("#");
      const raw = extractJson(await sh("gh", ["pr", "view", number, "-R", repo, "--json", "commits"], { timeout: 25000 }));
      return json({ commits: (raw?.commits || []).map(oneCommit).reverse() });
    });

    on("POST", "/api/prs/merge", async (req, res, url, json) => {
      const { key: rawKey, head: seen, whenGreen, force } = await bodyOf(req);
      const key = prKey(rawKey);
      if (!key) return json({ error: "missing key" }, 400);
      if (!isCommitSha(seen)) return json({ error: "missing the commit the merge is for" }, 400);
      const [repo, number] = key.split("#");
      const pinned = await headStill(key, seen);
      if (!pinned.head) return json(pinned, pinned.moved ? 409 : 400);
      const settings = extractJson(await sh("gh", ["repo", "view", repo, "--json", MERGE_SETTINGS], { timeout: 25000 }));
      const args = mergeArgs({ number, repository: repo, method: allowedMergeMethod(settings), head: pinned.head, auto: !!whenGreen, admin: !!force });
      const result = await shr("gh", args, { timeout: 60000 });
      forget(key);
      if (!result.ok && HEAD_MODIFIED.test(result.error)) return json(headMovedFrom(key, seen), 409);
      if (!result.ok) return json({ error: lastLines(result.error, 2) || "gh refused the merge" }, 400);
      return json({ ok: true, scheduled: !!whenGreen });
    });

    on("POST", "/api/prs/branch", async (req, res, url, json) => {
      const key = prKey((await bodyOf(req)).key);
      if (!key) return json({ error: "missing key" }, 400);
      const [repo, number] = key.split("#");
      const raw = extractJson(await sh("gh", ["pr", "view", number, "-R", repo, "--json", "state,headRefName,isCrossRepository"], { timeout: 25000 }));
      if (!raw?.headRefName) return json({ error: "gh did not return this PR" }, 502);
      if (raw.state === "OPEN") return json({ error: "the PR is still open: deleting its branch would close it" }, 400);
      if (raw.isCrossRepository) return json({ error: "the branch lives in a fork" }, 400);
      const result = await shr("gh", ["api", "-X", "DELETE", `repos/${repo}/git/refs/heads/${branchRef(raw.headRefName)}`], { timeout: 25000 });
      forget(key);
      if (!result.ok && !BRANCH_ALREADY_GONE.test(result.error)) return json({ error: result.error.split("\n").filter(Boolean).pop() || "gh refused to delete the branch" }, 400);
      return json({ ok: true });
    });

    on("POST", "/api/prs/review", async (req, res, url, json) => {
      const { key: rawKey, action, text, head: seen, comments: asked } = await bodyOf(req);
      const key = prKey(rawKey);
      if (!key) return json({ error: "missing key" }, 400);
      const [repo, number] = key.split("#");
      const event = Object.hasOwn(REVIEW_EVENT, action) ? REVIEW_EVENT[action] : "";
      if (!event) return json({ error: "unknown action" }, 400);
      const lines = reviewCommentsOf(asked);
      if (lines.error) return json({ error: lines.error }, 400);
      if (action !== "approve" && !String(text || "").trim() && !lines.comments.length) return json({ error: "write the comment" }, 400);
      if (!isCommitSha(seen)) return json({ error: "missing the commit the review is for" }, 400);
      const pinned = await headStill(key, seen);
      if (!pinned.head) return json(pinned, pinned.moved ? 409 : 400);
      const args = ["api", "-X", "POST", `repos/${repo}/pulls/${number}/reviews`, "-f", `event=${event}`, "-f", `commit_id=${pinned.head}`];
      if (String(text || "").trim()) args.push("-f", `body=${String(text)}`);
      const result = lines.comments.length
        ? await shr("gh", ["api", "-X", "POST", `repos/${repo}/pulls/${number}/reviews`, "--input", "-"], { timeout: 30000, input: JSON.stringify(reviewPayload({ event, head: pinned.head, text, comments: lines.comments })) })
        : await shr("gh", args, { timeout: 30000 });
      forget(key);
      if (!result.ok) return json({ error: lastLines(result.error) || "gh refused" }, 400);
      return json({ ok: true });
    });
  }

  return {
    register,
    prData,
    collectPrs,
    checksSummary,
    readJobLog,
    prTalk,
    oneCommit,
    prPicture,
    pictureKind,
    prCache,
    forget,
    readForWatch,
    idle,
    whoAmI: whoAmIOnGithub,
    paused: () => ghPausedUntil
  };
}

export function registerPrRoutes(on, context) {
  const domain = createPrDomain(context);
  domain.register(on, context.bodyOf);
  return domain;
}

export { NOISE, PICTURE };
