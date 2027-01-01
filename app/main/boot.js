const ORDER = ["node", "server", "pod"];

const WORDS = {
  "en": {
    title: "Opening the Hive",
    node: "Looking for the programs it needs",
    server: "Starting on this computer",
    pod: "Almost there",
    broken: "The Hive did not open",
    "why-node": "A program it needs is missing on this computer.",
    "why-server": "It stopped halfway, before opening.",
    "why-pod": "It started, but the screen did not come.",
    "why-slow": "It took too long to answer.",
    again: "Try again",
    details: "See the error",
    copy: "Copy",
    copied: "Copied"
  },
  "pt-BR": {
    title: "Abrindo o Hive",
    node: "Procurando os programas de que ele precisa",
    server: "Ligando neste computador",
    pod: "Quase lá",
    broken: "O Hive não abriu",
    "why-node": "Falta neste computador um programa de que ele precisa.",
    "why-server": "Ele parou no meio, antes de abrir.",
    "why-pod": "Ele ligou, mas a tela não veio.",
    "why-slow": "Ele demorou demais para responder.",
    again: "Tentar de novo",
    details: "Ver o erro",
    copy: "Copiar",
    copied: "Copiado"
  }
};

const languageOf = (saved, locale) => (WORDS[saved] ? saved : /^pt\b/i.test(String(locale || "")) ? "pt-BR" : "en");

function initial() {
  return { step: ORDER[0], error: "", details: "" };
}

function reduce(state, event) {
  if (state.error) return state;
  if (event.type === "step") return ORDER.includes(event.step) ? { ...state, step: event.step } : state;
  if (event.type === "ready") return { ...state, step: "ready" };
  if (event.type === "failed") return { ...state, error: ORDER.includes(state.step) ? state.step : "pod", details: event.details || "" };
  if (event.type === "timeout") return { ...state, error: "slow", details: event.details || "" };
  return state;
}

function shouldSwitchToBase(state) {
  return state.step === "ready" && !state.error;
}

function screen(state, language = "en") {
  const words = WORDS[language] || WORDS.en;
  const { again, copy, copied } = words;
  if (state.error) return { language, title: words.broken, says: words[`why-${state.error}`], failed: true, details: state.details, see: words.details, again, copy, copied };
  return { language, title: words.title, says: words[state.step] || words.pod, failed: false, details: "", see: words.details, again, copy, copied };
}

module.exports = { ORDER, WORDS, initial, languageOf, reduce, screen, shouldSwitchToBase };
