const MILLION = 1_000_000;

const rates = (input, output, cache_write, cache_read) => ({ input, output, cache_write, cache_read });

const CLAUDE_RATES = {
  "fable 5.2": rates(8, 40, 10, 0.2),
  "fable 5.1": rates(10, 50, 12.5, 0.25),
  "fable 5": rates(10, 50, 12.5, 1),
  "mythos 5.2": rates(8, 40, 10, 0.2),
  "mythos 5.1": rates(10, 50, 12.5, 0.25),
  "mythos 5": rates(10, 50, 12.5, 1),
  "opus 5.5": rates(4, 20, 5, 0.2),
  "opus 5": rates(5, 25, 6.25, 0.5),
  "opus 4.8": rates(5, 25, 6.25, 0.5),
  "opus 4.7": rates(5, 25, 6.25, 0.5),
  "opus 4.6": rates(5, 25, 6.25, 0.5),
  "opus 4.5": rates(5, 25, 6.25, 0.5),
  "opus 4.1": rates(15, 75, 18.75, 1.5),
  "opus 4": rates(15, 75, 18.75, 1.5),
  "opus 3": rates(15, 75, 18.75, 1.5),
  "sonnet 5.5": rates(2, 10, 2.5, 0.1),
  "sonnet 5": rates(2, 10, 2.5, 0.2),
  "sonnet 4.6": rates(3, 15, 3.75, 0.3),
  "sonnet 4.5": rates(3, 15, 3.75, 0.3),
  "sonnet 4": rates(3, 15, 3.75, 0.3),
  "sonnet 3.7": rates(3, 15, 3.75, 0.3),
  "sonnet 3.5": rates(3, 15, 3.75, 0.3),
  "haiku 5.5": rates(0.1, 0.5, 0.125, 0.01),
  "haiku 4.5": rates(1, 5, 1.25, 0.1),
  "haiku 3.5": rates(0.8, 4, 1, 0.08),
  "haiku 3": rates(0.25, 1.25, 0.3, 0.03)
};

const NEWEST_OF_FAMILY = { fable: "fable 5.2", mythos: "mythos 5.2", opus: "opus 5.5", sonnet: "sonnet 5.5", haiku: "haiku 5.5" };

const FALLBACK = "sonnet 5.5";

const OPENAI_RATES = [
  { shape: /^gpt-5[\w.-]*-nano/, rates: rates(0.05, 0.4, 0.05, 0.005) },
  { shape: /^(?:gpt-5[\w.-]*-mini|codex-mini)/, rates: rates(0.25, 2, 0.25, 0.025) },
  { shape: /^gpt-5\.2(?!\d)/, rates: rates(1.75, 14, 1.75, 0.175) },
  { shape: /^gpt-5(?:\.1)?(?![.\d])/, rates: rates(1.25, 10, 1.25, 0.125) },
  { shape: /^(?:gpt-4\.1|o3)(?![.\d-])/, rates: rates(2, 8, 2, 0.5) }
];

const NEW_STYLE = /(fable|mythos|opus|sonnet|haiku)-(\d{1,2})(?:[-.](\d{1,2}))?(?!\d)/;

const OLD_STYLE = /claude-(\d)(?:-(\d))?-(opus|sonnet|haiku)/;

function claudeKeyOf(model) {
  const fresh = NEW_STYLE.exec(model);
  if (fresh) return { family: fresh[1], key: `${fresh[1]} ${fresh[3] ? `${fresh[2]}.${fresh[3]}` : fresh[2]}` };
  const old = OLD_STYLE.exec(model);
  if (old) return { family: old[3], key: `${old[3]} ${old[2] ? `${old[1]}.${old[2]}` : old[1]}` };
  const family = /(fable|mythos|opus|sonnet|haiku)/.exec(model)?.[1];
  return family ? { family, key: "" } : null;
}

const nameOf = (key) => key.charAt(0).toUpperCase() + key.slice(1);

function bareModel(model) {
  return String(model || "").toLowerCase().replace(/\[[^\]]*\]$/, "").replace(/^(?:[a-z]{2}\.)?anthropic[./]/, "").replace(/^openai\//, "").trim();
}

export function priceOf(model) {
  const bare = bareModel(model);
  const claude = claudeKeyOf(bare);
  if (claude && CLAUDE_RATES[claude.key]) return { name: nameOf(claude.key), rates: CLAUDE_RATES[claude.key], exact: true, as: "" };
  if (claude) {
    const nearest = NEWEST_OF_FAMILY[claude.family];
    return { name: claude.key ? nameOf(claude.key) : bare, rates: CLAUDE_RATES[nearest], exact: false, as: nameOf(nearest) };
  }
  const openai = OPENAI_RATES.find((one) => one.shape.test(bare));
  if (openai) return { name: bare, rates: openai.rates, exact: true, as: "" };
  return { name: bare || "unknown", rates: CLAUDE_RATES[FALLBACK], exact: false, as: nameOf(FALLBACK) };
}

export function costOf(tokens, price) {
  const r = price.rates;
  return (tokens.input * r.input + tokens.output * r.output + tokens.cache_write * r.cache_write + tokens.cache_read * r.cache_read) / MILLION;
}

export function cacheSavingsOf(tokens, price) {
  return (tokens.cache_read * (price.rates.input - price.rates.cache_read)) / MILLION;
}
