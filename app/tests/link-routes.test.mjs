import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanLinkServices, readLinkServices } from "../lib/link-services.mjs";
import { aboutGithub, createLinkFacts, driveItemOf, registerLinkRoutes } from "../routes/links.mjs";

const DRIVE = "https://drive.acme.example";

function facts(more = {}) {
  const asked = [];
  const about = createLinkFacts({
    github: async (path) => { asked.push(path); return { title: "Cart keeps\nthe items", state: "open", draft: true }; },
    drive: async () => ({ url: `${DRIVE}/drive` }),
    driveTitle: async (id) => { asked.push(id); return "Plan of the week"; },
    ...more
  });
  return { about, asked };
}

test("a GitHub link asks for the one thing it names, and nothing that climbs out of the repository", () => {
  assert.equal(aboutGithub("https://github.com/acme/shop/pull/12/files").path, "repos/acme/shop/issues/12");
  assert.equal(aboutGithub("https://github.com/acme/shop.git").path, "repos/acme/shop");
  assert.equal(aboutGithub("https://github.com/acme/shop/commit/0123456789").path, "repos/acme/shop/commits/0123456789");
  for (const url of ["https://github.com/../../pull/1", "https://github.com/acme/shop/blob/main/a.js", "https://github.com.evil.test/acme/shop/pull/1", "http://github.com/acme/shop/pull/1", "https://github.com/acme/shop/issues/abc"]) {
    assert.equal(aboutGithub(url), null, url);
  }
});

test("the state of a PR comes from what GitHub says", () => {
  const { read } = aboutGithub("https://github.com/acme/shop/pull/12");
  assert.equal(read({ title: "t", state: "closed", pull_request: { merged_at: "2026-01-01" } }).state, "merged");
  assert.equal(read({ title: "t", state: "closed", pull_request: {} }).state, "closed");
  assert.equal(read({ title: "t", state: "open", draft: true }).state, "draft");
  assert.equal(read({ title: "t", state: "open" }).state, "open");
});

test("only the company drive that is set up is asked for a title", () => {
  assert.equal(driveItemOf(`${DRIVE}/drive/i/abcd-1234?tab=x`, `${DRIVE}/drive`), "abcd-1234");
  assert.equal(driveItemOf("https://drive.acme.example.evil.test/drive/i/abcd-1234", DRIVE), "");
  assert.equal(driveItemOf(`${DRIVE}/drive/i/abcd-1234`, ""), "");
});

test("any other site is never asked", async () => {
  const { about, asked } = facts();
  assert.deepEqual(await about("https://example.test/secret"), { title: "", state: "" });
  assert.deepEqual(asked, []);
});

test("one link is asked once, in one line, and an empty answer is asked again sooner", async () => {
  let at = 0;
  let said = null;
  const { about, asked } = facts({ now: () => at });
  const url = "https://github.com/acme/shop/pull/12";
  const both = await Promise.all([about(url), about(url)]);
  assert.deepEqual(both[0], { title: "Cart keeps the items", state: "draft" });
  assert.equal(asked.length, 1);
  assert.equal((await about(`${DRIVE}/drive/i/abcd-1234`)).title, "Plan of the week");

  let tries = 0;
  const empty = createLinkFacts({ github: async () => { tries += 1; return said; }, drive: async () => null, driveTitle: async () => "", now: () => at });
  await empty(url);
  await empty(url);
  assert.equal(tries, 1);
  at = 61_000;
  said = { title: "Now it answers", state: "open" };
  assert.equal((await empty(url)).title, "Now it answers");
});

test("many links pasted together ask a few at a time, and every one is answered", async () => {
  let running = 0;
  let most = 0;
  const { about } = facts({
    github: async (path) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((done) => setTimeout(done, 2));
      running -= 1;
      if (path.endsWith("/3")) throw new Error("offline");
      return { title: path, state: "open" };
    }
  });
  const said = await Promise.all(Array.from({ length: 12 }, (_, n) => about(`https://github.com/acme/shop/pull/${n + 1}`)));
  assert.equal(most, 3);
  assert.equal(said.filter((one) => one.title).length, 11);
});

test("a failure is no title, never an error", async () => {
  const { about } = facts({ github: async () => { throw new Error("offline"); } });
  assert.deepEqual(await about("https://github.com/acme/shop/pull/12"), { title: "", state: "" });
});

test("the route takes only an https address", async () => {
  const routes = new Map();
  registerLinkRoutes((method, path, run) => routes.set(path, run), { services: () => [{ at: "a.test", name: "A" }], about: async (link) => ({ title: link, state: "" }) });
  const call = (path, query = "") => new Promise((done) => routes.get(path)({}, {}, new URL(`http://x${path}${query}`), (body, status = 200) => done({ body, status })));
  assert.deepEqual((await call("/api/links/services")).body, { services: [{ at: "a.test", name: "A" }] });
  assert.equal((await call("/api/links/about", "?url=https%3A%2F%2Fa.test%2Fx")).body.title, "https://a.test/x");
  for (const bad of ["", "?url=http%3A%2F%2Fa.test", "?url=file%3A%2F%2F%2Fetc%2Fpasswd", `?url=https%3A%2F%2Fa.test%2F${"x".repeat(2100)}`]) assert.equal((await call("/api/links/about", bad)).status, 400, bad.slice(0, 40));
});

test("a service named by the deployment keeps only what is safe to draw", () => {
  assert.deepEqual(cleanLinkServices([
    { at: "Board.Acme.example/", name: " Board \n one ", path: "M1 1L9 9", dot: [1, 2, 3], color: "#abc" },
    { at: "https://a.test", name: "with a scheme" },
    { at: "a.test", name: "" },
    { at: "b.test", name: "B", path: "M1 1\"/><script>", dot: [1, 2, 3], color: "red;x" }
  ]), [
    { at: "board.acme.example", name: "Board one", path: "M1 1L9 9", dot: [1, 2, 3], color: "#abc" },
    { at: "b.test", name: "B" }
  ]);
  assert.deepEqual(cleanLinkServices({}), []);
});

test("the copy shipped with the app wins, the checkout fills in, and a folder never climbs out", () => {
  const root = mkdtempSync(join(tmpdir(), "hive-links-"));
  const put = (base, name) => {
    mkdirSync(join(root, base, "acme"), { recursive: true });
    writeFileSync(join(root, base, "acme", "links.json"), JSON.stringify([{ at: "a.test", name }]));
  };
  put("repo", "checkout");
  const places = { repo: join(root, "repo"), shipped: join(root, "shipped") };
  assert.equal(readLinkServices({ folder: "acme", ...places })[0].name, "checkout");
  put("hub", "hub");
  writeFileSync(join(root, "hub", "acme", "hive.defaults"), "");
  assert.equal(readLinkServices({ folder: "acme", ...places, hub: join(root, "hub") })[0].name, "hub");
  put("shipped", "shipped");
  assert.equal(readLinkServices({ folder: "acme", ...places, hub: join(root, "hub") })[0].name, "shipped");
  writeFileSync(join(root, "shipped", "acme", "links.json"), "{ not json");
  assert.deepEqual(readLinkServices({ folder: "acme", ...places }), []);
  for (const folder of ["", "..", "../acme", "/etc", ".hidden"]) assert.deepEqual(readLinkServices({ folder, ...places }), [], folder);
});
