import test from "node:test";
import assert from "node:assert/strict";
import { phoneDress } from "../lib/phone-dress.mjs";
import { DRESS_VARS, cleanDress, dressVars, slotOf } from "../../server/phone/dress.mjs";
import { contrastOf } from "../assets/ink.mjs";

test("only the conversation look dresses the phone", () => {
  assert.equal(phoneDress({ look: "", theme: "Hive" }), null);
  assert.equal(phoneDress(null), null);
});

test("a fixed theme is worn day and night, and the system one follows the phone", () => {
  const fixed = phoneDress({ look: "cell", theme: "Bonsai Light", appearance: "fixed" });
  assert.deepEqual(fixed.day, fixed.night);
  assert.equal(fixed.night.light, true);
  const both = phoneDress({ look: "cell", theme: "Hive", appearance: "system", themeLight: "Bonsai Light" });
  assert.deepEqual([slotOf(both, true).light, slotOf(both, false).light], [true, false]);
});

test("a theme the person made travels, one that is gone falls back to the Hive, and the inks read on the ground", () => {
  const own = phoneDress({ look: "cell", theme: "Mine", themes: { Mine: { ui: { bg: "#102030", txt: "#ffffff" } } } });
  assert.equal(own.day.bg, "#102030");
  assert.equal(phoneDress({ look: "cell", theme: "Gone" }).day.bg, "#0C0C0C");
  for (const theme of ["Hive", "Bonsai", "Bonsai Light"]) {
    const { day } = phoneDress({ look: "cell", theme });
    for (const ink of ["txt", "txt2", "txt3"]) assert.ok(contrastOf(day[ink], day.bg) >= 4.5, `${ink} of ${theme}`);
  }
});

test("the broker keeps only colours: what it takes from the computer is what the phone can wear", () => {
  const dress = phoneDress({ look: "cell", theme: "Hive", sky: { top: [228, 30], base: [74, 50], texture: "comb", strength: 80 } });
  assert.deepEqual(cleanDress(dress), dress);
  assert.deepEqual(Object.keys(dressVars(dress.day)), DRESS_VARS);
  assert.equal(cleanDress({ ...dress, day: { ...dress.day, bg: "red;}body{display:none" } }), null);
  assert.equal(cleanDress({ ...dress, day: { ...dress.day, sky: ["#000000"] } }), null);
  assert.equal(cleanDress(null), null);
  assert.equal(cleanDress({ ...dress, night: { ...dress.night, extra: "x".repeat(9999), texture: "url(//x)" } }).night.texture, "dots");
});
