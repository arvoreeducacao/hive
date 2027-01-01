import { existsSync } from "node:fs";
import { appendFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LOST_ATTACHMENT, attachmentIdFor } from "../../server/sync/attachments.mjs";
import { ATTACHMENT_BYTES } from "../assets/drops.mjs";

const ATTACHMENT_ID = /^phone-[0-9a-f]{16}-[a-z0-9-]{1,60}\.[a-z0-9]{1,8}$/;

export async function keepPhoneAttachment(dir, { name = "", attachment = "", from = 0, data = "" } = {}, { ceiling = ATTACHMENT_BYTES } = {}) {
  const bytes = Buffer.from(String(data), "base64");
  if (!bytes.length) return { error: "that file came in empty" };
  const id = attachment || attachmentIdFor(name);
  if (!ATTACHMENT_ID.test(String(id))) return { error: LOST_ATTACHMENT };
  const path = join(dir, id);
  const held = attachment ? await stat(path).then((one) => one.size, () => -1) : 0;
  if (held !== from) return { error: LOST_ATTACHMENT };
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
  if (paths.some((path) => !path || !existsSync(path))) return { error: LOST_ATTACHMENT };
  return { paths };
}
