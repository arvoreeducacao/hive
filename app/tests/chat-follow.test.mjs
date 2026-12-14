import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

await state();
await views();
const { svConvLetGo, svConvScrolled, svConvStick } = await app("conversation-model");
const { scrollFocusedChat } = await app("focus-navigation");
const { structPool } = await app("seat-pool");
const { st } = await app("core");

function seatAtBottom() {
  const scroll = { scrollHeight: 2000, clientHeight: 500, scrollTop: 1500, children: [], getBoundingClientRect: () => ({ top: 0, bottom: 500, height: 500 }) };
  return { scroll, convView: {}, atBottom: true, lastScrollY: 1500 };
}

function scrollTo(e, y) {
  e.scroll.scrollTop = y;
  svConvScrolled(e);
  e.lastScrollY = y;
}

function grow(e, by) {
  e.scroll.scrollHeight += by;
  svConvStick(e);
}

test("a wheel up from the bottom stops following even when the first smooth step stays near the bottom", () => {
  const e = seatAtBottom();
  svConvLetGo(e);
  scrollTo(e, 1480);
  scrollTo(e, 1400);
  assert.equal(e.atBottom, false);
  grow(e, 300);
  assert.equal(e.scroll.scrollTop, 1400, "new text at the end does not pull the reader down");
});

test("a small drag of the scrollbar up stops following", () => {
  const e = seatAtBottom();
  e.dragging = true;
  scrollTo(e, 1490);
  assert.equal(e.atBottom, false);
  grow(e, 300);
  assert.equal(e.scroll.scrollTop, 1490);
});

test("scrolling back down to the end follows the new text again", () => {
  const e = seatAtBottom();
  svConvLetGo(e);
  scrollTo(e, 1200);
  scrollTo(e, 1480);
  assert.equal(e.atBottom, true);
  grow(e, 300);
  assert.equal(e.scroll.scrollTop, e.scroll.scrollHeight);
});

test("at the end, new text keeps the reader at the end", () => {
  const e = seatAtBottom();
  grow(e, 300);
  scrollTo(e, e.scroll.scrollTop);
  assert.equal(e.atBottom, true);
  assert.equal(e.scroll.scrollTop, e.scroll.scrollHeight);
});

test("the scroll-up key from the end stops following, so new text does not pull the chat back down", () => {
  const e = seatAtBottom();
  e.scroll.isConnected = true;
  e.scroll.scrollBy = ({ top }) => scrollTo(e, Math.min(e.scroll.scrollTop + top, e.scroll.scrollHeight - e.scroll.clientHeight));
  structPool.set("page-up-seat", e);
  const openWas = st.open;
  st.open = "page-up-seat";
  try {
    scrollFocusedChat(-1);
    assert.equal(e.scroll.scrollTop, 1250);
    assert.equal(e.atBottom, false);
    grow(e, 300);
    assert.equal(e.scroll.scrollTop, 1250);
    scrollFocusedChat(1);
    scrollFocusedChat(1);
    scrollFocusedChat(1);
    assert.equal(e.atBottom, true, "the scroll-down key back to the end follows again");
  } finally {
    st.open = openWas;
    structPool.delete("page-up-seat");
  }
});
