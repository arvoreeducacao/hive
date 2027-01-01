import { randomBytes } from "node:crypto";

export const LOST_ATTACHMENT = "a file did not reach the computer: add it again";

export function attachmentIdFor(name) {
  const plain = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const ending = /\.([a-z0-9]{1,8})$/.exec(plain)?.[1] || "bin";
  const stem = plain.replace(/\.[a-z0-9]{1,8}$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 60).replace(/-+$/, "");
  return `phone-${randomBytes(8).toString("hex")}-${stem || "file"}.${ending}`;
}

const mentionOf = (path) => (/^[\w./~-]+$/.test(path) ? `@${path}` : `@"${path}"`);

export function withAttachments(text, paths = []) {
  if (!paths.length) return text;
  return [String(text || "").trim(), paths.map(mentionOf).join(" ")].filter(Boolean).join("\n\n");
}
