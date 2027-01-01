import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const APP = fileURLToPath(new URL("..", import.meta.url));
const VENDOR = {
  "/vendor/xterm.mjs": "node_modules/@xterm/xterm/lib/xterm.mjs",
  "/vendor/addon-fit.mjs": "node_modules/@xterm/addon-fit/lib/addon-fit.mjs",
  "/vendor/addon-web-links.mjs": "node_modules/@xterm/addon-web-links/lib/addon-web-links.mjs"
};

const SOLID = {
  "solid-js": "node_modules/solid-js/dist/solid.js",
  "solid-js/web": "node_modules/solid-js/web/dist/web.js",
  "solid-js/store": "node_modules/solid-js/store/dist/store.js"
};

export function resolve(specifier, context, next) {
  const bare = specifier.replace(/\?.*$/, "");
  if (SOLID[bare]) return { url: pathToFileURL(join(APP, SOLID[bare])).href, shortCircuit: true };
  if (VENDOR[bare]) return { url: pathToFileURL(join(APP, VENDOR[bare])).href, shortCircuit: true };
  if (bare.startsWith("/assets/")) return { url: pathToFileURL(join(APP, bare.slice(1))).href, shortCircuit: true };
  return next(specifier, context);
}

const JSX_CACHE = process.env.HIVE_TEST_JSX_CACHE || join(APP, "node_modules", ".cache", "hive-test-jsx");
let compilerKey = null;
function compilerVersion() {
  if (compilerKey) return compilerKey;
  const versionOf = (name) => JSON.parse(readFileSync(require.resolve(`${name}/package.json`), "utf8")).version;
  compilerKey = [versionOf("@babel/core"), versionOf("babel-preset-solid"), versionOf("babel-plugin-jsx-dom-expressions"), readFileSync(fileURLToPath(import.meta.url), "utf8")].join("\n");
  return compilerKey;
}

function cached(key) {
  try { return readFileSync(join(JSX_CACHE, `${key}.js`), "utf8"); } catch { return null; }
}

function keep(key, code) {
  try {
    mkdirSync(JSX_CACHE, { recursive: true });
    const spare = join(JSX_CACHE, `${key}.${process.pid}.tmp`);
    writeFileSync(spare, code);
    renameSync(spare, join(JSX_CACHE, `${key}.js`));
  } catch {}
}

let babel = null;
let solidPreset = null;
export function load(url, context, next) {
  if (!url.endsWith(".jsx")) return next(url, context);
  const filename = fileURLToPath(url);
  const source = readFileSync(filename, "utf8");
  const key = createHash("sha256").update(compilerVersion()).update("\0").update(filename).update("\0").update(source).digest("hex");
  const hit = cached(key);
  if (hit !== null) return { format: "module", source: hit, shortCircuit: true };
  babel ||= require("@babel/core");
  solidPreset ||= require("babel-preset-solid");
  const { code } = babel.transformSync(source, { filename, presets: [[solidPreset, { generate: "dom", hydratable: false }]], babelrc: false, configFile: false, cwd: APP });
  keep(key, code);
  return { format: "module", source: code, shortCircuit: true };
}
