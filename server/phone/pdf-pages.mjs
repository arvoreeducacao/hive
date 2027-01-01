export const PDF_ENGINE = "/phone/pdf-6.5.438.min.mjs";
export const PDF_WORKER = "/phone/pdf-6.5.438.worker.min.mjs";
const SHARPEST = 3;
const CANVAS_AREA = 16777216;

export function inkScale({ width, height, shown, ratio }) {
  const wanted = (shown / width) * Math.min(Math.max(ratio, 1), SHARPEST);
  return Math.min(wanted, Math.sqrt(CANVAS_AREA / (width * height)));
}

let engine = null;

function pdfEngine() {
  engine ||= import(PDF_ENGINE).then((pdf) => {
    pdf.GlobalWorkerOptions.workerSrc = PDF_WORKER;
    return pdf;
  }).catch((wrong) => { engine = null; throw wrong; });
  return engine;
}

export async function pdfInto(stage, { data, scroller, pageName, still = () => true }) {
  const pdf = await pdfEngine();
  const loading = pdf.getDocument({ data, useWasm: false, useWorkerFetch: false });
  const drawn = new Map();
  let watch = null;

  function close() {
    watch?.disconnect();
    for (const job of drawn.values()) job.task?.cancel();
    drawn.clear();
    loading.destroy();
  }

  async function draw(doc, el) {
    const job = { task: null };
    drawn.set(el, job);
    const page = await doc.getPage(Number(el.dataset.n));
    if (drawn.get(el) !== job) return;
    const { width, height } = page.getViewport({ scale: 1 });
    el.style.aspectRatio = `${width} / ${height}`;
    const viewport = page.getViewport({ scale: inkScale({ width, height, shown: el.clientWidth, ratio: globalThis.devicePixelRatio || 1 }) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    job.task = page.render({ canvas, viewport });
    await job.task.promise;
    if (drawn.get(el) === job) el.replaceChildren(canvas);
  }

  function clear(el) {
    const job = drawn.get(el);
    if (!job) return;
    drawn.delete(el);
    job.task?.cancel();
    for (const canvas of el.querySelectorAll("canvas")) { canvas.width = 0; canvas.height = 0; }
    el.replaceChildren();
  }

  try {
    const doc = await loading.promise;
    const { width, height } = (await doc.getPage(1)).getViewport({ scale: 1 });
    if (!still()) { close(); return null; }
    const pages = Array.from({ length: doc.numPages }, (_, at) => {
      const el = document.createElement("div");
      el.className = "pdfpage";
      el.dataset.n = String(at + 1);
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", pageName(at + 1, doc.numPages));
      el.style.aspectRatio = `${width} / ${height}`;
      return el;
    });
    const paint = (el) => draw(doc, el).catch(() => { drawn.delete(el); });
    watch = new IntersectionObserver((seen) => {
      for (const one of seen) {
        if (!one.isIntersecting) clear(one.target);
        else if (!drawn.has(one.target)) paint(one.target);
      }
    }, { root: scroller, rootMargin: "100% 0px" });
    stage.replaceChildren(...pages);
    for (const el of pages) watch.observe(el);
    return {
      pages: doc.numPages,
      close,
      redraw() { for (const el of [...drawn.keys()]) paint(el); }
    };
  } catch (wrong) { close(); throw wrong; }
}
