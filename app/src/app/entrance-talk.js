import { phrase } from "./core.js";

const AGENTS = { claude: "Claude", codex: "Codex", cursor: "Cursor", gemini: "Gemini", kimi: "Kimi", kiro: "Kiro", antigravity: "Antigravity", opencode: "OpenCode" };

const PARTS = ["name", "agent", "github", "project", "server", "ready"];

const PART_OF = {
  "name": "name",
  "look": "agent", "agent": "agent", "agents": "agent", "agent-wait": "agent", "agent-failed": "agent",
  "github": "github", "github-wait": "github", "github-failed": "github",
  "project-look": "project", "project-found": "project", "project-offer": "project", "project-list": "project", "project-folder": "project", "project-none": "project", "cloning": "project", "clone-failed": "project", "setup": "project", "setup-failed": "project",
  "missing": "server", "server": "server", "server-key": "server", "server-claude": "server", "server-code": "server",
  "ready": "ready"
};

const MAC_PARTS = ["mac", "mac-code", "mac-open"];

const agentName = (id) => AGENTS[id] || id;

const partOf = (at) => PART_OF[at] || "name";

const reached = (en, part) => PARTS.indexOf(partOf(en.at)) >= PARTS.indexOf(part);

const passed = (en, part) => PARTS.indexOf(partOf(en.at)) > PARTS.indexOf(part);

const says = (key, text, more = {}) => ({ key, kind: "says", text, ...more });

const said = (key, text) => ({ key, kind: "said", text });

const row = (key, tone, strong, text = "") => ({ key, kind: "row", tone, strong, text });

const button = (act, label, kind = "", more = {}) => ({ key: `${act}:${more.value || ""}`, act, label, kind, ...more });

const actions = (...list) => ({ kind: "actions", buttons: list.filter(Boolean) });

const field = (id, label, act, more = {}) => ({ kind: "field", id, label, act, ...more });

function agentTalk(en) {
  if (en.at === "look") return [row("look", "wait", "", phrase("Looking at this computer"))];
  const name = en.first;
  const lines = [];
  const both = en.had.agent && en.had.github;
  if (both) lines.push(says("hello", phrase("Nice to meet you, {name}. This computer already has your accounts.", { name })));
  else if (en.had.agent) lines.push(says("hello", phrase("Nice to meet you, {name}.", { name })));
  else lines.push(says("hello", phrase("Nice to meet you, {name}. I work with your Claude account.", { name })));
  if (en.other) lines.push(said("agent-other", phrase("Use another agent")), says("agent-which", phrase("Which one do you use?")));
  const label = agentName(en.agent);
  if (en.agentAsked) lines.push(said("agent-asked", en.agent === "claude" ? phrase("Sign in to {agent}", { agent: label }) : label));
  const live = en.live?.agent;
  if (en.at === "agent-wait") {
    if (live?.state === "installing") lines.push(row("agent-row", "wait", "", phrase("Downloading {agent}", { agent: label })));
    else {
      if (live?.state === "waiting" && en.agent === "claude") lines.push(says("agent-open", phrase("I opened the browser. Sign in to your account and come back here.")));
      if (live?.state === "waiting" && en.agent !== "claude") lines.push(says("agent-open", phrase("This is the sign-in of {agent}. Finish it here or on the page that opened.", { agent: label })), { key: "agent-terminal", kind: "terminal", agent: en.agent });
      lines.push(row("agent-row", "wait", "", live?.state === "waiting" ? phrase("Waiting for {agent} to confirm", { agent: label }) : phrase("Opening the sign-in")));
    }
  }
  if (en.at === "agent-failed") {
    const broke = live?.at === "install";
    lines.push(
      row("agent-row", "fail", broke ? phrase("{agent} did not finish downloading", { agent: label }) : phrase("{agent} did not confirm the sign-in", { agent: label })),
      says("agent-why", live?.reason === "network" ? phrase("The internet dropped halfway. When it is back, I can try again.") : live?.reason === "closed" ? phrase("The page in the browser may have closed before the end. Want to try again?") : live?.why || phrase("The page in the browser may have closed before the end. Want to try again?"))
    );
  }
  if (passed(en, "agent")) {
    if (en.bare) lines.push(said("agent-bare", phrase("Go on without an agent")));
    else lines.push(row("agent-row", "ok", phrase("{agent} connected", { agent: label }), en.agentEmail));
  }
  return lines;
}

function githubTalk(en) {
  const lines = [];
  const live = en.live?.github;
  if (!en.had.github) {
    lines.push(says("github", phrase("Now GitHub, where your projects live.")));
    if (en.githubAsked) lines.push(said("github-asked", phrase("Sign in to {agent}", { agent: "GitHub" })));
    if (en.at === "github-wait") {
      if (live?.code) lines.push(says("github-code", en.copied ? phrase("The GitHub page asks for this code. It is already copied, just paste it.") : phrase("The GitHub page asks for this code."), { code: live.code }));
      lines.push(row("github-row", "wait", "", live?.code ? phrase("Waiting for {agent} to confirm", { agent: "GitHub" }) : phrase("Asking GitHub for a code")));
    }
    if (en.at === "github-failed") lines.push(
      row("github-row", "fail", phrase("{agent} did not confirm the sign-in", { agent: "GitHub" })),
      says("github-why", live?.reason === "network" ? phrase("The internet dropped halfway. When it is back, I can try again.") : live?.reason === "expired" ? phrase("The code expired before you used it. I can ask for another one.") : live?.why || phrase("I can ask for another code."))
    );
  }
  if (passed(en, "github")) {
    if (en.githubSkipped) lines.push(said("github-skipped", phrase("Not now")));
    else lines.push(row("github-row", "ok", phrase("{agent} connected", { agent: "GitHub" }), en.githubLogin));
  }
  return lines;
}

function projectQuestion(en) {
  if (en.found) return says("project", phrase("I found {project} in the folder {folder}. Will you work on it?", { project: en.found.name, folder: en.found.shown }));
  if (en.offer) return says("project", en.offer.mine ? phrase("I found {project}, your project. Can I download it to this computer?", { project: en.offer.name }) : phrase("I found {project}, the project of your team. Can I download it to this computer?", { project: en.offer.name }));
  if (en.githubSkipped) return says("project", phrase("Which folder will you work in?"));
  if (en.projectsError) return says("project", en.projectsError === "network" ? phrase("I could not reach GitHub to see your projects.") : phrase("GitHub did not show me your projects."));
  if (en.projects && !en.projects.length) return says("project", phrase("I found no projects on your GitHub. Choose a folder of this computer."));
  return null;
}

function projectTalk(en) {
  const lines = [];
  const name = en.project?.name || "";
  const live = en.live?.clone;
  if (en.at === "project-look") return [row("project-look", "wait", "", phrase("Looking for your projects"))];
  const asked = projectQuestion(en);
  if (asked) lines.push(asked);
  if (en.browsed) {
    if (asked) lines.push(said("project-other", phrase("Choose another one")));
    lines.push(says("project-list", phrase("These are your most recent projects on GitHub.")));
  }
  if (en.answer) lines.push(said("project-answer", en.answer));
  if (en.at === "project-folder") lines.push(says("project-path", phrase("Write the whole path of the folder.")));
  if (en.at === "cloning") lines.push(row("project-row", "wait", phrase("Downloading {project}", { project: name }), live?.percent ? `${live.percent}%` : ""), { key: "project-bar", kind: "bar", percent: live?.percent || 0 });
  if (en.at === "clone-failed") lines.push(
    row("project-row", "fail", phrase("{project} did not finish downloading", { project: name })),
    says("project-why", live?.reason === "network" ? phrase("The internet dropped halfway. When it is back, I can download it again.") : live?.why || phrase("I can download it again."))
  );
  if (en.at === "setup") lines.push(row("project-row", "wait", "", phrase("Preparing {project}", { project: name })));
  if (en.at === "setup-failed") lines.push(row("project-row", "fail", phrase("{project} is not ready yet", { project: name })), says("project-why", en.setupError || phrase("the app did not answer — try again in a moment")));
  if (passed(en, "project")) lines.push(row("project-row", "ok", name, phrase("ready to use")));
  return lines;
}

function serverTalk(en) {
  const s = en.s || {};
  if (en.at === "missing") return [says("missing", phrase("This computer still needs this.")), ...en.missing.map((one) => ({ key: `missing-${one.name}`, kind: "command", strong: one.name, text: one.says, command: one.command }))];
  if (en.at === "server") return [says("server", phrase("The server of your team has not answered yet. I try again on my own.")), row("server-row", "wait", "", en.serverShown)];
  if (en.at === "server-key") return [
    says("server", phrase("The server of your team does not know this computer yet. Send this line to who takes care of it."), s.ownerKey ? { code: `HIVE_OWNER_KEY="${s.ownerKey}"`, long: true } : {}),
    row("server-row", "wait", "", phrase("Waiting for the server to accept this computer"))
  ];
  if (en.at === "server-claude" || en.at === "server-code") {
    const lines = [says("server", phrase("Last one: Claude also needs your account on the server, once."))];
    if (en.at === "server-code") lines.push(said("server-asked", phrase("Sign in to the Claude of the server")), says("server-open", phrase("The page signs you out first. Use your own Claude account and bring me the code it shows.")));
    if (en.serverError) lines.push(row("server-row", "fail", "", en.serverError));
    return lines;
  }
  return [];
}

function macTalk(en) {
  const lines = [says("mac", phrase("On the other computer, open the Hive, go to Devices and people and choose Connect another computer. Paste here the link it shows."))];
  if (en.at !== "mac") lines.push(said("mac-link", en.macShown));
  if (en.macAsked) lines.push(says("mac-asks", phrase("And which code does it show?")));
  if (en.at === "mac-open") lines.push(
    row("mac-row", "ok", en.mac.name, phrase("connected")),
    says("mac-allow", en.macError || phrase("It opens in its own window. The first time, allow this computer there."))
  );
  return lines;
}

function linesOf(en) {
  if (MAC_PARTS.includes(en.at)) return macTalk(en);
  const lines = [says("name", phrase("Hi! What is your name?"))];
  if (!en.first || en.at === "name") return lines;
  lines.push(said("name-said", en.name), ...agentTalk(en));
  if (reached(en, "github")) lines.push(...githubTalk(en));
  if (reached(en, "project")) lines.push(...projectTalk(en));
  if (reached(en, "server")) lines.push(...serverTalk(en));
  if (en.at === "ready") lines.push(says("ready", en.bare ? phrase("All set, {name}. When you sign in to an agent, your first chat opens from here.", { name: en.first }) : phrase("All set, {name}. What shall we do first?", { name: en.first })));
  return lines;
}

const folderButton = (kind = "txt") => button("folder", phrase("Use a folder of mine"), kind);

function replyOf(en) {
  const label = agentName(en.agent);
  const live = en.live || {};
  switch (en.at) {
    case "agent": return actions(button("agent-sign-in", phrase("Sign in to {agent}", { agent: "Claude" }), "main", { value: "claude" }), button("agents", phrase("Use another agent"), "txt"));
    case "agents": return actions(...Object.keys(AGENTS).filter((id) => id !== "claude").map((id) => button("agent-sign-in", agentName(id), "", { value: id })), button("agent-claude", phrase("Back to Claude"), "txt"));
    case "agent-wait": return {
      ...actions(live.agent?.url ? button("agent-open", phrase("Open the browser again")) : null, button("agent-cancel", phrase("Cancel"), "txt")),
      paste: en.agent === "claude" && live.agent?.state === "waiting" && !en.pastesAlone ? { id: "en-code", label: phrase("If the page shows a code, paste it here"), act: "agent-code" } : null
    };
    case "agent-failed": return actions(button("agent-sign-in", phrase("Try again"), "main", { value: en.agent }), button("agents", phrase("Use another agent")), button("bare", phrase("Go on without an agent"), "txt"));
    case "github": return actions(button("github-sign-in", phrase("Sign in to {agent}", { agent: "GitHub" }), "main"), button("github-skip", phrase("Not now"), "txt"));
    case "github-wait": return actions(live.github?.code ? button("github-open", phrase("Open the page again")) : null, button("github-cancel", phrase("Cancel"), "txt"));
    case "github-failed": return actions(button("github-sign-in", phrase("Try again"), "main"), button("github-skip", phrase("Not now"), "txt"));
    case "project-found": return actions(button("use-found", phrase("Use {project}", { project: en.found.name }), "main"), en.projects?.length ? button("browse", phrase("Choose another one")) : null, button("folder", en.projects?.length ? phrase("Use a folder of mine") : phrase("Choose another folder"), en.projects?.length ? "txt" : ""));
    case "project-offer": return actions(button("download", phrase("Download {project}", { project: en.offer.name }), "main"), en.projects.length > 1 ? button("browse", phrase("Choose another one")) : null, folderButton());
    case "project-list": return { kind: "list", rows: en.rows, find: en.find, at: en.pointed, label: phrase("Search a project"), none: phrase("No project with that name. Paste its GitHub address to download it."), other: phrase("Use a folder of this computer") };
    case "project-folder": return field("en-folder", phrase("Path of the folder"), "folder-typed", { value: en.typed, error: en.folderError, back: en.projects?.length || en.found ? phrase("Back") : "" });
    case "project-none": return actions(en.projectsError ? button("projects", phrase("Try again"), "main") : null, button("folder", phrase("Choose a folder"), en.projectsError ? "" : "main"));
    case "project-look": return actions(folderButton());
    case "cloning": return actions(button("clone-cancel", phrase("Cancel"), "txt"));
    case "clone-failed": return actions(button("clone-again", phrase("Try again"), "main"), folderButton());
    case "setup-failed": return actions(button("setup-again", phrase("Try again"), "main"), button("skip", phrase("Skip for now"), "txt"));
    case "missing": return actions(button("recheck", phrase("Check again"), "main", { busy: en.busy }), button("pass-missing", phrase("Go on without it"), "txt"));
    case "server": return actions(button("pass-server", phrase("Go on without the server")), en.s?.serverGuide ? button("guide", phrase("How to start a server"), "txt") : null);
    case "server-key": return actions(button("pass-server", phrase("Go on without the server"), "txt"));
    case "server-claude": return actions(button("server-sign-in", en.busy ? phrase("Opening the sign-in") : phrase("Sign in to the Claude of the server"), "main", { busy: en.busy }), button("pass-server", phrase("Not now"), "txt"));
    case "server-code": return field("en-server-code", phrase("The code"), "server-code", { busy: en.busy, back: phrase("Cancel"), open: phrase("Open the browser again") });
    case "mac": return field("en-mac", phrase("The link that the other computer shows"), "mac-link", { value: en.macTyped, error: en.macError, busy: en.busy, back: phrase("Back") });
    case "mac-code": return field("en-mac-code", phrase("The code"), "mac-code", { error: en.macError, busy: en.busy, back: phrase("Back") });
    case "mac-open": return actions(button("mac-show", phrase("Open the Hive of {name}", { name: en.mac.name }), "main"), button("mac-leave", phrase("Set up this computer too"), "txt"));
    case "ready": return en.bare
      ? actions(button("leave", phrase("Go to the Hive"), "main"), button("tour", phrase("Get to know the Hive")))
      : { kind: "first", tour: phrase("Get to know the Hive"), label: phrase("Write what you need"), model: en.model, modelLabel: phrase("Model") };
    default: return actions();
  }
}

const STEPS = [["name", "Your name"], ["agent", "Claude"], ["github", "GitHub"], ["project", "Project"]];

function stepsOf(en) {
  if (MAC_PARTS.includes(en.at)) return [{ key: "mac", label: phrase("The other computer"), state: en.at === "mac-open" ? "done" : "now" }];
  const list = STEPS.map(([part, label]) => ({
    key: part,
    label: part === "agent" ? agentName(en.agent) : phrase(label),
    state: passed(en, part) ? "done" : partOf(en.at) === part ? "now" : "next"
  }));
  if (reached(en, "server") && en.serverSeen) list.push({ key: "server", label: phrase("Server"), state: passed(en, "server") ? "done" : "now" });
  return list;
}

function talkOf(en) {
  return {
    opening: en.at === "name",
    asks: phrase("Hi! What is your name?"),
    placeholder: phrase("Your name"),
    title: phrase("Welcome to the Hive"),
    send: phrase("Send"),
    copy: phrase("Copy"),
    copied: phrase("Copied"),
    name: en.name,
    other: en.opensMacs ? phrase("Use the Hive of another computer") : "",
    nameError: en.nameError,
    steps: stepsOf(en),
    lines: linesOf(en),
    reply: { key: en.at, ...replyOf(en) },
    sandbox: en.s?.sandbox ? phrase("Sandbox") : "",
    skip: en.at !== "ready" ? phrase("Skip for now") : en.bare ? "" : phrase("Go to the Hive")
  };
}

export { AGENTS, agentName, partOf, talkOf };
