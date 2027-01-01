const CAN_JOIN_ALL_SPACES = 1 << 0;
const STATIONARY = 1 << 4;
const IGNORES_CYCLE = 1 << 6;
const FULL_SCREEN_NONE = 1 << 9;

let bound = null;

function objc() {
  if (bound) return bound;
  const koffi = require("koffi");
  const lib = koffi.load("/usr/lib/libobjc.A.dylib");
  const target = koffi.struct({ receiver: "void *", kind: "void *" });
  bound = {
    selector: lib.func("sel_registerName", "void *", ["str"]),
    kindNamed: lib.func("objc_getClass", "void *", ["str"]),
    ask: lib.func("objc_msgSend", "void *", ["void *", "void *"]),
    knows: lib.func("objc_msgSend", "bool", ["void *", "void *", "void *"]),
    flag: lib.func("objc_msgSend", "void", ["void *", "void *", "bool"]),
    above: lib.func("objc_msgSendSuper", "void", [koffi.pointer(target), "void *", "uint64"]),
    viewIn: (handle) => koffi.decode(handle, "void *")
  };
  return bound;
}

function keepAppBehind(win) {
  const { selector, kindNamed, ask, knows, flag, above, viewIn } = objc();
  const window = ask(viewIn(win.getNativeWindowHandle()), selector("window"));
  if (!window) return false;
  const prevents = selector("_setPreventsActivation:");
  if (!knows(window, selector("respondsToSelector:"), prevents)) return false;
  flag(window, prevents, true);
  above({ receiver: window, kind: kindNamed("NSWindow") }, selector("setCollectionBehavior:"), CAN_JOIN_ALL_SPACES | STATIONARY | IGNORES_CYCLE | FULL_SCREEN_NONE);
  return true;
}

module.exports = { keepAppBehind };
