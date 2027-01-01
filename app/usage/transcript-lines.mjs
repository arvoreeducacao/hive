import { readChat } from "../lib/chat-fold.mjs";

export async function eachLine(path, take) {
  let rest = "";
  for await (const chunk of readChat(path, { encoding: "latin1" })) {
    let from = 0;
    for (let end = chunk.indexOf("\n"); end !== -1; end = chunk.indexOf("\n", from)) {
      take(from === 0 && rest ? rest + chunk.slice(0, end) : chunk.slice(from, end));
      if (from === 0) rest = "";
      from = end + 1;
    }
    rest += chunk.slice(from);
  }
  if (rest) take(rest);
}

export const asUtf8 = (text) => Buffer.from(String(text), "latin1").toString("utf8");
