import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ATTACHMENT_BYTES, extensionOf } from "../assets/drops.mjs";

const ATTACHMENT_ID = /^phone-[0-9a-f]{16}-[a-z0-9-]{1,60}\.[a-z0-9]{1,8}$/;
const LOST = "a file did not reach the computer: add it again";

function idFor(name) {
  const plain = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const stem = plain.replace(/\.[a-z0-9]{1,8}$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 60).replace(/-+$/, "");
  return `phone-${randomBytes(8).toString("hex")}-${stem || "file"}.${extensionOf(plain) || "bin"}`;
}

export async function keepPhoneAttachment(dir, { name = "", attachment = "", from = 0, data = "" } = {}, { ceiling = ATTACHMENT_BYTES } = {}) {
  const bytes = Buffer.from(String(data), "base64");
  if (!bytes.length) return { error: "that file came in empty" };
  const id = attachment || idFor(name);
  if (!ATTACHMENT_ID.test(String(id))) return { error: LOST };
  const path = join(dir, id);
  const held = attachment ? await stat(path).then((one) => one.size, () => -1) : 0;
  if (held !== from) return { error: LOST };
  if (held + bytes.length > ceiling) {
    await rm(path, { force: true });
    return { error: "that file is over the attachment limit" };
  }
  if (attachment) await appendFile(path, bytes);
  else {
    await mkdir(dir, { recursive: true });
    await writeFile(path, bytes, { flag: "wx" });
  }
  return { attachment: id, size: held + bytes.length };
}

export function phoneAttachmentPaths(dir, attachments = []) {
  const paths = attachments.map((one) => (ATTACHMENT_ID.test(String(one)) ? join(dir, one) : ""));
  if (paths.some((path) => !path || !existsSync(path))) return { error: LOST };
  return { paths };
}

const mentionOf = (path) => (/^[\w./~-]+$/.test(path) ? `@${path}` : `@"${path}"`);

export function withAttachments(prompt, paths = []) {
  if (!paths.length) return prompt;
  return [String(prompt || "").trim(), paths.map(mentionOf).join(" ")].filter(Boolean).join("\n\n");
}
