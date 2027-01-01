import { execFile } from "node:child_process";
import { hostname } from "node:os";
import { machineName } from "./team.mjs";

const ASK_MS = 3000;
const ADDRESS = /^\d{1,3}(\.\d{1,3}){3}$/;

export function createComputerName({ platform = process.platform, run = execFile, host = hostname } = {}) {
  let given = "";
  if (platform === "darwin") run("/usr/sbin/scutil", ["--get", "ComputerName"], { timeout: ASK_MS }, (wrong, said) => { if (!wrong) given = machineName(String(said || "").trim()); });
  return (named = "") => {
    const onTheNet = String(host() || "").replace(/\.local$/i, "");
    return machineName(named) || given || (ADDRESS.test(onTheNet) ? "" : machineName(onTheNet)) || (platform === "darwin" ? "Mac" : "computer");
  };
}
