import { createSignal } from "solid-js";
import { cellOn } from "./app/cell-on.js";

const worn = () => !!globalThis.document?.body && cellOn();

const [cellLook, setCellLook] = createSignal(worn());

globalThis.document?.addEventListener("hive:look", () => setCellLook(worn()));

export { cellLook };
