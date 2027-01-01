const EXCLUSIVELY = 1;
const ALREADY_HELD = -9878;
const TO_THE_SYSTEM = 0x08000100;
const AS_INT = 9;

const CARBON_MODS = { meta: 1 << 8, shift: 1 << 9, alt: 1 << 11, ctrl: 1 << 12 };
const EVERY_MOD = Object.values(CARBON_MODS).reduce((all, one) => all | one, 0);

const LETTERS = { A: 0, S: 1, D: 2, F: 3, H: 4, G: 5, Z: 6, X: 7, C: 8, V: 9, B: 11, Q: 12, W: 13, E: 14, R: 15, Y: 16, T: 17, O: 31, U: 32, I: 34, P: 35, L: 37, J: 38, K: 40, N: 45, M: 46 };
const DIGITS = [29, 18, 19, 20, 21, 23, 22, 26, 28, 25];
const FUNCTIONS = [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90];
const OTHERS = {
  Equal: 24, Minus: 27, BracketRight: 30, BracketLeft: 33, Enter: 36, Quote: 39, Semicolon: 41, Backslash: 42, Comma: 43,
  Slash: 44, Period: 47, Tab: 48, Space: 49, Backquote: 50, Backspace: 51, Escape: 53, ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126
};

const MAC_KEY_CODES = {
  ...Object.fromEntries(Object.entries(LETTERS).map(([letter, code]) => [`Key${letter}`, code])),
  ...Object.fromEntries(DIGITS.map((code, digit) => [`Digit${digit}`, code])),
  ...Object.fromEntries(FUNCTIONS.map((code, at) => [`F${at + 1}`, code])),
  ...OTHERS
};

let bound = null;

function carbon() {
  if (bound) return bound;
  const koffi = require("koffi");
  const keys = koffi.load("/System/Library/Frameworks/Carbon.framework/Carbon");
  const core = koffi.load("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation");
  const mark = koffi.struct({ signature: "uint32", id: "uint32" });
  bound = {
    target: keys.func("GetApplicationEventTarget", "void *", []),
    hold: keys.func("RegisterEventHotKey", "int32", ["uint32", "uint32", mark, "void *", "uint32", koffi.out(koffi.pointer("void *"))]),
    letGo: keys.func("UnregisterEventHotKey", "int32", ["void *"]),
    systemKeys: keys.func("CopySymbolicHotKeys", "int32", [koffi.out(koffi.pointer("void *"))]),
    count: core.func("CFArrayGetCount", "long", ["void *"]),
    at: core.func("CFArrayGetValueAtIndex", "void *", ["void *", "long"]),
    word: core.func("CFStringCreateWithCString", "void *", ["void *", "str", "uint32"]),
    value: core.func("CFDictionaryGetValue", "void *", ["void *", "void *"]),
    kindOf: core.func("CFGetTypeID", "ulong", ["void *"]),
    yesNoKind: core.func("CFBooleanGetTypeID", "ulong", []),
    yes: core.func("CFBooleanGetValue", "bool", ["void *"]),
    number: core.func("CFNumberGetValue", "bool", ["void *", "long", koffi.out(koffi.pointer("int"))]),
    release: core.func("CFRelease", "void", ["void *"])
  };
  return bound;
}

const carbonModsOf = (binding) => Object.entries(CARBON_MODS).reduce((all, [name, bit]) => (binding[name] ? all | bit : all), 0);

function systemHolds(code, mods) {
  const { systemKeys, count, at, word, value, kindOf, yesNoKind, yes, number, release } = carbon();
  const listed = [null];
  if (systemKeys(listed) !== 0 || !listed[0]) return false;
  const names = ["kHISymbolicHotKeyEnabled", "kHISymbolicHotKeyCode", "kHISymbolicHotKeyModifiers"].map((name) => word(null, name, TO_THE_SYSTEM));
  const said = (row, name) => {
    const found = value(row, name);
    if (!found) return 0;
    if (kindOf(found) === yesNoKind()) return Number(yes(found));
    const into = [0];
    return number(found, AS_INT, into) ? into[0] : 0;
  };
  try {
    for (let i = 0; i < count(listed[0]); i += 1) {
      const row = at(listed[0], i);
      const [on, itsCode, itsMods] = names.map((name) => said(row, name));
      if (on && itsCode === code && (itsMods & EVERY_MOD) === mods) return true;
    }
    return false;
  } finally {
    for (const name of names) release(name);
    release(listed[0]);
  }
}

function anotherAppHolds(code, mods) {
  const { hold, letGo, target } = carbon();
  const held = [null];
  const said = hold(code, mods, { signature: 0x48495645, id: 1 }, target(), EXCLUSIVELY, held);
  if (said === 0 && held[0]) letGo(held[0]);
  return said === ALREADY_HELD;
}

function ownerOf(binding) {
  const code = MAC_KEY_CODES[binding?.code];
  if (code === undefined) return "";
  const mods = carbonModsOf(binding);
  try {
    if (systemHolds(code, mods)) return "system";
    return anotherAppHolds(code, mods) ? "app" : "";
  } catch (wrong) {
    console.log(`hive: could not ask who holds a shortcut (${wrong.message})`);
    return "";
  }
}

module.exports = { MAC_KEY_CODES, carbonModsOf, ownerOf };
