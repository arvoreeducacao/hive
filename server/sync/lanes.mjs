import { Duplex, pipeline } from "node:stream";

export const LANE_ROOM = 512 * 1024;
export const PIECE = 64 * 1024;
export const PAY_FLOOR = 128 * 1024;
export const LANES_CEILING = 256;
const HEAD = 5;
const OPEN = 1;
const DATA = 2;
const END = 3;
const GONE = 4;
const ROOM = 5;

const quiet = () => {};

class Lane extends Duplex {
  constructor(desk, id) {
    super({ allowHalfOpen: true, readableHighWaterMark: PIECE * 2, writableHighWaterMark: PIECE * 2 });
    this.desk = desk;
    this.id = id;
    this.room = LANE_ROOM;
    this.lent = LANE_ROOM;
    this.owed = 0;
    this.held = null;
    this.saidEnd = false;
    this.heardEnd = false;
    this.on("error", quiet);
  }

  _write(chunk, _encoding, done) {
    this.held = { chunk, done };
    this.pour();
  }

  _final(done) {
    this.saidEnd = true;
    this.desk.say(END, this.id);
    done();
  }

  _read() { this.pay(); }

  _destroy(wrong, done) {
    this.desk.leave(this);
    const held = this.held;
    this.held = null;
    held?.done(wrong || new Error("the lane closed"));
    done(wrong);
  }

  pour() {
    while (this.held && this.room > 0) {
      const { chunk, done } = this.held;
      const size = Math.min(this.room, PIECE, chunk.length);
      this.room -= size;
      this.desk.say(DATA, this.id, chunk.subarray(0, size));
      if (size === chunk.length) {
        this.held = null;
        done();
      } else this.held = { chunk: chunk.subarray(size), done };
    }
  }

  hear(piece) {
    this.lent -= piece.length;
    if (this.lent < 0 || this.heardEnd) return false;
    this.owed += piece.length;
    if (this.push(piece)) this.pay();
    return true;
  }

  hearEnd() {
    this.heardEnd = true;
    this.push(null);
  }

  hearGone() {
    if (!this.heardEnd) return void this.destroy();
    this.room = Infinity;
    this.pour();
  }

  pay() {
    if (this.owed < PAY_FLOOR || this.destroyed) return;
    const back = Buffer.alloc(4);
    back.writeUInt32BE(this.owed);
    this.lent += this.owed;
    this.owed = 0;
    this.desk.say(ROOM, this.id, back);
  }
}

export function createLanes({ send, onLane = null, onWrong = quiet }) {
  const lanes = new Map();
  let nextId = 1;
  let closed = false;

  const desk = {
    say(kind, id, body = null) {
      if (closed) return;
      const head = Buffer.alloc(HEAD);
      head.writeUInt8(kind);
      head.writeUInt32BE(id, 1);
      send(body ? Buffer.concat([head, body]) : head);
    },
    leave(lane) {
      if (lanes.get(lane.id) !== lane) return;
      lanes.delete(lane.id);
      if (!lane.saidEnd || !lane.heardEnd) desk.say(GONE, lane.id);
    }
  };

  function close(why = "the link closed") {
    if (closed) return;
    closed = true;
    for (const lane of [...lanes.values()]) lane.destroy(new Error(why));
    lanes.clear();
  }

  const broken = (why) => { close(why); onWrong(why); };

  return {
    get size() { return lanes.size; },
    close,

    open() {
      if (closed) throw new Error("the link closed");
      if (lanes.size >= LANES_CEILING) throw new Error("the link has no room for one more connection");
      const lane = new Lane(desk, nextId);
      nextId += 1;
      lanes.set(lane.id, lane);
      desk.say(OPEN, lane.id);
      return lane;
    },

    take(piece) {
      if (closed) return;
      if (piece.length < HEAD) return broken("a piece of the link came broken");
      const kind = piece.readUInt8(0);
      const id = piece.readUInt32BE(1);
      const body = piece.subarray(HEAD);
      if (kind === OPEN) {
        if (!onLane || lanes.has(id)) return broken("the other side opened a connection it may not open");
        const lane = new Lane(desk, id);
        lanes.set(id, lane);
        if (lanes.size > LANES_CEILING) return void lane.destroy();
        onLane(lane);
        return;
      }
      const lane = lanes.get(id);
      if (!lane) return;
      if (kind === DATA) { if (!lane.hear(body)) broken("the other side sent more than it was given room for"); return; }
      if (kind === END) return void lane.hearEnd();
      if (kind === GONE) { lanes.delete(id); lane.hearGone(); return; }
      if (kind === ROOM && body.length === 4) { lane.room += body.readUInt32BE(0); lane.pour(); return; }
      broken("a piece of the link came broken");
    }
  };
}

export function joinEnds(one, other) {
  pipeline(one, other, quiet);
  pipeline(other, one, quiet);
}
