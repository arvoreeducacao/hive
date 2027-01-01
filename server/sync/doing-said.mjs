import { limitWords, shapeOf } from "../phone/limits.mjs";

export const SAID_MAX = 140;

const CD_PREFIX = /^\s*cd\s+(?:'[^']*'|"[^"]*"|[^\s;&|]+)\s*&&\s*/;

const WRAPPERS = new Set(["sudo", "time", "env", "nohup", "exec", "command", "builtin"]);

const SUBCOMMANDS = new Set(["npm", "pnpm", "yarn", "bun", "npx", "bunx", "pnpx", "git", "gh", "cargo", "go", "docker", "kubectl", "make", "uv", "pip", "deno", "vp", "brew", "swift", "xcodebuild", "terraform", "aws"]);

export function programOf(command) {
  let text = String(command || "").trim();
  while (CD_PREFIX.test(text)) text = text.replace(CD_PREFIX, "");
  const tokens = text.split(/\s+/).filter(Boolean);
  let at = 0;
  while (at < tokens.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[at]) || WRAPPERS.has(tokens[at]))) at++;
  if (!tokens[at]) return "";
  const program = tokens[at].replace(/^["']|["']$/g, "").split("/").pop();
  const next = tokens[at + 1] || "";
  if (!SUBCOMMANDS.has(program) || !/^[a-z][\w:.-]*$/i.test(next)) return program;
  const third = tokens[at + 2] || "";
  return (next === "run" || next === "exec") && /^[a-z][\w:.-]*$/i.test(third) ? `${program} ${next} ${third}` : `${program} ${next}`;
}

export function liveThoughtLine(markdown) {
  const heading = /^\s*\*\*([^*\r\n]+)\*\*[ \t]*\r?(?:\n|$)/.exec(markdown)?.[1];
  const text = (heading ?? String(markdown || ""))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*(?:#{1,6}|[-*+]|\d+\.)[ \t]+/gm, "")
    .replace(/`+|\*\*|~~/g, "")
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?![\w*])/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
  if (heading !== undefined) return text;
  const end = /[.?!]["'”’)]?(?=\s)/.exec(text);
  return end ? text.slice(0, end.index + end[0].length) : text;
}

const shortened = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export function plainSaid(text, max = SAID_MAX) {
  const plain = String(text || "")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|~~)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/(^|[^\w*])[*_](?=\S)([^*_\n]*\S)[*_](?![\w*])/g, "$1$2")
    .replace(/`([^`\n]*)`/g, "$1")
    .replace(/\s*\|\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return shortened(plain, max);
}

const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export const DOING = {
  think: ["", "Thinking…"],
  run: ["Running {program}", "Running a command"],
  read: ["Reading {what}", "Reading files"],
  edit: ["Changing {what}", "Changing files"],
  find: ["", "Looking through the code"],
  web: ["", "Searching the web"],
  browse: ["", "Using the browser"],
  talk: ["", "Talking to another chat"],
  use: ["Using {what}", "Using a tool"]
};

export function doingSaid(one, say) {
  if (!one) return "";
  if (one.kind === "said") return upper(plainSaid(one.text));
  if (one.kind === "says") return plainSaid(liveThoughtLine(one.text));
  const [full, bare] = DOING[one.kind] || DOING.think;
  const what = one.kind === "run" ? programOf(one.text) : String(one.text || "");
  return full && what ? say(full, { program: what, what }) : say(bare);
}


export const WORDS = {
  "pt-BR": {
    "Thinking…": "Pensando…",
    "Running {program}": "Rodando {program}",
    "Running a command": "Rodando um comando",
    "Reading {what}": "Lendo {what}",
    "Reading files": "Lendo arquivos",
    "Changing {what}": "Mudando {what}",
    "Changing files": "Mudando arquivos",
    "Looking through the code": "Procurando no código",
    "Searching the web": "Pesquisando na web",
    "Using the browser": "Usando o navegador",
    "Talking to another chat": "Falando com outro chat",
    "Using {what}": "Usando {what}",
    "Using a tool": "Usando uma ferramenta"
  }
};

const LIMIT_WORDS = {
  "pt-BR": {
    "no account has room left": "todas as contas estão no limite",
    "the chat goes on by itself {when}": "o chat continua sozinho {when}",
    "it comes back {when}. Send a message then and the chat goes on": "volta {when}. Mande uma mensagem depois disso e o chat continua",
    "the limit was due back {when}. Send a message and the chat goes on": "o limite devia ter voltado {when}. Mande uma mensagem e o chat continua",
    "the chat waits for an account to have room again": "o chat espera uma conta ter espaço de novo",
    "at {hour}": "às {hour}",
    "tomorrow at {hour}": "amanhã às {hour}",
    "{day} at {hour}": "{day} às {hour}"
  }
};

export const sayIn = (language) => (text, vars = {}) => (WORDS[language]?.[text] || LIMIT_WORDS[language]?.[text] || text).replace(/\{(\w+)\}/g, (whole, key) => vars[key] ?? whole);

export function limitSaid(limit, language = "en", now = Date.now()) {
  const { title, text } = limitWords(shapeOf(limit, now), { say: sayIn(language), locale: language === "pt-BR" ? "pt-BR" : "en-US", now });
  return `${title}. ${text}`;
}
