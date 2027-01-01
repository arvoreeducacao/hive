export const OPTIONS_ON_CARD = 3;
export const LABEL_ON_CARD = 60;
export const SWIPE_ANSWERS = 100;
const LONG_ASK = 110;
const FLY_MS = 240;

const ADVICE = /\s*\((Recommended|Recomendad[oa])\)\s*/i;

export const withoutAdvice = (label) => String(label || "").replace(ADVICE, "");

export function splitAsk(text) {
  const whole = String(text || "").replace(/\s+/g, " ").trim();
  const said = whole.match(/[^.!?…]+[.!?…]+(?=\s|$)|[^.!?…]+$/g)?.map((one) => one.trim()).filter(Boolean) || [];
  const at = said.findLastIndex((one) => one.endsWith("?"));
  if (said.length < 2 || at < 0 || said.join(" ") !== whole) return { ask: whole, why: "" };
  return { ask: said[at], why: said.filter((_, i) => i !== at).join(" ") };
}

export function choicesOf(v) {
  const questions = v?.questions || [];
  const [first] = questions;
  const options = first?.options || [];
  const straight = questions.length === 1 && !first.multiSelect && options.length > 0;
  if (!straight || options.length > OPTIONS_ON_CARD || options.some((one) => String(one.label).length > LABEL_ON_CARD)) return { picks: [], more: options.length, advised: false };
  const picks = options.map((one) => ({ label: one.label, said: withoutAdvice(one.label), why: one.description || "" }));
  const advised = options.findIndex((one) => ADVICE.test(String(one.label)));
  if (advised > 0) picks.unshift(...picks.splice(advised, 1));
  return { picks, more: 0, advised: advised >= 0 };
}

export function faceOf(v) {
  const questions = v?.questions || [];
  const { ask, why } = splitAsk(questions[0]?.question || questions[0]?.header);
  const { picks, more, advised } = choicesOf(v);
  const hint = picks.length ? (advised || picks.length === 1 ? picks[0].why : "") : (questions[0]?.options || []).map((one) => withoutAdvice(one.label)).join(", ");
  return { ask, why: why || hint, picks, more, advised, many: questions.length };
}

export const swipeAnswer = (face) => (face.advised || face.picks.length === 1 ? face.picks[0] : null);

const button = (className, text, onTap) => Object.assign(document.createElement("button"), { type: "button", className, textContent: text, onclick: onTap });

export function createDeck({ box, t, tap, onAnswer, onTalk }) {
  const built = new Map();
  let holding = "";
  let topKey = "";
  let last = [];

  const leave = (el, dx, dy, turn) => {
    el.classList.remove("held", "home");
    el.classList.add("gone");
    el.style.transform = `translate(${dx}px, ${dy}px) rotate(${turn}deg)`;
    box.classList.add("pull");
  };

  const stay = (el) => {
    el.classList.remove("held", "gone");
    el.classList.add("home");
    el.style.transform = "";
    el.querySelector(".ok-tag").style.opacity = "0";
    box.classList.remove("pull");
  };

  function choose(card, pick, [dx, dy, turn] = [420, 20, 16]) {
    const el = built.get(card.key);
    if (!el || holding) return;
    holding = card.key;
    tap();
    leave(el, dx, dy, turn);
    setTimeout(async () => {
      const taken = await onAnswer(card, pick.label);
      holding = "";
      if (!taken) stay(el);
      else box.classList.remove("pull");
      paint(last);
    }, FLY_MS);
  }

  function swipe(el, card, face) {
    const tag = el.querySelector(".ok-tag");
    const right = swipeAnswer(face);
    let x0 = null;
    let dx = 0;
    el.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button") || el.classList.contains("under") || holding || !event.isPrimary) return;
      x0 = event.clientX;
      dx = 0;
    });
    el.addEventListener("pointermove", (event) => {
      if (x0 === null) return;
      dx = event.clientX - x0;
      if (dx > 0 && !right) dx /= 4;
      if (!el.classList.contains("held")) {
        if (Math.abs(dx) < 6) return;
        try { el.setPointerCapture(event.pointerId); } catch {}
        el.classList.remove("home", "dealt");
        el.classList.add("held");
      }
      el.style.transform = `translate(${dx}px, ${Math.abs(dx) * 0.06}px) rotate(${dx * 0.05}deg)`;
      tag.textContent = dx > 0 ? right?.said || "" : t("talk it over");
      tag.classList.toggle("l", dx < 0);
      tag.style.opacity = dx > 0 && !right ? "0" : String(Math.min(1, Math.abs(dx) / 90));
      box.classList.toggle("pull", Math.abs(dx) > 40);
    });
    const end = (event) => {
      if (x0 === null) return;
      x0 = null;
      if (!el.classList.contains("held")) return;
      if (event.type === "pointercancel" || Math.abs(dx) < SWIPE_ANSWERS || (dx > 0 && !right)) return stay(el);
      if (dx > 0) return choose(card, right, [520, 40, 26]);
      tap();
      leave(el, Math.sign(dx) * 520, 40, Math.sign(dx) * 26);
      setTimeout(() => { stay(el); el.classList.remove("home"); onTalk(card); }, FLY_MS);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  function build(card) {
    const face = faceOf(card.v);
    const el = document.createElement("article");
    el.className = "dcard dealt";
    el.dataset.key = card.key;
    el.dataset.seat = card.seat;
    const title = Object.assign(document.createElement("small"), { textContent: card.title });
    const ask = Object.assign(document.createElement("h2"), { textContent: face.ask, className: face.ask.length > LONG_ASK ? "long" : "" });
    const why = Object.assign(document.createElement("p"), { textContent: face.why });
    const acts = Object.assign(document.createElement("div"), { className: "acts" });
    face.picks.forEach((pick, at) => acts.append(button(`cbt ${at ? "" : "main"}`, pick.said, () => choose(card, pick))));
    if (!face.picks.length) acts.append(button("cbt main", raised(face.more > 1 && face.many < 2 ? t("see the {n} options", { n: face.more }) : t("answer")), () => { tap(); onTalk(card, el); }));
    else acts.append(button("cbt", raised(t("talk it over")), () => { tap(); onTalk(card, el); }));
    el.append(title, ask, why, acts, Object.assign(document.createElement("span"), { className: "ok-tag" }));
    el.addEventListener("animationend", () => el.classList.remove("dealt"));
    swipe(el, card, face);
    return el;
  }

  const raised = (text) => `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}`;

  function paint(cards) {
    last = cards;
    if (holding) return;
    const top = cards.find((one) => one.key === topKey);
    const wanted = (top ? [top, ...cards.filter((one) => one !== top)] : cards).slice(0, 2);
    topKey = wanted[0]?.key || "";
    for (const [key, el] of built) if (!wanted.some((one) => one.key === key)) { el.remove(); built.delete(key); }
    wanted.forEach((card, at) => {
      let el = built.get(card.key);
      if (!el) built.set(card.key, (el = build(card)));
      el.querySelector("small").textContent = card.title;
      el.classList.toggle("under", at > 0);
      el.toggleAttribute("inert", at > 0);
      if (at > 0) el.classList.remove("dealt");
      if (el.parentElement !== box) box.append(el);
    });
    box.hidden = !wanted.length;
  }

  return { paint, shown: () => [...built.keys()], settle: () => { topKey = ""; }, cardOf: (key) => built.get(key) || null, forget: () => { for (const el of built.values()) el.remove(); built.clear(); topKey = ""; } };
}
