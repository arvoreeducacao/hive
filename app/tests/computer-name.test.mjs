import { test } from "node:test";
import assert from "node:assert/strict";
import { createComputerName } from "../lib/computer-name.mjs";

const mac = (said, host = () => "192.168.0.8") => createComputerName({ platform: "darwin", run: (_file, _args, _how, done) => done(said instanceof Error ? said : null, said), host });

test("a Mac says the name its owner gave it, not the address the network gave it", () => {
  assert.equal(mac("Mac mini\n")(), "Mac mini");
  assert.equal(mac("Mac mini\n")("Studio"), "Studio", "the name written in the settings wins");
  assert.equal(mac(new Error("no scutil"))(), "Mac");
  assert.equal(mac(new Error("no scutil"), () => "garden.local")(), "garden");
});

test("other systems say the name on the network and never ask for the one of a Mac", () => {
  const name = createComputerName({ platform: "linux", run: () => { throw new Error("asked"); }, host: () => "greenhouse" });
  assert.equal(name(), "greenhouse");
});
