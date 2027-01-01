export const PUSH_TRIES = 3;

const short = (text) => String(text || "").trim().slice(0, 160);

export function oneAtATime() {
  let queue = Promise.resolve();
  return (job) => {
    const mine = queue.then(job, job);
    queue = mine.then(() => {}, () => {});
    return mine;
  };
}

export async function catchUp({ git, branch = "main" }) {
  await git(["fetch", "origin", "--quiet"]);
  const ff = await git(["merge", "--ff-only", `origin/${branch}`]);
  if (ff.ok) return { ok: true, how: "fast-forward" };
  const rebased = await git(["rebase", `origin/${branch}`]);
  if (rebased.ok) return { ok: true, how: "rebase" };
  await git(["rebase", "--abort"]);
  return { ok: false, error: short(rebased.error) || "this clone and the shelf have gone different ways" };
}

export async function sendToShelf({ git, message, branch = "main", tries = PUSH_TRIES, paths = ["t"], whyNot = async () => "" }) {
  const added = await git(["add", "-A", ...paths]);
  if (!added.ok) return { error: `git add refused: ${short(added.error)}` };
  const staged = await git(["diff", "--cached", "--quiet"]);
  if (staged.ok) return { committed: false, pushed: false };
  const made = await git(["commit", "-m", message]);
  if (!made.ok) return { error: `git commit refused: ${short(made.error)}` };

  for (let round = 1; round <= tries; round += 1) {
    const reason = await whyNot();
    if (reason) return { committed: true, pushed: false, rounds: round - 1, error: reason };
    const sent = await git(["push", "origin", "HEAD"]);
    if (sent.ok) return { committed: true, pushed: true, rounds: round };
    if (round === tries) return { committed: true, pushed: false, rounds: round, error: short(sent.error) || "the shelf refused the push" };
    const again = await catchUp({ git, branch });
    if (!again.ok) return { committed: true, pushed: false, rounds: round, error: again.error };
  }
  return { committed: true, pushed: false, rounds: tries, error: "the shelf moved faster than this clone could push" };
}
