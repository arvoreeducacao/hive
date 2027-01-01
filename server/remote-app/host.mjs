import { randomBytes } from "node:crypto";
import { changesBetween, projectionOf, shellOf } from "./projection.mjs";
import { CALLS, ONLY_MODES, ROUTES, configOf } from "./protocol.mjs";
import { ProviderBook } from "./providers.mjs";
import { buildTranscript, picturesOf, questionId } from "./transcript.mjs";
import { phraseIn } from "./words.mjs";

const CONTROL_TIMEOUT_MS = 20000;
const PROVIDERS_TIMEOUT_MS = 40000;
const PROVIDERS_FRESH_MS = 5 * 60 * 1000;
const BIRTH_TIMEOUT_MS = 90000;
const STALE_CHECK_MS = 30000;
const EVENTS_HELD = 1000;
const COMMANDS_REMEMBERED = 200;
const FLUSH_MS = 30;
const CLOUD_PROJECT = "hive-cloud";
const LOCAL_PROJECT = "hive-computer";
const NOT_HERE = "The Hive does not do this from the phone yet.";
const PICTURE_LOST = "The picture did not reach the Hive. Take it off and attach it again.";

export const PICTURES_CEILING = 6;
export const PICTURE_LINK_MS = 40 * 60 * 1000;
export const PICTURE_LINKS_HELD = 400;
export const PICTURE_BYTES_CEILING = 10 << 20;
export const UPLOAD_LINK_MS = 10 * 60 * 1000;
export const UPLOADS_BYTES_CEILING = 64 << 20;
export const PICTURE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export class HiveRefusal extends Error {}
class PictureGone extends HiveRefusal {}

const newUploadId = () => `upload-${randomBytes(9).toString("hex")}`;
const bytesOfDataUrl = (url) => new Uint8Array(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));

export class HiveHost {
  constructor({ device, store, descriptor, language = "", links = new Map(), now = () => Date.now(), log = () => {}, onRevoked = () => {} }) {
    this.device = device;
    this.store = store;
    this.descriptor = descriptor;
    this.language = language;
    this.now = now;
    this.log = log;
    this.onRevoked = onRevoked;
    this.book = new ProviderBook();
    this.events = new Map();
    this.rows = new Map();
    this.dirty = new Set();
    this.births = new Map();
    this.birthPictures = new Map();
    this.sendingPictures = new Set();
    this.marks = new Map();
    this.uploads = new Map();
    this.links = links;
    this.commands = new Map();
    this.shellStreams = new Set();
    this.configStreams = new Set();
    this.threadStreams = new Set();
    this.sockets = new Set();
    this.projectsKey = "";
    this.providersAt = 0;
    this.providersJob = null;
    this.sequence = this.now() * 10;
    this.flushTimer = null;
    this.staleTimer = null;
    this.unlisten = null;
    this.restored = null;
  }

  get phrase() {
    const mine = this.device.people.find((one) => one.person === this.device.person && one.profile?.language);
    return phraseIn(mine?.profile.language || this.language);
  }

  refuse(text, given) {
    return new HiveRefusal(this.phrase(text, given));
  }

  async start() {
    await this.restore();
    this.unlisten ??= this.device.listen((note) => this.hear(note));
    this.staleTimer ??= setInterval(() => this.checkStale(), STALE_CHECK_MS);
    this.staleTimer.unref?.();
    await this.refresh();
  }

  async refresh() {
    try {
      await this.device.sync();
    } catch (wrong) {
      this.log(`remote app: sync failed: ${String(wrong.message)}`);
    }
    this.touchAll();
    this.flush();
    void this.loadProviders();
  }

  stop() {
    this.unlisten?.();
    this.unlisten = null;
    this.device.stream?.stop();
    for (const asked of this.device.asks.values()) clearTimeout(asked.timer);
    this.device.asks.clear();
    clearInterval(this.staleTimer);
    clearTimeout(this.flushTimer);
    this.staleTimer = null;
    this.flushTimer = null;
    for (const socket of [...this.sockets]) socket.close(1012, "the Hive closed this door");
  }

  accept(socket) {
    const open = new Map();
    this.sockets.add(socket);
    const closeAll = () => {
      this.sockets.delete(socket);
      for (const close of open.values()) close();
      open.clear();
    };
    const settle = (id, exit) => {
      open.delete(id);
      socket.deliver({ _tag: "Exit", requestId: id, exit });
    };
    return {
      closed: closeAll,
      receive: (frame) => {
        if (frame._tag === "Ping") {
          socket.deliver({ _tag: "Pong" });
          return;
        }
        if (frame._tag === "Interrupt") {
          const asked = frame.requestId;
          open.get(asked)?.();
          settle(asked, { _tag: "Failure", cause: [{ _tag: "Interrupt", fiberId: 0 }] });
          return;
        }
        if (frame._tag !== "Request") return;
        const id = frame.id;
        const send = (values) => {
          if (open.has(id) && values.length > 0) {
            socket.deliver({ _tag: "Chunk", requestId: id, values });
          }
        };
        const stream = this.subscribe(String(frame.tag), frame.payload ?? {}, send);
        if (stream !== null) {
          open.set(id, stream.close);
          stream.begin();
          return;
        }
        open.set(id, () => {});
        void this.answer(String(frame.tag), frame.payload ?? {}).then(
          (value) => settle(id, { _tag: "Success", value }),
          (wrong) => settle(id, { _tag: "Failure", cause: [this.causeOf(frame, wrong)] })
        );
      }
    };
  }

  causeOf(frame, wrong) {
    const message = wrong instanceof Error ? wrong.message : String(wrong);
    if (frame.tag === CALLS.command) {
      return {
        _tag: "Fail",
        error: {
          _tag: "OrchestrationV2DispatchCommandError",
          commandId: frame.payload?.commandId,
          commandType: String(frame.payload?.type ?? ""),
          message
        }
      };
    }
    if (frame.tag === CALLS.launch) {
      return {
        _tag: "Fail",
        error: {
          _tag: "OrchestrationV2ThreadLaunchError",
          commandId: frame.payload?.commandId,
          projectId: frame.payload?.projectId,
          message
        }
      };
    }
    if (frame.tag === CALLS.thread) {
      return {
        _tag: "Fail",
        error: {
          _tag: "OrchestrationV2GetThreadProjectionError",
          threadId: frame.payload?.threadId,
          message
        }
      };
    }
    if (wrong instanceof PictureGone) {
      return { _tag: "Fail", error: { _tag: "AssetAttachmentNotFoundError", resource: frame.payload.resource } };
    }
    if (!(wrong instanceof HiveRefusal)) this.log(`remote app: ${frame.tag} failed: ${message}`);
    return { _tag: "Die", defect: { name: "HiveRefusal", message } };
  }

  subscribe(tag, payload, send) {
    if (tag === CALLS.watchConfig) {
      const stream = { send };
      return {
        begin: () => {
          this.configStreams.add(stream);
          send([this.configEvent()]);
          void this.loadProviders();
        },
        close: () => this.configStreams.delete(stream)
      };
    }
    if (tag === CALLS.watchList) {
      const stream = { send };
      return {
        begin: () => {
          this.flush();
          this.shellStreams.add(stream);
          send([
            { kind: "snapshot", snapshot: this.shellSnapshot() },
            { kind: "synchronized", throughSequence: this.sequence }
          ]);
        },
        close: () => this.shellStreams.delete(stream)
      };
    }
    if (tag === CALLS.watchThread) {
      const stream = { send, threadId: String(payload.threadId), sent: null };
      return {
        begin: () => {
          this.flush();
          this.threadStreams.add(stream);
          this.feed(stream);
          send([{ kind: "synchronized" }]);
        },
        close: () => this.threadStreams.delete(stream)
      };
    }
    return null;
  }

  async answer(tag, payload) {
    switch (tag) {
      case CALLS.probe:
        return { ok: true, serverTime: new Date(this.now()).toISOString() };
      case CALLS.config:
        return this.config();
      case CALLS.activity:
        return null;
      case CALLS.keepPictures:
        return { attachments: await this.keepUploads(payload) };
      case CALLS.pictureLink:
        return this.pictureLink(payload.resource);
      case CALLS.uploadLink:
        return this.uploadLink(payload);
      case CALLS.dropUpload:
        return this.dropUpload(String(payload.attachmentId));
      case CALLS.command:
        return this.once(payload.commandId, () => this.dispatch(payload));
      case CALLS.launch:
        return this.once(payload.commandId, () => this.launch(payload));
      case CALLS.thread:
        return this.projection(String(payload.threadId));
      case CALLS.archived:
        return {
          schemaVersion: 1,
          snapshotSequence: this.sequence,
          projects: this.projects(),
          threads: []
        };
      case CALLS.titles:
        return Object.fromEntries(
          (payload.threadIds ?? []).flatMap((id) => {
            const row = this.rows.get(id);
            return row === undefined ? [] : [[id, row.facts.title]];
          })
        );
      default:
        throw this.refuse(NOT_HERE);
    }
  }

  once(commandId, run) {
    const key = String(commandId ?? "");
    const known = this.commands.get(key);
    if (known !== undefined) return known;
    const job = run();
    this.commands.set(key, job);
    job.catch(() => this.commands.delete(key));
    if (this.commands.size > COMMANDS_REMEMBERED) {
      this.commands.delete(this.commands.keys().next().value);
    }
    return job;
  }

  async dispatch(command) {
    const threadId = String(command.threadId ?? "");
    switch (command.type) {
      case "message.dispatch":
        await this.say(threadId, command);
        break;
      case "run.interrupt":
      case "thread.stop":
        await this.device.intend(this.seatOf(threadId), { type: "interrupt" });
        break;
      case "runtime-request.respond":
        await this.reply(threadId, command);
        break;
      case "thread.model-selection.set":
        await this.choose(threadId, command.modelSelection);
        break;
      case "thread.visit":
        await this.mark(threadId, { visitedAt: Date.parse(command.visitedAt) || this.now() });
        break;
      case "thread.mark-unread":
        await this.mark(threadId, { visitedAt: 0 });
        break;
      case "thread.runtime-mode.set":
        if (command.runtimeMode !== ONLY_MODES.runtimeMode) throw this.refuse(NOT_HERE);
        break;
      case "thread.interaction-mode.set":
        if (command.interactionMode !== ONLY_MODES.interactionMode) throw this.refuse(NOT_HERE);
        break;
      default:
        throw this.refuse(NOT_HERE);
    }
    this.touch(this.births.get(threadId)?.seatId ?? threadId);
    this.flush();
    return { sequence: this.sequence };
  }

  async say(threadId, command) {
    const seat = this.seatOf(threadId);
    const images = await this.landPictures(seat, command.attachments ?? []);
    if (command.modelSelection !== undefined) await this.choose(threadId, command.modelSelection);
    await this.device.intend(seat, {
      type: "say",
      text: command.text,
      messageId: command.messageId,
      ...(images.length > 0 ? { images } : {})
    });
  }

  async reply(threadId, command) {
    const seat = this.seatOf(threadId);
    const asked = [...(this.events.get(seat)?.values() ?? [])].find(
      (event) => event.value?.type === "question" && event.value.id === command.requestId
    );
    if (asked === undefined) throw this.refuse("This question is no longer open.");
    const given = command.answers ?? {};
    const answers = {};
    for (const [index, one] of (asked.value.questions ?? []).entries()) {
      const said = given[questionId(index)] ?? given[one.question];
      const text = Array.isArray(said) ? said.join(", ") : said === undefined ? "" : String(said);
      if (text.trim()) answers[one.question] = text;
    }
    if (Object.keys(answers).length === 0) throw this.refuse("Pick or write an answer.");
    await this.device.intend(seat, { type: "answer", id: command.requestId, answers });
  }

  async choose(threadId, selection) {
    const row = this.rows.get(threadId);
    if (row === undefined) return;
    const wanted = this.book.read(selection);
    const current = this.book.read(row.facts.selection);
    if (wanted.agent !== current.agent) {
      throw this.refuse("To change the agent, open a new chat.");
    }
    const seat = this.seatOf(threadId);
    if (wanted.account && wanted.account !== current.account) {
      await this.control(seat, { op: "setAccount", account: wanted.account });
    }
    if (wanted.model !== current.model) {
      await this.control(seat, { op: "setModel", model: wanted.model || "default" });
    }
    if (wanted.effort && wanted.effort !== current.effort) {
      await this.control(seat, { op: "setEffort", level: wanted.effort });
    }
  }

  async control(seat, order) {
    const { n } = await this.device.intend(seat, { type: "control", ...order });
    await new Promise((resolve, reject) => {
      const settle = (value) => {
        clearTimeout(timer);
        off();
        if (value.ok) resolve();
        else reject(this.refuse("The chat refused the change: {why}", { why: value.error || this.phrase("no answer") }));
      };
      const timer = setTimeout(() => {
        off();
        reject(this.refuse("The chat did not answer in time. See if the computer is on."));
      }, CONTROL_TIMEOUT_MS);
      const off = this.device.listen((note) => {
        if (note.kind === "event" && note.seat === seat && note.value?.type === "intent-done") {
          if (note.value.n === n) settle(note.value);
        }
      });
      const known = this.device.held(seat).events.find((one) => one.value?.type === "intent-done" && one.value.n === n);
      if (known !== undefined) settle(known.value);
    });
  }

  async mark(threadId, next) {
    this.marks.set(threadId, { ...this.marks.get(threadId), ...next });
    await this.store.set("marks", Object.fromEntries(this.marks));
  }

  async launch(input) {
    const threadId = String(input.threadId ?? input.commandId);
    const existing = this.rows.get(threadId);
    if (input.reuseExistingThread === true && existing !== undefined) {
      await this.say(threadId, {
        ...input.initialMessage,
        modelSelection: input.modelSelection
      });
      return { threadId, projection: this.projection(threadId), resumed: true };
    }
    await this.device.refreshPeople();
    const mac = this.device.people.find(
      (one) => one.person === this.device.person && one.kind === "mac" && one.online && one.agreer
    );
    if (mac === undefined) {
      throw this.refuse("Your computer is not listening right now. Open the Hive on it first.");
    }
    const wanted = this.book.read(input.modelSelection);
    const prompt = String(input.initialMessage?.text ?? "").trim();
    if (!prompt) throw this.refuse("Write what the chat should do.");
    const pictures = (input.initialMessage?.attachments ?? []).map((one) => String(one.id));
    const held = pictures.map((id) => this.uploads.get(id));
    if (held.some((one) => one?.bytes === undefined)) throw this.refuse(PICTURE_LOST);
    const cloud = input.projectId === CLOUD_PROJECT;
    const asked = await this.device.askBirth(mac.fingerprint, {
      prompt,
      where: cloud ? "cloud" : "local",
      agent: wanted.agent,
      ...(wanted.model ? { model: wanted.model } : {}),
      ...(wanted.account && !cloud ? { account: wanted.account } : {})
    });
    if (held.length > 0) this.birthPictures.set(threadId, held);
    await this.keepBirth({
      id: asked.id,
      threadId,
      messageId: String(input.initialMessage?.messageId ?? `message-${threadId}`),
      prompt,
      at: this.now(),
      title: String(input.title ?? prompt).slice(0, 160),
      projectId: cloud ? CLOUD_PROJECT : LOCAL_PROJECT,
      selection: input.modelSelection ?? this.book.selectionOf({ agent: "", model: "", effort: "", account: "" }),
      pictures
    });
    const timer = setTimeout(() => {
      const birth = this.births.get(threadId);
      if (birth !== undefined && birth.seatId === undefined && birth.error === undefined) {
        this.birthPictures.delete(threadId);
        void this.keepBirth({ ...birth, error: this.phrase("the computer did not answer in time") });
      }
    }, BIRTH_TIMEOUT_MS);
    timer.unref?.();
    return { threadId, projection: this.projection(threadId), resumed: false };
  }

  async keepBirth(birth) {
    this.births.set(birth.threadId, birth);
    this.touch(birth.seatId ?? birth.threadId);
    this.touch(birth.threadId);
    this.flush();
    await this.store.set("births", [...this.births.values()].slice(-100));
  }

  async born(note) {
    const birth = [...this.births.values()].find((one) => one.id === note.id);
    if (birth === undefined) return;
    if (note.error) {
      this.birthPictures.delete(birth.threadId);
      await this.keepBirth({ ...birth, error: String(note.error) });
      return;
    }
    const seatId = String(note.chat || note.name || note.job || "");
    if (!seatId) return;
    await this.keepBirth({ ...birth, error: undefined, seatId });
    await this.sendBirthPictures(birth.threadId);
  }

  async sendBirthPictures(threadId) {
    const birth = this.births.get(threadId);
    if (birth?.seatId === undefined || !birth.pictures?.length) return;
    if (!this.device.seats.has(birth.seatId) || this.sendingPictures.has(threadId)) return;
    this.sendingPictures.add(threadId);
    try {
      await this.sendPicturesOf(birth);
      this.birthPictures.delete(threadId);
      await this.keepBirth({ ...this.births.get(threadId), pictures: [] });
    } finally {
      this.sendingPictures.delete(threadId);
    }
  }

  async sendPicturesOf(birth) {
    const held = this.birthPictures.get(birth.threadId);
    if (held === undefined) {
      await this.device.intend(birth.seatId, { type: "say", text: this.phrase("The pictures of the message above were lost on the way. Attach them again.") });
      return;
    }
    const images = [];
    for (const upload of held.slice(0, PICTURES_CEILING)) {
      images.push({
        id: await this.device.putBlob(birth.seatId, upload.bytes),
        mime: upload.mime
      });
    }
    await this.device.intend(birth.seatId, {
      type: "say",
      text: this.phrase("Pictures of the message above."),
      images
    });
  }

  async keepUploads(payload) {
    const seat = this.seatIdOf(String(payload.threadId));
    const kept = [];
    for (const one of (payload.attachments ?? []).slice(0, PICTURES_CEILING)) {
      if (one.type !== "image" || !PICTURE_TYPES.has(one.mimeType)) throw this.refuse("The Hive only takes pictures from the phone.");
      const bytes = bytesOfDataUrl(one.dataUrl);
      const id = seat === null ? newUploadId() : `blob-${await this.device.putBlob(seat, bytes)}`;
      this.hold(id, seat === null ? { bytes, mime: one.mimeType } : { seat, mime: one.mimeType });
      kept.push({ type: "image", id, name: one.name, mimeType: one.mimeType, sizeBytes: bytes.length });
    }
    return kept;
  }

  hold(id, upload) {
    this.uploads.delete(id);
    this.uploads.set(id, upload);
    const weight = () => [...this.uploads.values()].reduce((sum, one) => sum + (one.bytes?.length ?? 0), 0);
    while (this.uploads.size > PICTURES_CEILING * 4 || weight() > UPLOADS_BYTES_CEILING) this.uploads.delete(this.uploads.keys().next().value);
  }

  async landPictures(seat, attachments) {
    const images = [];
    for (const { id: given, mimeType: mime } of attachments.filter((one) => one.type === "image").slice(0, PICTURES_CEILING)) {
      const id = String(given);
      if (id.startsWith("blob-")) {
        images.push({ id: id.slice(5), mime });
        continue;
      }
      const upload = this.uploads.get(id);
      if (upload?.bytes === undefined && upload?.seat !== seat) throw this.refuse(PICTURE_LOST);
      const blob = upload.blob ?? await this.device.putBlob(seat, upload.bytes);
      this.hold(id, { seat, blob, mime: upload.mime });
      for (const link of this.links.values()) if (link.id === id) Object.assign(link, { seat, blob });
      images.push({ id: blob, mime: upload.mime });
    }
    return images;
  }

  mintLink(link, lasts) {
    const at = this.now();
    for (const [key, one] of this.links) if (one.expiresAt <= at) this.links.delete(key);
    while (this.links.size >= PICTURE_LINKS_HELD) this.links.delete(this.links.keys().next().value);
    const key = randomBytes(24).toString("hex");
    const expiresAt = at + lasts;
    this.links.set(key, { ...link, expiresAt });
    return { key, expiresAt };
  }

  uploadLink({ type = "image", mimeType, sizeBytes }) {
    if (type !== "image" || !PICTURE_TYPES.has(mimeType)) throw this.refuse("The Hive only takes pictures from the phone.");
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > PICTURE_BYTES_CEILING) throw this.refuse("That picture is too big for the Hive.");
    const attachmentId = newUploadId();
    const { key, expiresAt } = this.mintLink({ takes: attachmentId, mime: mimeType, size: sizeBytes }, UPLOAD_LINK_MS);
    return { attachmentId, relativeUrl: `${ROUTES.uploads}${key}`, expiresAt };
  }

  sizeTaken(key) {
    const link = this.links.get(key);
    return link?.takes === undefined || link.expiresAt <= this.now() ? 0 : link.size;
  }

  takeUpload(key, bytes) {
    if (bytes.length !== this.sizeTaken(key) || bytes.length === 0) return false;
    const { takes, mime } = this.links.get(key);
    this.links.delete(key);
    this.hold(takes, { bytes, mime });
    return true;
  }

  dropUpload(id) {
    if (this.uploads.get(id)?.bytes !== undefined) this.uploads.delete(id);
    for (const [key, link] of this.links) if (link.takes === id) this.links.delete(key);
    return null;
  }

  async pictureLink(resource) {
    if (resource?._tag !== "attachment") throw this.refuse(NOT_HERE);
    const id = String(resource.attachmentId);
    const found = await this.findPicture(id);
    if (found === null) throw new PictureGone(this.phrase("This device cannot open the picture."));
    const blob = found.blob ?? (id.startsWith("blob-") ? id.slice(5) : undefined);
    const { key, expiresAt } = this.mintLink({ id, blob, seat: found.seat, mime: found.mime }, PICTURE_LINK_MS);
    return { relativeUrl: `${ROUTES.pictures}${key}`, expiresAt, fileRevision: id };
  }

  async openPicture(key) {
    const link = this.links.get(key);
    if (link?.id === undefined || link.expiresAt <= this.now()) return null;
    const bytes = link.seat === undefined ? this.uploads.get(link.id)?.bytes : await this.device.getBlob(link.seat, link.blob);
    return bytes ? { bytes, mime: PICTURE_TYPES.has(link.mime) ? link.mime : "application/octet-stream" } : null;
  }

  async findPicture(id) {
    const held = this.uploads.get(id);
    if (held !== undefined) return held;
    if (!id.startsWith("blob-")) return null;
    const blob = id.slice(5);
    for (const [seat, replica] of this.device.replica) {
      const shot = [...(this.events.get(seat)?.values() ?? []), ...replica.events].find((one) => one.value?.blob === blob);
      const sent = replica.intents.flatMap((one) => picturesOf(one.intent)).find((one) => one.id === blob);
      if (shot === undefined && sent === undefined) continue;
      return { seat, mime: shot?.value?.mime ?? sent?.mime ?? "image/jpeg" };
    }
    return null;
  }

  hear(note) {
    if (note.kind === "state") return;
    if (note.kind === "revoked") {
      this.onRevoked();
      return;
    }
    if (note.kind === "birth-done") {
      void this.born(note).catch((wrong) => this.log(`remote app: birth: ${String(wrong)}`));
      return;
    }
    if (note.kind === "seat-reborn" && note.seat !== undefined) this.events.delete(note.seat);
    if (note.seat !== undefined) {
      this.touch(note.seat);
      const born = [...this.births.values()].find(
        (one) => one.seatId === note.seat && (one.pictures?.length ?? 0) > 0
      );
      if (born !== undefined) void this.sendBirthPictures(born.threadId).catch(() => {});
      return;
    }
    if (note.kind === "presence" || note.kind === "roster") {
      this.touchAll();
      void this.loadProviders();
    }
    if (note.kind === "caught-up") this.touchAll();
  }

  touch(seatId) {
    this.dirty.add(seatId);
    this.flushTimer ??= setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, FLUSH_MS);
  }

  touchAll() {
    for (const id of this.device.seats.keys()) this.dirty.add(id);
    for (const birth of this.births.values()) this.dirty.add(birth.seatId ?? birth.threadId);
    for (const threadId of this.rows.keys()) this.dirty.add(this.seatIdOf(threadId) ?? threadId);
    this.touch("");
  }

  checkStale() {
    for (const [threadId, row] of this.rows) {
      if (row.transcript.activeRun?.status === "starting") {
        this.touch(this.seatIdOf(threadId) ?? threadId);
      }
    }
  }

  flush() {
    const items = [];
    const projects = this.projects();
    const projectsKey = JSON.stringify(projects);
    if (projectsKey !== this.projectsKey) {
      this.projectsKey = projectsKey;
      for (const project of projects) {
        items.push({ kind: "project.updated", sequence: this.next(), project });
      }
    }
    const touched = new Set();
    for (const id of this.dirty) if (id) touched.add(this.threadIdOf(id));
    this.dirty.clear();
    for (const threadId of touched) {
      const known = this.rows.get(threadId);
      const row = this.build(threadId);
      if (row === null) {
        if (known === undefined) continue;
        this.rows.delete(threadId);
        items.push({
          kind: "thread.removed",
          sequence: this.next(),
          location: "active",
          threadId
        });
        continue;
      }
      this.rows.set(threadId, row);
      if (known?.shellKey === row.shellKey) continue;
      items.push({
        kind: "thread.updated",
        sequence: this.next(),
        location: "active",
        thread: row.shell
      });
    }
    for (const stream of this.shellStreams) stream.send(items);
    for (const stream of this.threadStreams) {
      if (touched.has(stream.threadId)) this.feed(stream);
    }
  }

  feed(stream) {
    const row = this.rows.get(stream.threadId);
    if (row === undefined) return;
    const next = projectionOf(row.facts, row.transcript);
    const changes = stream.sent === null ? null : changesBetween(stream.sent, next);
    stream.sent = next;
    if (changes === null) {
      stream.send([
        {
          kind: "snapshot",
          snapshotSequence: this.next(),
          projection: next,
          historyCursor: null,
          hasMoreHistory: false,
          latestLocalTurnOrdinal: null
        }
      ]);
      return;
    }
    const occurredAt = new Date(this.now()).toISOString();
    stream.send(
      changes.map(({ type, payload }) => {
        const sequence = this.next();
        return {
          kind: "event",
          sequence,
          event: {
            id: `event-${sequence}`,
            threadId: stream.threadId,
            occurredAt,
            type,
            payload
          }
        };
      })
    );
  }

  build(threadId) {
    const birth = this.births.get(threadId);
    const seatId = birth === undefined ? threadId : birth.seatId;
    const seat = seatId === undefined ? undefined : this.device.seats.get(seatId);
    if (seat === undefined && birth === undefined) return null;
    const replica = seatId === undefined ? undefined : this.device.replica.get(seatId);
    if (seatId !== undefined && replica !== undefined) this.absorb(seatId, replica.events);
    const transcript = buildTranscript({
      threadId,
      seatId: seatId ?? threadId,
      online: seat === undefined ? birth?.error === undefined : seat.online === true,
      closed: Number(seat?.closedAt ?? 0) > 0,
      now: this.now(),
      events: [...(this.events.get(seatId ?? "")?.values() ?? [])],
      intents: replica?.intents ?? [],
      birth,
      phrase: this.phrase
    });
    const facts = {
      threadId,
      projectId: seat === undefined ? birth?.projectId ?? LOCAL_PROJECT : this.projectOf(seat),
      title: (replica?.title || birth?.title || seatId || "").trim() || this.phrase("Untitled chat"),
      closedAt: Number(seat?.closedAt ?? 0),
      visitedAt: this.marks.get(threadId)?.visitedAt ?? 0,
      selection: seat === undefined && birth !== undefined ? birth.selection : this.book.selectionOf(transcript.selection)
    };
    const shell = shellOf(facts, transcript);
    return { facts, transcript, shell, shellKey: JSON.stringify(shell) };
  }

  absorb(seatId, fresh) {
    const held = this.events.get(seatId) ?? new Map();
    for (const event of fresh) held.set(event.seq, event);
    if (held.size > EVENTS_HELD) {
      for (const seq of [...held.keys()].toSorted((a, b) => a - b).slice(0, held.size - EVENTS_HELD)) {
        held.delete(seq);
      }
    }
    this.events.set(seatId, held);
  }

  projection(threadId) {
    const row = this.rows.get(threadId) ?? this.build(threadId);
    if (row === null) throw this.refuse("This chat is no longer in the Hive.");
    return projectionOf(row.facts, row.transcript);
  }

  projectOf(seat) {
    return seat.runnerKind === "pod" ? CLOUD_PROJECT : LOCAL_PROJECT;
  }

  projects() {
    const mine = this.device.people.filter((one) => one.person === this.device.person);
    const macs = mine.filter((one) => one.kind === "mac").map((one) => one.name.trim());
    const at = new Date(0).toISOString();
    const project = (id, title, workspaceRoot) => ({
      id,
      title,
      hasCustomTitle: true,
      workspaceRoot,
      repositoryIdentity: null,
      defaultModelSelection: null,
      scripts: [],
      createdAt: at,
      updatedAt: at
    });
    return [
      project(LOCAL_PROJECT, macs.filter(Boolean).join(" + ") || this.phrase("Computer"), "/computer"),
      project(CLOUD_PROJECT, this.phrase("Cloud"), "/cloud")
    ];
  }

  shellSnapshot() {
    return {
      schemaVersion: 1,
      snapshotSequence: this.sequence,
      projects: this.projects(),
      threads: [...this.rows.values()].map((row) => row.shell),
      archivedThreads: []
    };
  }

  seatIdOf(threadId) {
    const birth = this.births.get(threadId);
    if (birth !== undefined) {
      return birth.seatId !== undefined && this.device.seats.has(birth.seatId) ? birth.seatId : null;
    }
    return this.device.seats.has(threadId) ? threadId : null;
  }

  seatOf(threadId) {
    const seat = this.seatIdOf(threadId);
    if (seat !== null) return seat;
    throw this.refuse(this.births.has(threadId) ? "The chat is still opening on the computer." : "This chat is no longer in the Hive.");
  }

  threadIdOf(seatId) {
    for (const birth of this.births.values()) if (birth.seatId === seatId) return birth.threadId;
    return seatId;
  }

  next() {
    this.sequence = Math.max(this.sequence + 1, this.now() * 10);
    return this.sequence;
  }

  restore() {
    this.restored ??= (async () => {
      const [births, marks, providers] = await Promise.all([
        this.store.get("births"),
        this.store.get("marks"),
        this.store.get("providers")
      ]);
      for (const birth of births ?? []) this.births.set(birth.threadId, this.pickUp(birth));
      for (const [id, mark] of Object.entries(marks ?? {})) this.marks.set(id, mark);
      if (providers) this.book.take(providers);
      this.touchAll();
      this.flush();
    })();
    return this.restored;
  }

  pickUp(birth) {
    if (birth.seatId || birth.error) return birth;
    this.device.births.set(birth.id, { id: birth.id, to: "", mission: null, at: birth.at, answer: null });
    return this.now() - birth.at > BIRTH_TIMEOUT_MS ? { ...birth, error: this.phrase("the computer did not answer in time") } : birth;
  }

  loadProviders() {
    if (this.providersJob !== null) return this.providersJob;
    if (this.now() - this.providersAt < PROVIDERS_FRESH_MS) return Promise.resolve();
    const mac = this.device.people.find(
      (one) => one.person === this.device.person && one.kind === "mac" && one.online && one.agreer
    );
    if (mac === undefined) return Promise.resolve();
    this.providersJob = this.askProviders(mac)
      .catch((wrong) => this.log(`remote app: providers: ${wrong.message}`))
      .finally(() => { this.providersJob = null; });
    return this.providersJob;
  }

  async askProviders(mac) {
    const said = await this.device.ask(mac.fingerprint, "providers", {}, { timeoutMs: PROVIDERS_TIMEOUT_MS });
    this.providersAt = this.now();
    this.book.take(said);
    await this.store.set("providers", said);
    for (const stream of this.configStreams) stream.send([this.configEvent()]);
    this.touchAll();
  }

  configEvent() {
    return { version: 1, type: "snapshot", config: this.config() };
  }

  config() {
    const commands = [...this.rows.values()].reduce(
      (best, row) => row.transcript.commands.length > best.length ? row.transcript.commands : best,
      []
    );
    const base = configOf(this.descriptor);
    return {
      ...base,
      providers: this.book.wire(new Date(this.providersAt).toISOString(), commands, this.phrase),
      settings: { ...base.settings, providerInstances: this.book.enabled() },
      serverTime: new Date(this.now()).toISOString()
    };
  }
}
