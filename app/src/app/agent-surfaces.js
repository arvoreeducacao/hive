import { esc, phrase, st } from "./core.js";
import { registerChatControl } from "./chat-bar.js";
import { PHONE_NAMES, deviceSaid, drivenTab, drivingNow, openCockpit, startDevice, stopDeviceFrames, tabOfSeatDriving, webOfSeat } from "./chat-and-panes.js";
import { lucide } from "./lucide.js";
import { DEVICE_ID, WEB_ID, registerSurface, sidePanelHoldsDevice, sidePanelHoldsWeb, toggleSurface } from "./side-panel.js";

const seatOf = (name) => (st.data?.sessions || []).find((one) => one.name === name) || null;

function shortHost(url) {
  const raw = String(url || "");
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    return parsed.host || decodeURIComponent(parsed.pathname).split("/").filter(Boolean).pop() || raw;
  } catch {
    return raw.replace(/^https?:\/\//, "").split("/")[0] || raw;
  }
}

function deviceLabelOf(d) {
  return d?.avd || d?.serial || PHONE_NAMES[d?.platform] || phrase("Device");
}

function browserInfoOf(name) {
  const web = webOfSeat.get(name);
  const openCount = web?.tabs.filter((t) => t.url).length || 0;
  const busy = drivingNow(name);
  const driven = !!drivenTab.get(name);
  const tab = tabOfSeatDriving(name) || web?.tabs[web.active] || web?.tabs.find((t) => t.url) || null;
  if (!openCount && !busy) return null;
  const host = shortHost(tab?.url) || phrase("Browser");
  const status = busy ? "busy" : web?.asleep ? "off" : driven ? "live" : "open";
  return { host, url: tab?.url || "", openCount, busy, asleep: !!web?.asleep, driven, status };
}

function activeSurfacesOf(s) {
  if (!s) return [];
  const items = [];
  if (s.device) {
    const d = s.device;
    const label = deviceLabelOf(d);
    const status = d.busy ? "busy" : d.booted ? "live" : "off";
    const on = sidePanelHoldsDevice(s.name) || st.deviceChat === s.name;
    const detail = deviceSaid(d) || label;
    const title = d.busy
      ? phrase("Agent is using {what} — click to view", { what: detail })
      : phrase("Device on this chat: {what} — click to view", { what: detail });
    items.push({ id: DEVICE_ID, icon: "smartphone", label, status, on, title });
  }
  const web = browserInfoOf(s.name);
  if (web) {
    const on = sidePanelHoldsWeb(s.name) || st.webChat === s.name;
    const what = web.url || web.host;
    const title = web.busy
      ? phrase("Agent is using the browser ({what}) — click to view", { what })
      : phrase("Browser open on this chat ({what}) — click to view", { what });
    items.push({ id: WEB_ID, icon: "globe", label: web.host, status: web.status, on, title });
  }
  const canopyTabs = s.canopy?.tabs || [];
  if (canopyTabs.length) {
    const label = canopyTabs.length === 1 ? (shortHost(canopyTabs[0].url) || phrase("Browser")) : phrase("{n} tabs", { n: canopyTabs.length });
    items.push({
      id: "canopy",
      icon: "globe",
      label,
      status: "live",
      on: st.cockChat === s.name,
      title: phrase("Canopy browser on this chat — click to view")
    });
  }
  return items;
}

function agentSurfacesHtml(name) {
  const s = seatOf(name);
  const items = activeSurfacesOf(s);
  if (!items.length) return "";
  const buttons = items.map((item) => `<button type="button" class="cb-surf${item.on ? " on" : ""} is-${esc(item.status)}" data-act="agent-surface" data-surface="${esc(item.id)}" aria-pressed="${item.on}" title="${esc(item.title)}"><i class="cb-dot" aria-hidden="true"></i>${lucide(item.icon)}<span class="cb-surf-l">${esc(item.label)}</span></button>`).join("");
  return `<span class="cb-using" role="group" aria-label="${esc(phrase("Active surfaces"))}">${buttons}</span>`;
}

registerChatControl({
  id: "agent-surfaces",
  order: 2,
  html: agentSurfacesHtml,
  act: (act, name, hit) => {
    if (act !== "agent-surface") return false;
    const surface = hit.dataset.surface;
    if (surface === "canopy") {
      openCockpit(name);
      return true;
    }
    return toggleSurface(surface, name) || true;
  }
});

registerSurface({
  id: DEVICE_ID,
  tabLabel: (s) => {
    const d = s?.device;
    if (!d) return null;
    const label = deviceLabelOf(d);
    const status = d.busy ? "busy" : d.booted ? "live" : "";
    return { label, title: deviceSaid(d) || label, status };
  },
  launcherMeta: (s) => {
    const d = s?.device;
    if (!d) return null;
    const name = deviceLabelOf(d);
    const status = d.busy ? "busy" : d.booted ? "live" : "off";
    const text = d.busy
      ? phrase("In use · {what}", { what: name })
      : `${name} · ${d.booted ? phrase("live") : phrase("off")}`;
    return { text, status };
  },
  onOpen: (s) => {
    if (!s || s.device) return false;
    startDevice(s.name);
    return true;
  },
  onRelease: () => {
    stopDeviceFrames();
  }
});

registerSurface({
  id: WEB_ID,
  launcherMeta: (s) => {
    if (!s) return null;
    const web = browserInfoOf(s.name);
    if (!web) return null;
    const text = web.busy
      ? phrase("In use · {what}", { what: web.host })
      : web.asleep
        ? `${web.host} · ${phrase("asleep")}`
        : web.host;
    return { text, status: web.status };
  }
});

export { activeSurfacesOf, agentSurfacesHtml, browserInfoOf, deviceLabelOf, shortHost };
