import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PROVIDERS, PROVIDER_IDS, ACCOUNT_IN_COMMAND, accountDirFromEnv, accountNameInCommand, linkInto, mirrorHome, oneLoginOnly, providerEnv, providerEnvDir, providerHome, providerOwn, providerRanDry, providerSelfDir } from "../engine/providers.mjs";

test("every agent the hive seats is a provider, and each says how a login is kept apart", () => {
  assert.deepEqual(PROVIDER_IDS, ["claude", "codex", "kimi", "kiro", "cursor", "gemini", "antigravity", "opencode"]);
  for (const spec of Object.values(PROVIDERS)) {
    assert.ok(spec.binary && spec.homeEnv && spec.home && spec.label && /^#[0-9A-Fa-f]{6}$/.test(spec.color), `${spec.id} is missing a field`);
    assert.ok(Array.isArray(spec.own) && Array.isArray(spec.login), `${spec.id} says nothing about its login`);
  }
});

test("the home an agent keeps itself in follows the platform when the CLI does", () => {
  assert.equal(providerHome("kiro", "linux"), ".local/share");
  assert.equal(providerHome("kiro", "darwin"), "Library/Application Support");
  assert.equal(providerHome("cursor", "linux"), ".config");
  assert.equal(providerHome("cursor", "darwin"), ".cursor");
  assert.equal(providerHome("opencode", "darwin"), ".local/share", "only the agents that move name a platform");
  assert.equal(providerHome("claude", "darwin"), ".claude");
  assert.equal(providerHome("nobody", "darwin"), "");
});

test("what a login keeps to itself moves with the home", () => {
  assert.deepEqual(providerOwn("cursor", "linux"), ["cursor/auth.json"]);
  assert.deepEqual(providerOwn("cursor", "darwin"), ["auth.json"], "on a mac the home already is ~/.cursor");
  assert.deepEqual(providerOwn("kiro", "darwin"), ["kiro-cli/data.sqlite3"], "the file keeps its name inside either home");
  assert.deepEqual(providerOwn("codex", "darwin"), ["auth.json"]);
  assert.deepEqual(providerOwn("nobody", "darwin"), []);
});

test("a second login is refused where the CLI would answer as the first", () => {
  assert.match(oneLoginOnly("kiro", "darwin"), /one login per mac/);
  assert.match(oneLoginOnly("cursor", "darwin"), /one login per mac/);
  assert.equal(oneLoginOnly("kiro", "linux"), "");
  assert.equal(oneLoginOnly("cursor", "linux"), "");
  assert.equal(oneLoginOnly("codex", "darwin"), "");
});

test("a login folder becomes the variable its CLI reads, share/ inside it for the xdg ones", () => {
  assert.deepEqual(providerEnv("claude", "/h/.hive/accounts/work"), { CLAUDE_CONFIG_DIR: "/h/.hive/accounts/work" });
  assert.deepEqual(providerEnv("codex", "/h/.hive/providers/codex/accounts/work"), { CODEX_HOME: "/h/.hive/providers/codex/accounts/work" });
  assert.deepEqual(providerEnv("kimi", "/h/x"), { KIMI_CODE_HOME: "/h/x" });
  assert.deepEqual(providerEnv("kiro", "/h/x"), { XDG_DATA_HOME: "/h/x/share" });
  assert.deepEqual(providerEnv("opencode", "/h/x"), { XDG_DATA_HOME: "/h/x/share" });
  assert.deepEqual(providerEnv("cursor", "/h/x"), { XDG_CONFIG_HOME: "/h/x/config" });
  assert.deepEqual(providerEnv("codex", ""), {}, "the login everybody starts with sets nothing");
  assert.deepEqual(providerEnv("gemini", "/h/x"), { GEMINI_CLI_HOME: "/h/x/home" }, "gemini's variable names a whole home");
  assert.deepEqual(providerEnv("aider", "/h/x"), {});
  assert.equal(providerEnvDir("kiro", "/h/x"), "/h/x/share");
  assert.equal(providerSelfDir("gemini", "/h/x"), "/h/x/home/.gemini", "the CLI makes its own folder inside that home");
  assert.equal(providerSelfDir("kiro", "/h/x"), "/h/x/share");
  assert.equal(providerSelfDir("gemini", ""), "");
});

test("the environment a seat runs in reads back as the login folder, or nothing", () => {
  assert.equal(accountDirFromEnv("codex", { CODEX_HOME: "/h/p/codex/accounts/work/" }), "/h/p/codex/accounts/work");
  assert.equal(accountDirFromEnv("codex", {}), "");
  assert.equal(accountDirFromEnv("kiro", { XDG_DATA_HOME: "/h/p/kiro/accounts/work/share" }), "/h/p/kiro/accounts/work");
  assert.equal(accountDirFromEnv("kiro", { XDG_DATA_HOME: "/home/someone/.local/share" }), "", "a machine-wide xdg folder is not a login");
  assert.equal(accountDirFromEnv("cursor", { XDG_CONFIG_HOME: "/h/p/cursor/accounts/work/config" }), "/h/p/cursor/accounts/work");
  assert.equal(accountDirFromEnv("cursor", { XDG_CONFIG_HOME: "/home/someone/.config" }), "");
  assert.equal(accountDirFromEnv("gemini", { GEMINI_CLI_HOME: "/h/p/gemini/accounts/work/home" }), "/h/p/gemini/accounts/work");
  assert.equal(accountDirFromEnv("gemini", { GEMINI_CLI_HOME: "/srv/gemini-job" }), "");
  assert.equal(accountDirFromEnv("claude", { CLAUDE_CONFIG_DIR: "/h/.hive/accounts/work" }), "/h/.hive/accounts/work");
});

test("the name of the login is read out of the command tmux started, whichever variable carried it", () => {
  assert.equal(accountNameInCommand("cd /repo; CLAUDE_CONFIG_DIR=/h/.hive/accounts/work HIVE_SEAT=a claude"), "work");
  assert.equal(accountNameInCommand("CODEX_HOME='/h/.hive/providers/codex/accounts/spare' HIVE_SEAT=a codex"), "spare");
  assert.equal(accountNameInCommand("XDG_DATA_HOME=/h/.hive/providers/kiro/accounts/team/share kiro-cli chat"), "team");
  assert.equal(accountNameInCommand("XDG_CONFIG_HOME=/h/.hive/providers/cursor/accounts/pro/config cursor-agent --force"), "pro");
  assert.equal(accountNameInCommand("HIVE_SEAT=a kimi --yolo"), "");
  assert.ok(ACCOUNT_IN_COMMAND.test("KIMI_CODE_HOME=/x kimi"));
});

test("a refusal is read as a spent login, a lost login, or neither — per agent", () => {
  assert.equal(providerRanDry("claude", "You've hit your 5-hour limit · resets 1:10pm (America/Sao_Paulo)").why, "spent");
  assert.equal(providerRanDry("codex", "usage_limit_reached: You have hit your usage limit").why, "spent");
  assert.equal(providerRanDry("codex", "rate limit exceeded: try again later").why, "spent");
  assert.equal(providerRanDry("codex", "Not logged in. Run codex login").why, "login");
  assert.equal(providerRanDry("kimi", "exceeded your current quota, please check your account balance").why, "spent");
  assert.equal(providerRanDry("kimi", "No token for \"kimi-code\". Run /login to authenticate.").why, "login");
  assert.equal(providerRanDry("kiro", "ThrottlingException: Too many requests").why, "spent");
  assert.equal(providerRanDry("kiro", "Not logged in").why, "login");
  assert.equal(providerRanDry("opencode", "ProviderAuthError: openai").why, "login");
  assert.equal(providerRanDry("opencode", "429 rate limit").why, "spent");
  assert.equal(providerRanDry("cursor", "Authentication required. Please run 'agent login' first").why, "login");
  assert.equal(providerRanDry("cursor", "You have hit your usage limit for this billing cycle").why, "spent");
  const year = new Date().getUTCFullYear() + 2;
  const apiLimit = `API Error: 400 You have reached your specified API usage limits. You will regain access on ${year}-01-01 at 00:00 UTC.`;
  for (const agent of ["claude", "opencode", "cursor"]) assert.deepEqual(providerRanDry(agent, apiLimit), { why: "spent", says: apiLimit, until: Date.UTC(year, 0, 1) });
  assert.equal(providerRanDry("codex", "the app-server stopped answering"), null);
  assert.equal(providerRanDry("kimi", ""), null);
  assert.equal(providerRanDry("gemini", "Gemini API key is missing or not configured.").why, "login");
  assert.equal(providerRanDry("gemini", "[API Error: RESOURCE_EXHAUSTED: Quota exceeded for quota metric]").why, "spent");
  assert.equal(providerRanDry("gemini", "the pipe broke"), null);
  assert.equal(providerRanDry("gemini", "BILLING_DISABLED: This API method requires billing to be enabled.").why, "spent");
  assert.equal(providerRanDry("codex", "billing_not_active: Please add a payment method").why, "spent");
  assert.equal(providerRanDry("codex", "billing_hard_limit_reached").why, "spent");
  assert.equal(providerRanDry("cursor", "No active subscription. Please upgrade your plan.").why, "spent");
  assert.equal(providerRanDry("antigravity", "HTTP 402: Payment Required").why, "spent");
  assert.equal(providerRanDry("codex", "server error while billing enabled on line 402"), null);
  assert.equal(providerRanDry("aider", "rate limit"), null);
  assert.equal(providerRanDry("aider", "billing is not enabled"), null);
});

const withoutDeveloperMode = (source, target, type) => {
  if (type !== "junction") throw Object.assign(new Error(`EPERM: operation not permitted, symlink '${source}' -> '${target}'`), { code: "EPERM" });
  symlinkSync(source, target, type);
};

const sameFile = (a, b) => {
  const one = statSync(a, { bigint: true });
  const two = statSync(b, { bigint: true });
  return one.dev === two.dev && one.ino === two.ino;
};

function personHome() {
  const root = mkdtempSync(join(tmpdir(), "hive-mirror-"));
  const home = join(root, "person");
  mkdirSync(join(home, "skills", "review"), { recursive: true });
  writeFileSync(join(home, "skills", "review", "SKILL.md"), "how I review");
  writeFileSync(join(home, "config.toml"), "model = \"gpt\"\n");
  writeFileSync(join(home, "auth.json"), "the person's token");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(home, "state", "token.json"), "the person's state");
  writeFileSync(join(home, "state", "feed.json"), "{}");
  return { root, home };
}

test("on windows without developer mode a folder is linked as a junction and a file as a hard link, so a login still shares the person's files", () => {
  const { root, home } = personHome();
  try {
    const to = join(root, "login");
    mirrorHome(home, to, ["auth.json", "state/token.json"], { platform: "win32", symlink: withoutDeveloperMode });
    assert.ok(lstatSync(join(to, "skills")).isSymbolicLink(), "the folder is a junction, which reads as a link");
    assert.equal(realpathSync(join(to, "skills")), realpathSync(join(home, "skills")));
    assert.equal(readFileSync(join(to, "skills", "review", "SKILL.md"), "utf8"), "how I review");
    assert.equal(lstatSync(join(to, "config.toml")).isSymbolicLink(), false);
    assert.ok(sameFile(join(to, "config.toml"), join(home, "config.toml")), "the file is the person's own, under a second name");
    appendFileSync(join(to, "config.toml"), "effort = \"high\"\n");
    assert.equal(readFileSync(join(home, "config.toml"), "utf8"), "model = \"gpt\"\neffort = \"high\"\n", "a setting changed on the login is the person's setting");
    assert.equal(existsSync(join(to, "auth.json")), false, "the login starts signed out");
    assert.equal(lstatSync(join(to, "state")).isSymbolicLink(), false, "a folder holding a login's own file stays real");
    assert.ok(sameFile(join(to, "state", "feed.json"), join(home, "state", "feed.json")));
    assert.equal(existsSync(join(to, "state", "token.json")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a sqlite database is never hard linked: it keeps its journal beside the name it was opened by, so two logins would write two journals into one file", () => {
  const { root, home } = personHome();
  try {
    writeFileSync(join(home, "opencode.db"), Buffer.concat([Buffer.from("SQLite format 3\0", "latin1"), Buffer.alloc(84)]));
    writeFileSync(join(home, "opencode.db-wal"), "wal");
    writeFileSync(join(home, "opencode.db-shm"), "shm");
    writeFileSync(join(home, "history.db-journal"), "journal");
    writeFileSync(join(home, "notes.db"), "not a database, only named like one");
    const to = join(root, "login");
    mirrorHome(home, to, [], { platform: "win32", symlink: withoutDeveloperMode });
    for (const kept of ["opencode.db", "opencode.db-wal", "opencode.db-shm", "history.db-journal"]) assert.equal(existsSync(join(to, kept)), false, `${kept} would be shared without its journal`);
    assert.ok(sameFile(join(to, "notes.db"), join(home, "notes.db")), "the name alone keeps nothing out");
    assert.ok(sameFile(join(to, "config.toml"), join(home, "config.toml")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a symlink that is allowed is still the link, on windows too, and off windows a refused one stays refused as before", () => {
  const made = [];
  linkInto("/person/config.toml", "/login/config.toml", { platform: "win32", symlink: (source, target, type) => { made.push([source, target, type]); } });
  assert.deepEqual(made, [["/person/config.toml", "/login/config.toml", undefined]], "with developer mode on, windows links the way it did");
  const { root, home } = personHome();
  try {
    for (const platform of ["linux", "darwin"]) {
      const to = join(root, platform);
      mirrorHome(home, to, ["auth.json"], { platform, symlink: withoutDeveloperMode });
      assert.equal(existsSync(join(to, "skills")), false, `${platform} gained a junction`);
      assert.equal(existsSync(join(to, "config.toml")), false, `${platform} gained a hard link`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
