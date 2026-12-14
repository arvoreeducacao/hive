const MID_TURN = /mid-turn/;

export const DEFAULT_LOGIN = "default";

export function loginOfWish(account) {
  const name = String(account || "").trim();
  return name === DEFAULT_LOGIN ? "" : name;
}

export function createAccountWishes({ command, now = Date.now }) {
  const wishes = new Map();
  const trying = new Set();

  async function moveOne(name, account, held = null) {
    const said = await Promise.resolve()
      .then(() => command(name, { type: "control", op: "setAccount", account }))
      .catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) }));
    if (said?.ok) {
      if (wishes.get(name)?.account === account) wishes.delete(name);
      const landed = typeof said.data?.account === "string" ? said.data.account : account;
      return { name, ok: true, account: landed || DEFAULT_LOGIN };
    }
    const error = String(said?.error || "the chat did not answer");
    if (MID_TURN.test(error)) {
      if (!held && !wishes.has(name)) wishes.set(name, { account, at: now() });
      return { name, ok: true, pending: account || DEFAULT_LOGIN };
    }
    return { name, ok: false, error };
  }

  async function move(names, asked) {
    const account = loginOfWish(asked);
    const results = [];
    for (const name of [...new Set(names)]) {
      if (trying.has(name)) {
        wishes.set(name, { account, at: now() });
        results.push({ name, ok: true, pending: account || DEFAULT_LOGIN });
        continue;
      }
      wishes.delete(name);
      trying.add(name);
      try {
        results.push(await moveOne(name, account));
      } finally {
        trying.delete(name);
      }
    }
    return results;
  }

  function cancel(name) {
    return wishes.delete(name);
  }

  function pendingOf(name) {
    const wish = wishes.get(name);
    return wish ? wish.account || DEFAULT_LOGIN : null;
  }

  function settle(sessions) {
    const local = new Map(sessions.filter((one) => one.where === "local").map((one) => [one.name, one]));
    for (const [name, wish] of wishes) {
      const seat = local.get(name);
      if (!seat) {
        wishes.delete(name);
        continue;
      }
      if (seat.state === "working" || trying.has(name)) continue;
      trying.add(name);
      moveOne(name, wish.account, wish)
        .then((result) => { if (!result.ok && wishes.get(name) === wish) wishes.delete(name); })
        .finally(() => trying.delete(name));
    }
  }

  function stamp(sessions) {
    for (const one of sessions) {
      if (one.where !== "local") continue;
      const pending = pendingOf(one.name);
      if (pending !== null) one.accountPending = pending;
      else delete one.accountPending;
    }
    return sessions;
  }

  return { move, cancel, pendingOf, settle, stamp };
}
