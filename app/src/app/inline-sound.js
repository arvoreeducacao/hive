import { phrase } from "./core.js";
import { durationSays } from "./media-face.js";

const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const PLAY = icon("M8.5 5.6v12.8a.8.8 0 0 0 1.2.7l10.2-6.4a.8.8 0 0 0 0-1.4L9.7 4.9a.8.8 0 0 0-1.2.7Z");
const PAUSE = icon("M8.2 5h1.6a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8.2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm6 0h1.6a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-1.6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z");

const make = (tag, className, given = {}) => Object.assign(document.createElement(tag), { className }, given);

const known = (seconds) => (Number.isFinite(seconds) ? seconds : 0);

function soundOf(says) {
  const pill = make("span", "ms-tune");
  const audio = make("audio", "", { preload: "metadata" });
  const beat = make("button", "ms-beat", { type: "button" });
  const lane = make("input", "ms-lane", { type: "range", min: "0", max: "1000", step: "1", value: "0" });
  const clock = make("span", "ms-clock");
  lane.setAttribute("aria-label", phrase("Position in {what}", { what: says }));

  const paint = () => {
    const [at, all] = [known(audio.currentTime), known(audio.duration)];
    const share = all ? at / all : 0;
    lane.value = String(Math.round(share * 1000));
    lane.style.setProperty("--p", `${share * 100}%`);
    lane.setAttribute("aria-valuetext", durationSays(at));
    clock.textContent = all ? durationSays(at || all) : "";
  };
  const turn = () => {
    beat.innerHTML = audio.paused ? PLAY : PAUSE;
    beat.setAttribute("aria-label", phrase(audio.paused ? "Play {what}" : "Pause {what}", { what: says }));
  };

  beat.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (audio.paused) audio.play()?.catch?.(() => {});
    else audio.pause();
  });
  lane.addEventListener("input", () => {
    if (known(audio.duration)) audio.currentTime = (Number(lane.value) / 1000) * audio.duration;
    paint();
  });
  for (const moved of ["loadedmetadata", "durationchange", "timeupdate", "seeked"]) audio.addEventListener(moved, paint);
  for (const turned of ["play", "pause", "ended"]) audio.addEventListener(turned, turn);
  turn();
  paint();

  const words = make("span", "ms-tune-mid");
  words.append(make("span", "ms-name", { textContent: says }), lane);
  pill.append(audio, beat, words, clock);
  return { pill, audio };
}

export { soundOf };
