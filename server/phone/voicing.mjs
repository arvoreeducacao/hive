const SAID = {
  opening: ["opening the microphone", ""],
  hearing: ["go ahead", "I am listening"],
  writing: ["turning it into text", "on your computer"]
};
const QUIET = 0.5;
const REACH = 0.7;

export const loudOf = (level) => Number((QUIET + Math.min(1, Math.max(0, level)) * REACH).toFixed(2));

export const minutesOf = (ms) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export function saysFor({ state, why = "", fresh = false }) {
  if (state === "failed") return [why, ""];
  if (fresh && state !== "writing") return ["what should this chat do?", state === "hearing" ? "I am listening" : "opening the microphone"];
  return SAID[state] || SAID.opening;
}

export function createVoicing({ box, t, raised, now = Date.now }) {
  const at = (name) => box.querySelector(`[data-part="${name}"]`);
  let timer = null;

  function close({ stay = false } = {}) {
    if (!box.classList.contains("on")) return;
    clearInterval(timer);
    box.classList.toggle("stay", stay);
    box.classList.remove("on");
    box.inert = true;
  }

  return {
    get on() { return box.classList.contains("on"); },
    close,
    level: (heard) => box.style.setProperty("--lv", String(loudOf(heard))),
    slide(dx) { box.style.setProperty("--slid", `${Math.round(Math.min(0, dx))}px`); },
    paint({ state, since = 0, why = "", fresh = false, held = false, on: screen }) {
      if (box.parentElement !== screen) { close(); screen.append(box); }
      if (!box.classList.contains("on")) {
        box.classList.remove("stay");
        if (screen.classList.contains("on")) box.getBoundingClientRect();
        box.classList.add("on");
        box.inert = false;
        at("ok").focus({ preventScroll: true });
      }
      box.dataset.state = state;
      box.classList.toggle("held", held);
      if (!held) box.style.removeProperty("--slid");
      const [says, rest] = saysFor({ state, why, fresh });
      const tail = document.createElement("span");
      tail.textContent = rest ? raised(t(rest)) : "";
      at("says").replaceChildren(raised(t(says)), tail);
      at("ok").hidden = state === "failed";
      at("ok").disabled = state !== "hearing";
      at("again").hidden = state !== "failed";
      at("type").hidden = !fresh;
      clearInterval(timer);
      const clock = at("clock");
      const tick = () => { clock.textContent = state === "hearing" ? minutesOf(now() - since) : ""; };
      tick();
      if (state === "hearing") timer = setInterval(tick, 250);
      else box.style.setProperty("--lv", String(QUIET));
    }
  };
}
