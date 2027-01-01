import { test } from "node:test";
import assert from "node:assert/strict";
import { socketPathFor } from "../door.mjs";
import { socketPathFor as appSocketPathFor } from "../../app/lib/doorstep.mjs";

test("the door the driver knocks on is the one the app opens", () => {
  for (const home of ["/Users/x/.hive", "/workspace/hive", `/Users/${"y".repeat(120)}/.hive`]) {
    assert.equal(socketPathFor({ home }), appSocketPathFor({ home }));
  }
});
