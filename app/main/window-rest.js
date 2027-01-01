const REST_EVERY_MS = 10 * 60 * 1000;

const mb = (bytes) => Math.round((bytes || 0) / 1048576);

async function restPage(contents) {
  if (contents.isDestroyed() || contents.debugger.isAttached()) return null;
  const desk = contents.debugger;
  desk.attach("1.3");
  try {
    const before = await desk.sendCommand("Runtime.getHeapUsage");
    await desk.sendCommand("HeapProfiler.collectGarbage");
    const after = await desk.sendCommand("Runtime.getHeapUsage");
    return { held: mb(before.totalSize), kept: mb(after.totalSize), used: mb(after.usedSize) };
  } finally {
    try { desk.detach(); } catch {}
  }
}

function createWindowRest({ windows, unwatched, say = console.log, every = setInterval, halt = clearInterval }) {
  let resting = false;
  const rest = async () => {
    if (resting) return;
    resting = true;
    try {
      for (const win of windows()) {
        if (!unwatched()) return;
        if (win.isDestroyed()) continue;
        const said = await restPage(win.webContents).catch(() => null);
        if (said) say(`hive: a window rested, ${said.held} MB to ${said.kept} MB, ${said.used} MB in use`);
      }
    } finally { resting = false; }
  };
  const timer = every(() => { if (unwatched()) void rest(); }, REST_EVERY_MS);
  return { rest, stop: () => halt(timer) };
}

module.exports = { REST_EVERY_MS, createWindowRest, restPage };
