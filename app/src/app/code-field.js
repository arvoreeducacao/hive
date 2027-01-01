import { esc, phrase } from "./core.js";

const LEAST = 4;
const MOST = 8;
const APART = /[^\p{L}\p{N}]/gu;
const DIGITS = /(?<![\p{L}\p{N}])\d+(?![\p{L}\p{N}])/gu;
const SPACED_DIGITS = /(?<![\p{L}\p{N}])\d+(?:[ -]\d+)+(?![\p{L}\p{N}])/gu;
const MIXED = /(?<![\p{L}\p{N}])(?=\p{N}*\p{L})(?=\p{L}*\p{N})[\p{L}\p{N}]+(?![\p{L}\p{N}])/gu;

export const codeTyped = (text, size = 0) => String(text || "").replace(APART, "").slice(0, size || MOST);

export function codePasted(text, size = 0) {
  const said = String(text || "");
  const fits = (code) => (size ? code.length === size : code.length >= LEAST && code.length <= MOST);
  const alone = said.replace(APART, "");
  if (fits(alone)) return { code: alone, sure: /\d/.test(alone) };
  const taken = (shape) => [...new Set((said.match(shape) || []).map((one) => one.replace(APART, "")).filter(fits))];
  const digits = taken(DIGITS);
  const numbers = digits.length ? digits : taken(SPACED_DIGITS);
  const found = [...numbers, ...taken(MIXED)];
  if (found.length) return { code: found[0], sure: found.length === 1 };
  return alone.length < (size || LEAST) ? { code: alone, sure: false } : null;
}

const middle = (size) => (size > 5 && size % 2 === 0 ? size / 2 - 1 : -1);

export function codeFieldHtml({ size = 0, at = null, label }) {
  const spot = at === null ? ' name="value"' : ` data-at="${Number(at)}"`;
  const said = size ? phrase("Code with {n} characters", { n: size }) : label;
  const cells = Array.from({ length: size }, (_, n) => `<i${n === middle(size) ? ' class="sa-mid"' : ""}></i>`).join("");
  return `<span class="sa-code${size ? "" : " sa-loose"}"><input class="sa-input sa-code-in" type="text"${spot} data-code="${size}" inputmode="numeric" autocomplete="one-time-code" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="${size || MOST}" aria-label="${esc(said)}">${size ? `<span class="sa-cells" aria-hidden="true">${cells}</span>` : ""}</span>`;
}

export function drawCode(input) {
  const cells = input.nextElementSibling?.children || [];
  const next = Math.min(input.value.length, cells.length - 1);
  for (const [at, cell] of [...cells].entries()) {
    const letter = input.value[at] || "";
    if (cell.textContent !== letter) cell.textContent = letter;
    cell.classList.toggle("sa-has", !!letter);
    cell.classList.toggle("sa-next", at === next);
  }
}

const toTheEnd = (input) => {
  const end = input.value.length;
  const { selectionStart: from, selectionEnd: to } = input;
  if ((from === end && to === end) || (from === 0 && to === end)) return;
  input.setSelectionRange(end, end);
};

const sizeOf = (input) => Number(input.dataset.code) || 0;

export function listenToCodes(host, { full }) {
  const codeOf = (event) => event.target.closest?.(".sa-code-in");
  const reached = new WeakMap();
  const doubted = new WeakSet();
  host.addEventListener("paste", (event) => {
    const input = codeOf(event);
    if (!input) return;
    event.preventDefault();
    const found = codePasted(event.clipboardData?.getData("text"), sizeOf(input));
    if (!found?.code) return;
    if (!found.sure) doubted.add(input);
    reached.delete(input);
    input.value = found.code;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  host.addEventListener("input", (event) => {
    const input = codeOf(event);
    if (!input) return;
    const size = sizeOf(input);
    const code = codeTyped(input.value, size);
    if (input.value !== code) input.value = code;
    drawCode(input);
    const before = reached.get(input) || 0;
    reached.set(input, code.length);
    if (!doubted.delete(input) && size && code.length === size && before < size) full(input);
  });
  for (const moved of ["focusin", "select", "pointerup", "keyup"]) host.addEventListener(moved, (event) => {
    const input = codeOf(event);
    if (input && sizeOf(input)) toTheEnd(input);
  });
}
