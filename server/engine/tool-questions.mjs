import { answerInput, dismissNote } from "./protocol.mjs";

export const QUESTION_TOOL_NAME = "ask_user_question";
export const QUESTION_LIMITS = { questions: 4, options: 4, header: 12 };
export const QUESTION_WAIT = { defaultSeconds: 600, maxSeconds: 1800 };
export const NO_ANSWER_IN_TIME = "nobody answered the card in time, so it was closed";

export function questionWaitMs(seconds) {
  const asked = Number(seconds);
  const chosen = Number.isFinite(asked) && asked > 0 ? asked : QUESTION_WAIT.defaultSeconds;
  return Math.min(QUESTION_WAIT.maxSeconds, Math.max(30, chosen)) * 1000;
}

export function cleanQuestions(raw) {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length) return { error: "ask needs at least one question" };
  if (list.length > QUESTION_LIMITS.questions) return { error: `ask takes at most ${QUESTION_LIMITS.questions} questions` };
  const questions = [];
  const seen = new Set();
  for (const q of list) {
    const question = typeof q?.question === "string" ? q.question.trim() : "";
    if (!question) return { error: "every question needs its text" };
    if (seen.has(question)) return { error: `the question "${question}" is repeated` };
    seen.add(question);
    const options = (Array.isArray(q?.options) ? q.options : [])
      .map((o) => ({ label: typeof o?.label === "string" ? o.label.trim() : "", description: typeof o?.description === "string" ? o.description.trim() : "" }))
      .filter((o) => o.label);
    if (options.length < 2 || options.length > QUESTION_LIMITS.options) return { error: `"${question}" needs from 2 to ${QUESTION_LIMITS.options} options` };
    const header = (typeof q?.header === "string" ? q.header.trim() : "").slice(0, QUESTION_LIMITS.header);
    questions.push({ question, header, options, multiSelect: q?.multiSelect === true });
  }
  return { questions };
}

export function answeredText(questions, answers) {
  return questions.map((q) => `"${q.question}" = "${answers[q.question]}"`).join("\n");
}

export function makeToolQuestions({ emit, nextId = () => `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` }) {
  const pending = new Map();

  function ask(cmd, reply) {
    const cleaned = cleanQuestions(cmd.questions);
    if (cleaned.error) return reply({ ok: false, error: cleaned.error });
    const id = nextId();
    const { questions } = cleaned;
    const timer = setTimeout(() => {
      const settle = pending.get(id);
      if (!settle) return;
      pending.delete(id);
      settle({ dismissed: NO_ANSWER_IN_TIME, expired: true });
    }, Number(cmd.wait_ms) > 0 ? Number(cmd.wait_ms) : questionWaitMs());
    timer.unref?.();
    pending.set(id, (settled) => {
      clearTimeout(timer);
      if (settled.expired) {
        emit({ type: "driver", subtype: "question_dismissed", id });
        return reply({ ok: true, expired: true, text: NO_ANSWER_IN_TIME });
      }
      if (settled.dismissed) {
        emit({ type: "driver", subtype: "question_dismissed", id });
        return reply({ ok: true, dismissed: true, text: dismissNote(settled.dismissed) });
      }
      const filled = answerInput({ questions }, settled.answers);
      if (filled.error) {
        emit({ type: "driver", subtype: "question_failed", id, error: filled.error });
        return reply({ ok: false, error: filled.error });
      }
      emit({ type: "driver", subtype: "question_answered", id, answers: settled.answers });
      return reply({ ok: true, answers: filled.input.answers, text: answeredText(questions, filled.input.answers) });
    });
    emit({ type: "driver", subtype: "question", id, questions });
  }

  function answer(cmd, reply) {
    const settle = pending.get(cmd.id);
    if (!settle) return reply({ ok: false, error: `no pending question ${cmd.id}` });
    pending.delete(cmd.id);
    settle({ answers: cmd.answers });
    return reply({ ok: true });
  }

  function dismiss(text) {
    const dropped = [...pending.keys()];
    for (const id of dropped) {
      const settle = pending.get(id);
      pending.delete(id);
      settle({ dismissed: text });
    }
    return dropped;
  }

  return { ask, answer, dismiss, ids: () => [...pending.keys()], get size() { return pending.size; } };
}

export function makeNativeQuestions({ emit, deliver, nextId = () => `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` }) {
  const pending = new Map();

  function open(raw) {
    const cleaned = cleanQuestions(raw);
    if (cleaned.error) return null;
    const id = nextId();
    pending.set(id, cleaned.questions);
    emit({ type: "driver", subtype: "question", id, questions: cleaned.questions });
    return id;
  }

  function answer(cmd, reply) {
    const questions = pending.get(cmd.id);
    if (!questions) return reply({ ok: false, error: `no pending question ${cmd.id}` });
    const filled = answerInput({ questions }, cmd.answers);
    if (filled.error) return reply({ ok: false, error: filled.error });
    pending.delete(cmd.id);
    emit({ type: "driver", subtype: "question_answered", id: cmd.id, answers: filled.input.answers });
    deliver(`The person answered your question:\n${answeredText(questions, filled.input.answers)}`);
    return reply({ ok: true });
  }

  function dismiss() {
    const dropped = [...pending.keys()];
    pending.clear();
    for (const id of dropped) emit({ type: "driver", subtype: "question_dismissed", id });
    return dropped;
  }

  return { open, answer, dismiss, has: (id) => pending.has(id), ids: () => [...pending.keys()], get size() { return pending.size; } };
}
