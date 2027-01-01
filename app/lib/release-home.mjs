const LOOK_AGAIN = 60 * 60 * 1000;
const GONE = /HTTP 404|Not Found/i;
const SLUG = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

export const homeQuery = (slug) => ["api", `repos/${slug}`, "--jq", ".archived"];

export function isRetired(answer) {
  if (answer?.ok) return String(answer.out || "").trim() === "true";
  return GONE.test(String(answer?.error || ""));
}

export function createReleaseHome({ own = "", ask, now = () => Date.now() }) {
  let looked = { slug: "", at: 0, retired: false };
  return async function releaseHome(configured = "") {
    if (!SLUG.test(own) || configured === own) return configured || own;
    if (!SLUG.test(configured)) return own;
    if (looked.slug !== configured) looked = { slug: configured, at: 0, retired: false };
    if (!looked.at || now() - looked.at >= LOOK_AGAIN) {
      const answer = await ask(homeQuery(configured));
      const answered = answer?.ok || isRetired(answer);
      looked = { slug: configured, at: answered ? now() : 0, retired: answered ? isRetired(answer) : looked.retired };
    }
    return looked.retired ? own : configured;
  };
}

export async function commitInCheckout({ packaged, builtFrom, knows }) {
  if (!packaged || !builtFrom) return "HEAD";
  return (await knows(builtFrom)) ? builtFrom : "";
}
