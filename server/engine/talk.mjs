import { CONVERSATION_TALK, SAYING_STYLE, TALK_ENV } from "./protocol.mjs";

export const TALK_NOTE = `[hive] How to write to the person in this chat from here on. ${SAYING_STYLE}`;

export const TALK_VERSION = 4;

export const QUIET_NOTE = "[hive] The person did not write this turn. What you write in it stays in your notes, so if nothing here changes anything for them, do what it asks and end the turn. If something does, tell them with say: edit your last message when they have not written since, and send a new one when they have.";

export const CALL_NOTE = "[hive] They said this on the phone call with you, and the call is still open. What you send with say is read aloud to them, so answer first and work after: one or two short sentences, with no lists, links or paths. When the talk is over, or they ask you to hang up, send your last words and call phone_call with hang_up.";

const NOT_THE_PERSON = /^\s*(?:\[hive\]|\(the hive, for |<task-notification>|\[SYSTEM NOTIFICATION)/;

export const fromTheHive = (text) => NOT_THE_PERSON.test(String(text || ""));

export function talkOnTheWay({ env = process.env, told = false, keep = () => {} } = {}) {
  const born = env[TALK_ENV] === CONVERSATION_TALK;
  let said = told === TALK_VERSION;
  const toldBefore = !!told && !said;
  let wanted = born;
  let says = born || said;

  function tellAgain() {
    said = true;
    says = true;
    keep(TALK_VERSION);
    return TALK_NOTE;
  }

  return {
    born,
    get says() { return says; },
    heard(talk) {
      if (talk === CONVERSATION_TALK) wanted = true;
      else if (!born && !said && says) says = false;
    },
    forgotten() {
      wanted = born;
      if (born || !said) return;
      said = false;
      keep(false);
    },
    note(prompt = "") {
      const byTheHive = fromTheHive(prompt);
      if (!born && !said && (wanted || (byTheHive && (says || toldBefore)))) return tellAgain();
      return says && byTheHive ? QUIET_NOTE : "";
    },
    owes() { return !born && says && !said ? tellAgain() : ""; },
  };
}

export function onThePhone() {
  let spoke = false;
  return {
    heard(call) { if (call) spoke = true; },
    note() {
      const now = spoke;
      spoke = false;
      return now ? CALL_NOTE : "";
    },
  };
}
