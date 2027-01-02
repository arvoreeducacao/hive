const { execFile } = require("node:child_process");
const { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { dirname, join } = require("node:path");

const CODE_EXTENSIONS = [
  "js", "mjs", "cjs", "jsx", "ts", "tsx", "cts", "json", "jsonc", "json5", "md", "mdx", "markdown", "yaml", "yml", "toml", "ini", "conf", "cfg", "env", "lock",
  "sh", "bash", "zsh", "fish", "py", "rb", "ex", "exs", "eex", "heex", "erl", "go", "rs", "java", "kt", "kts", "swift", "c", "h", "cc", "cpp", "hpp", "m", "mm",
  "cs", "php", "pl", "lua", "r", "scala", "clj", "dart", "sql", "graphql", "gql", "prisma", "proto", "css", "scss", "sass", "less", "vue", "svelte", "astro",
  "xml", "diff", "patch", "tf", "hcl", "ipynb", "gradle", "groovy", "vim", "zig", "nix"
];

const OSASCRIPT = "/usr/bin/osascript";
const SERVICES_LIST = "/System/Library/CoreServices/pbs";
const SCRIPT_WAIT = 20000;
const BUNDLE_ID = /^[A-Za-z0-9][A-Za-z0-9.-]{2,154}$/;
const LABEL_MAX = 60;
const WORKFLOW = "Hive - new chat.workflow";

const HANDLERS_SCRIPT = `
ObjC.import("AppKit");
ObjC.import("CoreServices");
function run(argv) {
  const asked = JSON.parse(argv[0]);
  const ALL_ROLES = 0xFFFFFFFF;
  const handlerOf = (type) => {
    const said = ObjC.castRefToObject($.LSCopyDefaultRoleHandlerForContentType($(type), ALL_ROLES));
    return said.isNil() ? "" : said.js;
  };
  const isOurs = (handler) => handler.toLowerCase() === asked.bundle.toLowerCase();
  const give = (type, bundle) => $.LSSetDefaultRoleHandlerForContentType($(type), ALL_ROLES, $(bundle)) === 0;
  if (!asked.on) {
    for (const type of Object.keys(asked.before)) if (asked.before[type] && isOurs(handlerOf(type))) give(type, asked.before[type]);
    return JSON.stringify({ before: {}, taken: 0 });
  }
  $.NSBundle.bundleWithPath("/System/Library/Frameworks/UniformTypeIdentifiers.framework").load;
  const UTType = $.NSClassFromString("UTType");
  const before = {};
  let taken = 0;
  for (const extension of asked.extensions) {
    const found = UTType.typeWithFilenameExtension($(extension));
    if (found.isNil()) continue;
    const type = found.identifier.js;
    if (type in before) continue;
    const handler = handlerOf(type);
    before[type] = isOurs(handler) ? asked.before[type] || "" : handler;
    if (isOurs(handler) || give(type, asked.bundle)) taken += 1;
  }
  return JSON.stringify({ before, taken });
}
`;

function bundleIdIn(plist) {
  const id = (/<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)<\/string>/.exec(String(plist || "")) || [])[1] || "";
  return BUNDLE_ID.test(id) ? id : "";
}

const escaped = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function plistValue(value) {
  if (Array.isArray(value)) return `<array>${value.map(plistValue).join("")}</array>`;
  if (value && typeof value === "object") return `<dict>${Object.entries(value).map(([key, one]) => `<key>${escaped(key)}</key>${plistValue(one)}`).join("")}</dict>`;
  if (typeof value === "boolean") return value ? "<true/>" : "<false/>";
  if (typeof value === "number") return `<integer>${Math.trunc(value)}</integer>`;
  return `<string>${escaped(value)}</string>`;
}

const plistOf = (value) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">${plistValue(value)}</plist>
`;

const FINDER = "com.apple.finder";
const FINDER_APP = "/System/Library/CoreServices/Finder.app";
const FOLDER_INPUT = "com.apple.Automator.fileSystemObject.folder";
const NO_OUTPUT = "com.apple.Automator.nothing";

const serviceInfo = (label) => ({
  NSServices: [{
    NSBackgroundColorName: "background",
    NSIconName: "NSActionTemplate",
    NSMenuItem: { default: label },
    NSMessage: "runWorkflowAsService",
    NSRequiredContext: { NSApplicationIdentifier: FINDER },
    NSSendFileTypes: ["public.folder"]
  }]
});

const serviceSteps = (bundle) => ({
  AMApplicationBuild: "534",
  AMApplicationVersion: "2.10",
  AMDocumentVersion: "2",
  actions: [{
    action: {
      AMAccepts: { Container: "List", Optional: true, Types: ["com.apple.cocoa.string"] },
      AMActionVersion: "2.0.3",
      AMApplication: ["Automator"],
      AMProvides: { Container: "List", Types: ["com.apple.cocoa.string"] },
      ActionBundlePath: "/System/Library/Automator/Run Shell Script.action",
      ActionName: "Run Shell Script",
      ActionParameters: { COMMAND_STRING: `/usr/bin/open -b ${bundle} "$@"`, CheckedForUserDefaultShell: true, inputMethod: 1, shell: "/bin/zsh", source: "" },
      BundleIdentifier: "com.apple.RunShellScript",
      CFBundleVersion: "2.0.3",
      CanShowSelectedItemsWhenRun: false,
      CanShowWhenRun: true,
      Category: ["AMCategoryUtilities"],
      "Class Name": "RunShellScriptAction",
      InputUUID: "0B4A7C52-1B5E-4B6E-9C0D-6E0B5D0F7A11",
      OutputUUID: "5D6F2E0A-77C4-4F0B-8C38-2B6C1E9A4D22",
      UUID: "9E31C7D8-3A0F-4E59-A1F4-7C2D8B5E6F33",
      UnlocalizedApplications: ["Automator"],
      isViewVisible: 1
    },
    isViewVisible: 1
  }],
  connectors: {},
  workflowMetaData: {
    applicationBundleID: FINDER,
    applicationPath: FINDER_APP,
    inputTypeIdentifier: FOLDER_INPUT,
    outputTypeIdentifier: NO_OUTPUT,
    presentationMode: 15,
    processesInput: false,
    serviceApplicationBundleID: FINDER,
    serviceApplicationPath: FINDER_APP,
    serviceInputTypeIdentifier: FOLDER_INPUT,
    serviceOutputTypeIdentifier: NO_OUTPUT,
    serviceProcessesInput: false,
    systemImageName: "NSActionTemplate",
    useAutomaticInputType: false,
    workflowTypeIdentifier: "com.apple.Automator.servicesMenu"
  }
});

const runFile = (command, args) => new Promise((done, fail) => {
  execFile(command, args, { timeout: SCRIPT_WAIT }, (wrong, out) => (wrong ? fail(wrong) : done(String(out))));
});

function createFinder({ bundle, hiveHome, userHome, run = runFile }) {
  const kept = join(hiveHome, "finder.json");
  const service = join(userHome, "Library", "Services", WORKFLOW);

  const memory = () => {
    try { return JSON.parse(readFileSync(kept, "utf8")) || {}; } catch { return {}; }
  };
  const keep = (next) => {
    mkdirSync(dirname(kept), { recursive: true });
    writeFileSync(kept, JSON.stringify(next, null, 2));
  };
  const now = () => ({ code: memory().code === true, folders: existsSync(service) });

  async function setCode(on) {
    const before = memory().before || {};
    const said = JSON.parse(await run(OSASCRIPT, ["-l", "JavaScript", "-e", HANDLERS_SCRIPT, JSON.stringify({ on, bundle, before, extensions: CODE_EXTENSIONS })]));
    if (on && !said.taken) throw new Error("macOS kept the apps it had");
    keep({ code: on, before: said.before });
  }

  async function setFolders(on, label) {
    rmSync(service, { recursive: true, force: true });
    if (on) {
      const contents = join(service, "Contents");
      mkdirSync(contents, { recursive: true });
      writeFileSync(join(contents, "document.wflow"), plistOf(serviceSteps(bundle)));
      writeFileSync(join(contents, "Info.plist"), plistOf(serviceInfo(label)));
    }
    await run(SERVICES_LIST, ["-update"]).catch(() => "");
  }

  async function set(what, on, label = "") {
    const said = String(label).replace(/\s+/g, " ").trim().slice(0, LABEL_MAX) || "Open a Hive chat here";
    try {
      if (what === "code") await setCode(!!on);
      else if (what === "folders") await setFolders(!!on, said);
      else return { ok: false, error: "no such switch", now: now() };
      return { ok: true, now: now() };
    } catch (wrong) {
      return { ok: false, error: String(wrong?.message || wrong).split("\n")[0], now: now() };
    }
  }

  return { now, set };
}

module.exports = { CODE_EXTENSIONS, HANDLERS_SCRIPT, WORKFLOW, bundleIdIn, createFinder, plistOf, serviceInfo, serviceSteps };
