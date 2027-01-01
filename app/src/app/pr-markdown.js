import { renderMarkdown } from "./core.js";

const CODE = /(^[ \t]*(([`~])\3{2,})[^\n]*(?:\n(?![ \t]*\2\3*[ \t]*$)[^\n]*)*(?:\n[^\n]*)?|`[^`\n]+`)/gm;

const HELD = /\ue000(\d+)\ue001/g;

const oneLine = (text) => text.replace(/\s+/g, " ").trim();

const ENTITIES = { nbsp: " ", lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" };

const attribute = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find((one) => one !== undefined) || "";

const wrapped = (mark) => (whole, tag, inner) => (inner.trim() ? `${mark}${oneLine(inner)}${mark}` : "");

const GITHUB_HTML = [
  [/<!--[\s\S]*?(?:-->|(?![\s\S]))/g, ""],
  [/&(?:#8203|#x200b|ZeroWidthSpace);|\u200b/gi, ""],
  [/[ \t]*<summary(?:\s[^>]*)?>([\s\S]*?)<\/summary>[ \t]*/gi, (whole, inner) => `\n<summary>${oneLine(inner)}</summary>\n`],
  [/<img\s[^>]*>/gi, (tag) => (/^https?:/i.test(attribute(tag, "src")) ? `![${oneLine(attribute(tag, "alt"))}](${attribute(tag, "src")})` : "")],
  [/<a\s[^>]*>([\s\S]*?)<\/a>/gi, (tag, inner) => (/^https?:/i.test(attribute(tag, "href")) ? `[${oneLine(inner).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1") || attribute(tag, "href")}](${attribute(tag, "href")})` : inner)],
  [/<(b|strong)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, wrapped("**")],
  [/<(i|em)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, wrapped("*")],
  [/<(code|kbd)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, wrapped("`")],
  [/<h([1-6])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi, (whole, depth, inner) => `\n${"#".repeat(Number(depth))} ${oneLine(inner)}\n`],
  [/^([ \t]*\|.*)$/gm, (row) => row.replace(/<br\s*\/?>/gi, " ")],
  [/<br\s*\/?>/gi, "\n"],
  [/<\/?(?:sub|sup|p|div|span|picture|source|blockquote|center|small|u|ins)(?:\s[^>]*)?>/gi, ""],
  [/&(nbsp|lt|gt|quot|#39|amp);/g, (whole, name) => ENTITIES[name]]
];

function plainMarkdown(text) {
  const held = [];
  const kept = String(text || "").replace(/\r\n/g, "\n").replace(CODE, (code) => `\ue000${held.push(code) - 1}\ue001`);
  return GITHUB_HTML.reduce((said, [tag, as]) => said.replace(tag, as), kept).replace(HELD, (mark, at) => held[Number(at)] ?? "");
}

const prMarkdown = (text) => renderMarkdown(plainMarkdown(text));

const READ = ".pr-about, .pr-talk";

function keepReading(host, place, paint) {
  const was = host.dataset.reading === place ? host.querySelector(READ) : null;
  const top = was?.scrollTop || 0;
  const open = was ? [...was.querySelectorAll("details")].map((one) => one.open) : [];
  paint();
  host.dataset.reading = place;
  const now = was && host.querySelector(READ);
  if (!now) return;
  [...now.querySelectorAll("details")].slice(0, open.length).forEach((one, at) => { one.open = open[at]; });
  now.scrollTop = top;
}

export { keepReading, plainMarkdown, prMarkdown };
