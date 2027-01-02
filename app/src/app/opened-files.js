import { ATTACHMENT_LIMIT, attachmentKind } from "/assets/drops.mjs";
import { soloSeat } from "./blocks.js";
import { svTypePath } from "./chat-stretches.js";
import { takeAttachments } from "./composer-attachments.js";
import { toast } from "./composer-toast.js";
import { phrase, st } from "./core.js";
import { NO_PROJECT, projectNamed, pullProjects } from "./draft-place.js";
import { openLocalDraft } from "./draft-seat.js";
import { addFolders } from "./folder-drop.js";

const READ_CEILING = 50 * 1024 * 1024;

const SEATS_WAIT_STEPS = 100;

const SEATS_WAIT_MS = 100;

async function seatsKnown() {
  for (let step = 0; step < SEATS_WAIT_STEPS && !st.seatsKnown; step++) await new Promise((later) => setTimeout(later, SEATS_WAIT_MS));
}

const hubPath = () => String(st.data?.hub || "").replace(/\/+$/, "");

function projectAround(path, hub = hubPath()) {
  if (!hub || !path.startsWith(`${hub}/`)) return NO_PROJECT;
  const name = path.slice(hub.length + 1).split("/")[0];
  return projectNamed(name) ? name : NO_PROJECT;
}

function projectOfFiles(files) {
  const names = new Set(files.map((file) => projectAround(file.path)));
  return names.size === 1 ? [...names][0] : NO_PROJECT;
}

const isChatRoot = (path, project) => !!hubPath() && path.replace(/\/+$/, "") === (project ? `${hubPath()}/${project}` : hubPath());

async function bytesOf(file) {
  if (!file.id || !(file.size > 0) || file.size > READ_CEILING) return null;
  const bytes = await window.hiveFiles?.opened?.(file.id)?.catch?.(() => null);
  return bytes ? new File([bytes], file.name) : null;
}

async function attachOpened(d, file) {
  const blob = await bytesOf(file);
  if (blob && attachmentKind(blob) === "image") return void takeAttachments(d.e, [blob]);
  if (!d.e.files) return svTypePath(d.e, file.path);
  d.e.files.addReady({ path: file.path, name: file.name, size: file.size, blob });
}

async function openFilesInChat({ files = [], tooMany = false } = {}) {
  if (!files.length || soloSeat) return null;
  await Promise.all([seatsKnown(), pullProjects()]);
  const project = projectOfFiles(files);
  const d = openLocalDraft(project);
  const box = d.e.host.querySelector("textarea");
  for (const file of files) if (!file.folder) await attachOpened(d, file);
  const folders = files.filter((file) => file.folder && !isChatRoot(file.path, project));
  addFolders(box, folders, { pathOf: (folder) => folder.path });
  if (tooMany) toast({ title: phrase("You can attach up to {max} files per message.", { max: ATTACHMENT_LIMIT }) });
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
  return d;
}

if (typeof window !== "undefined") window.hiveOpenFiles = (asked) => { openFilesInChat(asked).catch(() => {}); };

export { openFilesInChat, projectAround };
