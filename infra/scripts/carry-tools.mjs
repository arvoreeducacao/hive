import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { takeNewest } from "./bump-tools.mjs";
import { fetchTools, LOCK, proveTools } from "./fetch-tools.mjs";

async function fetchAndProve() {
  const { out, tools } = await fetchTools();
  return { tools, said: proveTools({ out }) };
}

const takeUnread = ({ file }) => takeNewest({ file, check: async () => {} });

export async function carryTools({ file = LOCK, take = takeUnread, carry = fetchAndProve, warn = (text) => console.log(`::warning::${text}`) } = {}) {
  const held = readFileSync(file, "utf8");
  let changes = [];
  try {
    changes = await take({ file });
  } catch (wrong) {
    warn(`could not look for newer tools, so this build takes the ones in the lock: ${wrong.message}`);
  }
  try {
    return { changes, ...(await carry()) };
  } catch (wrong) {
    if (!changes.length) throw wrong;
    warn(`the newest tools did not pass (${changes.join(", ")}), so this build takes the ones in the lock: ${wrong.message}`);
    writeFileSync(file, held);
    return { changes: [], ...(await carry()) };
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { changes, tools, said } = await carryTools();
  console.log(changes.length ? `newer than the lock: ${changes.join(", ")}` : "the lock has the newest ones that settled");
  console.log(tools.join(", "));
  console.log(JSON.stringify(said));
}
