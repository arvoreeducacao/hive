import { WHY_OVER, closedLine, handleOf, openedLine, peopleOf, personNamed } from "./bonds.mjs";

export const PEOPLE_FRESH = 20000;
const LAND_TRIES = 3;
const LAND_PAUSE = 2500;

export function createBondDesk({ bonds, peers, devs, sessions, deliver, post, takesRequests, pause = (ms) => new Promise((go) => setTimeout(go, ms)), now = () => Date.now(), log = () => {} }) {
  let seen = { at: 0, peers: null };
  let line = Promise.resolve();

  async function people(force = false) {
    if (force || !seen.peers || now() - seen.at > PEOPLE_FRESH) {
      const found = await peers().catch(() => null);
      if (found) seen = { at: now(), peers: found };
    }
    return seen.peers ? peopleOf(seen.peers, await devs().catch(() => [])) : null;
  }

  async function seatOf(name) {
    return (await sessions()).find((one) => one.name === name && !one.anon && one.kind !== "shell") || null;
  }

  const send = async (key, note) => {
    if (!note) return { ok: true };
    return post(key, note).catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) }));
  };

  async function land(seat, text, from) {
    let landed = { ok: false, error: "nothing was tried" };
    for (let i = 0; i < LAND_TRIES; i += 1) {
      if (i) await pause(LAND_PAUSE);
      landed = await deliver(seat, text, from).catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) }));
      if (landed.ok) return landed;
    }
    return landed;
  }

  const noticeFrom = (bond) => (bond.theirs ? handleOf(bond) : `${bond.dev}/connection`);

  const tell = async (bond, text) => {
    if (!bond.mine || !(await seatOf(bond.mine))) return;
    const landed = await land(bond.mine, text, noticeFrom(bond));
    if (!landed.ok) log(`telling ${bond.mine} about a connection failed: ${landed.error}`);
  };

  async function takeOne(key, raw) {
    const known = (await people()) || [];
    const who = known.find((one) => one.key === key) || ((await people(true)) || []).find((one) => one.key === key);
    if (!who) return "stranger";
    if (raw?.op === "ask" && !(await takesRequests())) {
      await send(key, { ...raw, op: "no", seat: undefined, title: undefined, text: undefined, why: WHY_OVER.notTaking, at: now() });
      return "shut";
    }
    const done = bonds.take(key, who.dev, raw);
    await send(key, done.note);
    if (done.kind === "opened") await tell(done.bond, openedLine(done.bond));
    if (done.kind === "refused") await tell(done.bond, closedLine(done.bond, "refused", done.why));
    if (done.kind === "ended" || done.kind === "flooded") await tell(done.bond, closedLine(done.bond, "closed", done.kind === "flooded" ? "it sent too many messages in an hour" : done.why));
    if (done.kind === "said") {
      const landed = await land(done.bond.mine, done.text, handleOf(done.bond));
      if (!landed.ok && !(await seatOf(done.bond.mine))) {
        const over = bonds.end(done.bond.id, WHY_OVER.gone);
        if (over.note) await send(key, over.note);
      }
      if (!landed.ok) log(`a message from ${handleOf(done.bond)} did not land: ${landed.error}`);
    }
    return done.kind;
  }

  return {
    people,
    rows: () => bonds.rows(),

    take(key, raw) {
      line = line.then(() => takeOne(key, raw)).catch((wrong) => { log(`a connection note was lost: ${String(wrong?.message || wrong)}`); return "lost"; });
      return line;
    },

    async ask({ seat, person, why, by = "chat" }) {
      const mine = await seatOf(seat);
      if (!mine) return { error: "only an open chat with a name can connect to someone else's" };
      const known = await people();
      if (!known) return { error: "the server of this Hive did not answer, so nobody can be reached now" };
      const found = personNamed(known, person);
      if (found.error) return found;
      const made = bonds.ask({ seat, title: mine.title || mine.name, person: found.person, why, by });
      if (made.error || made.already) return made.error ? made : { ...made, person: found.person };
      const sent = await send(found.person.key, made.note);
      if (!sent.ok) {
        bonds.unask(made.bond.id);
        return { error: `the request did not reach ${found.person.dev}: ${sent.error}` };
      }
      return { bond: made.bond, person: found.person };
    },

    async say({ seat, to, text }) {
      const found = bonds.find(seat, to);
      if (found.error) return found;
      const made = bonds.say(found.bond.id, text);
      if (made.error) return made;
      const sent = await send(found.bond.key, made.note);
      if (!sent.ok) return { error: `the message did not reach ${found.bond.dev}: ${sent.error}` };
      bonds.sent(found.bond.id);
      return { bond: found.bond, handle: handleOf(found.bond) };
    },

    async answer({ id, ok, seat = "" }) {
      const bond = bonds.byId(id);
      if (!bond || bond.state !== "wanted") return { error: "that request is not waiting anymore" };
      if (!ok) {
        const over = bonds.end(id, WHY_OVER.notNow);
        await send(bond.key, over.note);
        return { refused: true };
      }
      const mine = await seatOf(seat);
      if (!mine) return { error: "that chat is not open here anymore" };
      const done = bonds.accept(id, seat, mine.title || mine.name);
      if (done.error) return done;
      const sent = await send(bond.key, done.note);
      if (!sent.ok) {
        bonds.unaccept(id);
        return { error: `${bond.dev} could not be told: ${sent.error}` };
      }
      const landed = await land(seat, bond.why, handleOf(bond));
      if (!landed.ok) {
        const over = bonds.end(id, WHY_OVER.notTaken);
        await send(bond.key, over.note);
        return { error: `the chat did not take the first message: ${landed.error}` };
      }
      return { bond };
    },

    async end({ id = "", seat = "", to = "", by = "chat" }) {
      let bond = id ? bonds.byId(id) : null;
      if (!bond && seat) {
        const found = bonds.find(seat, to);
        bond = found.bond || bonds.ofSeat(seat).find((one) => one.state === "asked" && one.dev === String(to).split("/")[0]) || null;
        if (!bond) return { error: found.error };
      }
      if (!bond) return { error: "that connection is already closed" };
      const was = bond.state;
      const over = bonds.end(bond.id, was === "open" ? WHY_OVER.closed : WHY_OVER.tookBack);
      if (over.error) return over;
      await send(bond.key, over.note);
      if (by === "person" && was === "open") await tell(bond, closedLine(bond, "closed", "your person closed it"));
      return { ended: true, bond };
    },

    async personGone(key) {
      seen = { at: 0, peers: null };
      for (const bond of bonds.forgetPerson(key)) if (bond.state === "open") await tell(bond, closedLine(bond, "closed", "your person removed them from this Hive"));
    },

    async sweep() {
      if (!bonds.all.length) return [];
      const alive = new Set((await sessions()).filter((one) => !one.anon).map((one) => one.name));
      const known = await people();
      const out = bonds.sweep(alive, known ? new Set(known.map((one) => one.key)) : null);
      for (const { bond, why, note } of out) {
        await send(bond.key, note);
        if (why === "unanswered" && bond.state === "asked") await tell(bond, closedLine(bond, "refused", WHY_OVER.unanswered));
      }
      return out;
    }
  };
}
