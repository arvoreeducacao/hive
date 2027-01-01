const WORDS = {
  "en": {
    away: ["Looking for {name}", "It opens here as soon as the two computers meet. {name} has to be on, with the Hive open."],
    waiting: ["Allow this computer on {name}", "The Hive of {name} is asking who this is. Allow it there if the code is the same."],
    off: ["{name} is not taking other computers", "On {name}, turn on My other computers in Settings, This computer."],
    gone: ["{name} does not know this computer any more", "Make a new code on {name} and connect again."],
    code: "Code",
    home: "Use this computer"
  },
  "pt-BR": {
    away: ["Procurando o {name}", "Ele abre aqui assim que os dois computadores se encontrarem. O {name} precisa estar ligado, com o Hive aberto."],
    waiting: ["Permita este computador no {name}", "O Hive do {name} está perguntando quem é este. Permita lá se o código for o mesmo."],
    off: ["O {name} não está recebendo outros computadores", "No {name}, ligue Meus outros computadores em Configurações, Este computador."],
    gone: ["O {name} não conhece mais este computador", "Gere um código novo no {name} e conecte de novo."],
    code: "Código",
    home: "Usar este computador"
  }
};

const LOOK_AGAIN_MS = 1500;
const LIGHT = "color-scheme: light; --paper: #FBFAF7; --ink: #22201C; --soft: #66625A; --line: #E4DFD5; --dot: #D8431F";
const HOME_URL = "hive://here/";

const safe = (text) => String(text ?? "").replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

function doorPage({ name = "Mac", state = "away", check = "", language = "en", tone = "dark" } = {}) {
  const words = WORDS[language] || WORDS.en;
  const [title, says] = (words[state] || words.away).map((one) => safe(one.replaceAll("{name}", name)));
  const code = state === "waiting" && check ? `<p class="code"><span>${safe(words.code)}</span><b>${safe(check)}</b></p>` : "";
  return `<!doctype html>
<html lang="${safe(language)}" data-tone="${safe(tone)}">
<head>
<meta charset="utf-8" />
<meta http-equiv="refresh" content="${LOOK_AGAIN_MS / 1000}" />
<meta http-equiv="content-security-policy" content="default-src 'none'; style-src 'unsafe-inline'" />
<title>${safe(name)}</title>
<style>
  :root { color-scheme: dark; --paper: #111213; --ink: #F1EFE9; --soft: #A6A39B; --line: #2C2C2B; --dot: #F05A35 }
  :root[data-tone="light"] { ${LIGHT} }
  @media (prefers-color-scheme: light) { :root[data-tone="system"] { ${LIGHT} } }
  * { box-sizing: border-box; margin: 0 }
  html { height: 100%; background: var(--paper); color: var(--ink); -webkit-app-region: drag }
  body { height: 100%; display: grid; place-content: center; justify-items: center; padding: 32px; text-align: center; font: 400 15px/1.5 system-ui, sans-serif }
  svg { width: 76px; height: 76px; margin-bottom: 26px; overflow: visible }
  path { fill: none; stroke: var(--ink); stroke-width: 7; stroke-linecap: round; stroke-linejoin: round }
  circle { fill: var(--dot) }
  h1 { font: 600 22px/1.3 system-ui, sans-serif; text-wrap: balance }
  p { max-width: 46ch; margin-top: 8px; color: var(--soft); text-wrap: pretty }
  .code { display: flex; align-items: baseline; gap: 12px; margin-top: 24px; padding: 12px 20px; border: 1px solid var(--line); border-radius: 16px; color: var(--soft) }
  a { margin-top: 28px; padding: 9px 18px; border-radius: 18px; background: var(--line); color: var(--ink); font-weight: 500; text-decoration: none; -webkit-app-region: no-drag }
  a:focus-visible { outline: 2px solid var(--dot); outline-offset: 2px }
  .code b { font: 600 22px/1.3 ui-monospace, monospace; letter-spacing: .06em; color: var(--ink) }
</style>
</head>
<body>
<svg viewBox="8 6 88 88" aria-hidden="true"><path d="M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6"/><circle cx="81.6" cy="70.6" r="9.5"/></svg>
<main role="status"><h1>${title}</h1><p>${says}</p></main>
${code}
<a href="${HOME_URL}">${safe(words.home)}</a>
</body>
</html>`;
}

module.exports = { HOME_URL, LOOK_AGAIN_MS, WORDS, doorPage };
