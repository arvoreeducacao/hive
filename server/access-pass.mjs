const parentOf = (host) => host.split(".").slice(1).join(".");

function siblingPatternOf(host) {
  const label = host.split(".")[0] || "";
  const dash = label.indexOf("-");
  if (dash < 1) return null;
  return { prefix: label.slice(0, dash + 1), parent: parentOf(host) };
}

function isSibling(pattern, host) {
  const label = host.split(".")[0] || "";
  return label.startsWith(pattern.prefix) && label.length > pattern.prefix.length && parentOf(host) === pattern.parent;
}

function hostOf(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === "https:" || parsed.protocol === "wss:" ? parsed.hostname : "";
  } catch {
    return "";
  }
}

export function createAccessPass({ env = process.env, ownUrl = () => "" } = {}) {
  const id = String(env.HIVE_ACCESS_CLIENT_ID || "").trim();
  const secret = String(env.HIVE_ACCESS_CLIENT_SECRET || "").trim();

  function headersFor(url) {
    if (!id || !secret) return {};
    const pattern = siblingPatternOf(hostOf(ownUrl()));
    const target = hostOf(url);
    if (!pattern?.parent || !target || !isSibling(pattern, target)) return {};
    return { "CF-Access-Client-Id": id, "CF-Access-Client-Secret": secret };
  }

  function fetchThrough(fetchImpl) {
    return (url, init = {}) => {
      const pass = headersFor(url);
      if (!Object.keys(pass).length) return fetchImpl(url, init);
      return fetchImpl(url, { ...init, headers: { ...pass, ...(init.headers || {}) } });
    };
  }

  return { headersFor, fetchThrough };
}
