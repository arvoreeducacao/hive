import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEPLOYMENT_KEYS, deploymentDefaults, deploymentScriptIn, withDeploymentDefaults, withHub } from "../lib/env.mjs";
import { shipDeployments } from "../build.mjs";

const ENV = fileURLToPath(new URL("../lib/env.mjs", import.meta.url));

function place(root, folder, text) {
  mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, folder, "hive.defaults"), text);
}

function scene() {
  const root = mkdtempSync(join(tmpdir(), "hive-defaults-"));
  const checkout = join(root, "checkout");
  const shipped = join(root, "shipped");
  place(checkout, "acme", "# where acme hosts it\nHIVE_NAMESPACE=acme-ns\nHIVE_REPOS_OWNER=acme-checkout\n");
  place(shipped, "acme", "HIVE_NAMESPACE=acme-ns\nHIVE_DOOR_DOMAIN=door.acme.example\n");
  return { root, checkout, shipped };
}

test("a config written before a new default learns it from the deployment, and what the config says still wins", () => {
  const { checkout, shipped } = scene();
  const config = { HIVE_DEV: "ana", HIVE_REPO: checkout, HIVE_DEPLOYMENT_DIR: "acme", HIVE_NAMESPACE: "ana-own-ns" };
  const filled = withDeploymentDefaults(config, { shipped });
  assert.equal(filled.HIVE_DOOR_DOMAIN, "door.acme.example");
  assert.equal(filled.HIVE_REPOS_OWNER, undefined, "with a copy shipped with the app, the checkout is not read at all");
  assert.equal(filled.HIVE_NAMESPACE, "ana-own-ns");
  assert.equal(filled.HIVE_DEV, "ana");
});

test("without a shipped copy the checkout fills the gaps", () => {
  const { checkout, root } = scene();
  const filled = withDeploymentDefaults({ HIVE_REPO: checkout, HIVE_DEPLOYMENT_DIR: "acme" }, { shipped: join(root, "none") });
  assert.equal(filled.HIVE_REPOS_OWNER, "acme-checkout");
});

test("a deployment kept in the hub wins over a checkout nobody pulls any more", () => {
  const { root, checkout } = scene();
  const hub = join(root, "hub");
  place(hub, "acme", "HIVE_DOOR_DOMAIN=hub.acme.example\n");
  const config = { HIVE_REPO: checkout, HIVE_HUB: hub, HIVE_DEPLOYMENT_DIR: "acme" };
  assert.deepEqual(deploymentDefaults(config, { shipped: join(root, "none") }), { HIVE_DOOR_DOMAIN: "hub.acme.example" });
  assert.deepEqual(deploymentDefaults({ ...config, HIVE_DEPLOYMENT_DIR: "../hub/acme" }, { shipped: join(root, "none") }), {});
});

test("a deployment that changed folders is found in the hub, and a repository cloned there is never taken for it", () => {
  const { root, checkout } = scene();
  const hub = join(root, "hub");
  mkdirSync(join(hub, "acme", "lib"), { recursive: true });
  place(hub, "a-stranger", "HIVE_RELEASE_REPO=stranger/hive\n");
  mkdirSync(join(hub, "a-stranger", ".git"));
  const config = { HIVE_REPO: checkout, HIVE_HUB: hub, HIVE_DEPLOYMENT_DIR: "acme" };
  const none = { shipped: join(root, "none") };
  assert.equal(deploymentDefaults(config, none).HIVE_REPOS_OWNER, "acme-checkout", "the clone was read as the team's own settings");
  place(hub, "hive-acme", "HIVE_DOOR_DOMAIN=hub.acme.example\n");
  assert.deepEqual(deploymentDefaults(config, none), { HIVE_DOOR_DOMAIN: "hub.acme.example" });
  assert.deepEqual(deploymentDefaults({ HIVE_HUB: hub }, none), {}, "nobody named a deployment, so none is guessed");
  assert.equal(deploymentScriptIn({ hub, repo: checkout, dir: "acme", name: "pod-power.sh" }), join(hub, "hive-acme", "scripts", "pod-power.sh"));
});

test("a deployment file only fills the deployment's addresses and names, never who this machine is or where it points", () => {
  const { checkout, shipped } = scene();
  place(shipped, "acme", [
    "HIVE_DOOR_DOMAIN=door.acme.example",
    "HIVE_POD=someone-0", "HIVE_HUB=/tmp/elsewhere", "HIVE_DEV=mallory", "HIVE_HUB_FOLDER=x", "HIVE_REPO=/tmp/x", "HIVE_REPO_FOLDER=x",
    "HIVE_EXTENSIONS_REPO=someone/else", "HIVE_SERVER_URL=https://evil.example", "HIVE_SERVER_KEY=k"
  ].join("\n"));
  const filled = deploymentDefaults({ HIVE_REPO: checkout, HIVE_DEPLOYMENT_DIR: "acme" }, { shipped });
  assert.deepEqual(Object.keys(filled), ["HIVE_DOOR_DOMAIN"]);
  assert.ok(DEPLOYMENT_KEYS.every((key) => !/^HIVE_(POD|HUB|DEV|HUB_FOLDER|REPO|REPO_FOLDER|SERVER_URL|SERVER_KEY|EXTENSIONS_REPO)$/.test(key)));
});

test("the copy shipped with the app wins over a checkout that was never pulled", () => {
  const { checkout, shipped } = scene();
  place(checkout, "acme", "HIVE_DOOR_DOMAIN=old.acme.example\n");
  assert.equal(deploymentDefaults({ HIVE_REPO: checkout, HIVE_DEPLOYMENT_DIR: "acme" }, { shipped }).HIVE_DOOR_DOMAIN, "door.acme.example");
});

test("with no deployment named, or one that climbs out of its folder, nothing is filled in", () => {
  const { checkout, shipped } = scene();
  assert.deepEqual(deploymentDefaults({ HIVE_REPO: checkout }, { shipped }), {});
  for (const folder of ["..", "../acme", "acme/../acme", "/etc", ".hidden"]) {
    assert.deepEqual(deploymentDefaults({ HIVE_REPO: checkout, HIVE_DEPLOYMENT_DIR: folder }, { shipped }), {}, folder);
  }
  assert.deepEqual(deploymentDefaults({ HIVE_REPO: join(checkout, "nowhere"), HIVE_DEPLOYMENT_DIR: "nobody" }, { shipped }), {});
});

test("the build ships every deployment's defaults next to the bundle, and only those", () => {
  const { root } = scene();
  const repo = join(root, "repo");
  place(repo, "acme", "HIVE_DOOR_DOMAIN=door.acme.example\n");
  writeFileSync(join(repo, "acme", "links.json"), "[]");
  writeFileSync(join(repo, "acme", "notes.md"), "not shipped");
  mkdirSync(join(repo, "app"), { recursive: true });
  const outdir = join(root, "dist");
  assert.deepEqual(shipDeployments({ repo, outdir }), ["acme"]);
  assert.match(readFileSync(join(outdir, "deployments", "acme", "hive.defaults"), "utf8"), /door\.acme\.example/);
  assert.deepEqual(readdirSync(join(outdir, "deployments", "acme")).sort(), ["hive.defaults", "links.json"]);
});

test("the Hive boots with the door domain of a config that never had it", () => {
  const { root, checkout } = scene();
  const home = join(root, "home");
  mkdirSync(home);
  writeFileSync(join(home, "config"), `HIVE_DEV=ana\nHIVE_REPO=${checkout}\nHIVE_DEPLOYMENT_DIR=acme\n`);
  place(checkout, "acme", "HIVE_DOOR_DOMAIN=boards.acme.example\n");
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("HIVE_") && key !== "KUBERNETES_SERVICE_HOST"));
  const said = execFileSync(process.execPath, ["--input-type=module", "-e", `const e = await import(${JSON.stringify(ENV)}); console.log(e.DOOR_DOMAIN);`], { env: { ...env, HIVE_HOME: home }, encoding: "utf8" }).trim();
  assert.equal(said, "boards.acme.example");
});

test("a stale bundle rebuilt at boot ships the deployment files too", async () => {
  const { root } = scene();
  const app = join(root, "app");
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, "build.mjs"), `export async function buildApp() { throw new Error("only the shipping build may run"); }\nexport async function buildAndShip() { (await import("node:fs")).writeFileSync(${JSON.stringify(join(root, "shipped.txt"))}, "yes"); }\n`);
  const { rebuildWhenStale } = await import("../lib/fresh-bundle.mjs");
  assert.equal(await rebuildWhenStale(app, { stale: () => true, log: (line) => assert.fail(line) }), true);
  assert.equal(readFileSync(join(root, "shipped.txt"), "utf8"), "yes");
});

test("a new folder changes its own line and keeps every other one", () => {
  const before = "HIVE_DEV=ada\nHIVE_HUB=/home/ada/old\nHIVE_REPO=/opt/hive\nHIVE_SERVER_URL=https://hive.example.com\n\n";
  assert.equal(withHub(before, "/home/ada/new"), "HIVE_DEV=ada\nHIVE_REPO=/opt/hive\nHIVE_SERVER_URL=https://hive.example.com\nHIVE_HUB=/home/ada/new\n");
  assert.equal(withHub("", "/home/ada/new"), "HIVE_HUB=/home/ada/new\n");
});
