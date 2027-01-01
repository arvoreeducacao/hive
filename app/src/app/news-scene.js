const TAGS = new Set(["style", "div", "span", "p", "b", "i", "u", "em", "small", "strong", "ul", "li", "img", "svg", "g", "path", "circle", "rect", "line", "ellipse", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop"]);
const ATTRIBUTES = new Set(["class", "style", "alt", "viewbox", "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "points", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity", "transform", "offset", "stop-color", "id"]);

const BASE = ":host{display:block;position:absolute;inset:0}*,*::before,*::after{box-sizing:border-box;margin:0}.stage{position:relative;display:grid;place-items:center;width:100%;height:100%;overflow:hidden;font:400 13px/1.5 var(--sans,Figtree,system-ui,sans-serif);--dot:#F05A35;--ok:#5DBB80;--sun:#EBBE80;--clay:#D48D3D;--mist:#7FA3B3;--paper:#F4F2EE;--pen:#1D1A16;--out:cubic-bezier(.2,.8,.2,1);--spring:cubic-bezier(.3,1.35,.45,1)}.still *,.still *::before,.still *::after{animation-play-state:paused!important;animation-delay:-4.6s!important}";

const isPicture = (el, name, value) => name === "src" && el.localName === "img" && /^data:image\//i.test(value);

function onlyDrawing(root) {
  for (const el of [...root.querySelectorAll("*")]) {
    if (!TAGS.has(el.localName.toLowerCase())) { el.remove(); continue; }
    for (const { name, value } of [...el.attributes]) {
      if (!ATTRIBUTES.has(name.toLowerCase()) && !isPicture(el, name, value)) el.removeAttribute(name);
    }
  }
  return root;
}

function drawScene(host, drawing, still = false) {
  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  const held = document.createElement("template");
  held.innerHTML = drawing;
  const stage = document.createElement("div");
  stage.className = still ? "stage still" : "stage";
  stage.append(onlyDrawing(held.content));
  const base = document.createElement("style");
  base.textContent = BASE;
  root.replaceChildren(base, stage);
  return root;
}

export { drawScene, onlyDrawing };
