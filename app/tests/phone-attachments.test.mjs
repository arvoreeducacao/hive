import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withoutAttached } from "../lib/attached-words.mjs";
import { keepPhoneAttachment, phoneAttachmentPaths } from "../lib/phone-attachments.mjs";
import { withAttachments } from "../../server/sync/attachments.mjs";

const inFolder = async (run) => {
  const root = mkdtempSync(join(tmpdir(), "hive-phone-attachments-"));
  try { await run(join(root, "assets")); } finally { rmSync(root, { recursive: true, force: true }); }
};
const packed = (text) => Buffer.from(text).toString("base64url");

test("a file comes in pieces and is whole at the end, with its name readable", () => inFolder(async (dir) => {
  const first = await keepPhoneAttachment(dir, { name: "Orçamento do Estande (2).PDF", data: packed("one ") });
  assert.match(first.attachment, /^phone-[0-9a-f]{16}-orcamento-do-estande-2\.pdf$/);
  const second = await keepPhoneAttachment(dir, { attachment: first.attachment, from: first.size, data: packed("two") });
  assert.deepEqual(second, { attachment: first.attachment, size: 7 });
  const { paths } = phoneAttachmentPaths(dir, [first.attachment]);
  assert.equal(readFileSync(paths[0], "utf8"), "one two");
}));

test("two files with the same name never meet", () => inFolder(async (dir) => {
  const one = await keepPhoneAttachment(dir, { name: "plan.pdf", data: packed("a") });
  const two = await keepPhoneAttachment(dir, { name: "plan.pdf", data: packed("b") });
  assert.notEqual(one.attachment, two.attachment);
}));

test("a piece out of place, a file too big and an empty one are refused", () => inFolder(async (dir) => {
  const { attachment } = await keepPhoneAttachment(dir, { name: "plan.pdf", data: packed("abc") });
  for (const from of [0, 2, 4]) assert.match((await keepPhoneAttachment(dir, { attachment, from, data: packed("x") })).error, /did not reach the computer/);
  assert.match((await keepPhoneAttachment(dir, { name: "plan.pdf", data: "" })).error, /empty/);
  assert.match((await keepPhoneAttachment(dir, { attachment, from: 3, data: packed("def") }, { ceiling: 5 })).error, /limit/);
  assert.equal(existsSync(join(dir, attachment)), false, "half a file stayed behind");
}));

test("a name that leads anywhere else writes nothing and opens nothing", () => inFolder(async (dir) => {
  const { attachment } = await keepPhoneAttachment(dir, { name: "../../.ssh/id_ed25519", data: packed("a") });
  assert.match(attachment, /^phone-[0-9a-f]{16}-ssh-id-ed25519\.bin$/);
  for (const name of ["../../.ssh/id_ed25519", `../assets/${attachment}`, "phone-0000000000000000-gone.pdf", { name: attachment }]) {
    assert.ok((await keepPhoneAttachment(dir, { attachment: name, from: 1, data: packed("b") })).error, String(name));
    assert.match(phoneAttachmentPaths(dir, [name]).error, /did not reach the computer/, String(name));
  }
  assert.deepEqual(readdirSync(dir), [attachment]);
}));

test("the chat reads the files after what the person wrote, the way the desktop attaches them", () => {
  assert.equal(withAttachments("read this", ["/hub/.hive/assets/plan.pdf", "/my hub/b.csv"]), 'read this\n\n@/hub/.hive/assets/plan.pdf @"/my hub/b.csv"');
  assert.equal(withAttachments("", ["/hub/plan.pdf"]), "@/hub/plan.pdf");
  assert.equal(withAttachments("read this", []), "read this");
  assert.equal(withoutAttached(withAttachments("read this", ["/hub/plan.pdf"])).trim(), "read this");
});
