export function seatLink(name) {
  return `hive://seat/${encodeURIComponent(name)}`;
}

function questionsOf(seat) {
  return (seat.asks || []).flatMap((ask) => (ask.questions || []).map((question) => ({ ...question, ask: ask.id })));
}

function chatOf(seat) {
  return {
    name: seat.name,
    where: seat.where || "local",
    title: String(seat.title || "").trim() || seat.name,
    mission: String(seat.description || "").trim(),
    now: String(seat.now || seat.summary || "").trim(),
    state: seat.state || "",
    model: seat.model || "",
    by: seat.by || "",
    asks: seat.asks || [],
    questions: questionsOf(seat)
  };
}

function startingOf(job) {
  return {
    name: job.name,
    where: job.where || "local",
    title: String(job.mission || "").trim() || job.name,
    mission: String(job.mission || "").trim(),
    now: job.error ? job.error : job.step || "",
    state: job.error ? "failed" : "starting",
    model: job.model || "",
    by: job.by || "",
    asks: [],
    questions: []
  };
}

export function groupChats(hive) {
  const sessions = (Array.isArray(hive?.sessions) ? hive.sessions : []).filter((seat) => seat.name);
  const alive = new Map(sessions.map((seat) => [seat.name, String(seat.title || "").trim() || seat.name]));
  const starting = (Array.isArray(hive?.spawning) ? hive.spawning : []).filter((job) => job.name && !alive.has(job.name) && job.step !== "up");
  const chats = [...starting.map(startingOf), ...sessions.map(chatOf)].map((chat) => ({
    ...chat,
    parent: chat.by && chat.by !== chat.name ? alive.get(chat.by) || "" : ""
  }));
  const sectionOf = (chat) => {
    if (chat.questions.length || chat.state === "waiting") return "waiting";
    if (chat.parent) return "inside";
    return ["working", "starting", "failed"].includes(chat.state) ? "working" : "quiet";
  };
  return [
    { key: "waiting", title: "Waiting on you" },
    { key: "working", title: "Working" },
    { key: "quiet", title: "Quiet" },
    { key: "inside", title: "Inside other chats" }
  ]
    .map((section) => ({ ...section, chats: chats.filter((chat) => sectionOf(chat) === section.key) }))
    .filter((section) => section.chats.length);
}

export function engines(providers) {
  return (Array.isArray(providers) ? providers : [])
    .filter((one) => one.installed && one.enabled && (one.accounts || []).some((account) => account.loggedIn))
    .map((one) => ({
      id: one.id,
      title: one.label || one.name || one.id,
      accounts: one.accounts.filter((account) => account.loggedIn).map((account) => account.name)
    }));
}

export function spawnBody({ prompt, agent, model, effort, account }) {
  return {
    name: "",
    prompt,
    where: "local",
    agent: agent || "claude",
    structured: true,
    model: model && model !== "default" ? model : "",
    account: account && account !== "default" ? account : "",
    ...(effort ? { effort } : {})
  };
}

export function missionWith(mission, selected) {
  const said = String(mission || "").trim();
  const picked = String(selected || "").trim();
  if (!picked) return said;
  const quoted = picked.split("\n").map((line) => `> ${line}`).join("\n");
  return said ? `${said}\n\n${quoted}` : quoted;
}

export function answersOf(questions, values) {
  const answers = {};
  for (const [i, question] of questions.entries()) {
    const typed = String(values[`other-${i}`] || "").trim();
    const picked = values[`pick-${i}`];
    if (question.multiSelect) {
      const chosen = [...(Array.isArray(picked) ? picked : []), ...(typed ? [typed] : [])];
      if (chosen.length) answers[question.question] = chosen;
    } else if (typed || picked) {
      answers[question.question] = typed || picked;
    }
  }
  return answers;
}
