import { syncBuiltinESMExports } from "node:module";
import timers from "node:timers/promises";

// Let the local server record the poll delay in order with the SDK requests.
const { setTimeout } = timers;
timers.setTimeout = async (ms, ...args) => {
  if (ms !== 30_000) return setTimeout(ms, ...args);
  const url = new URL(`/test/delay/${ms}`, process.env.OPENAI_BASE_URL);
  await fetch(url, { method: "POST" });
};
syncBuiltinESMExports();
