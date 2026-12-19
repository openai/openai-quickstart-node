import { readFile } from "node:fs/promises";
import OpenAI, { toFile } from "openai";
import { selectChatModel } from "../chat_completions/model.js";

const jsonl = await readFile("batch/requests.jsonl", "utf8");
const rows = jsonl.trim().split("\n").map((line) => JSON.parse(line));
const pin = rows[0].body.model;
const model = selectChatModel(pin);
const endpoint = "/v1/chat/completions";

if (pin !== "gpt-4o-mini" && pin !== model) {
  throw new Error("OPENAI_CHAT_MODEL conflicts with the model in your JSONL file.");
}
const ids = new Set();
for (const row of rows) {
  if (row.body.model !== pin || row.url !== endpoint || !row.custom_id || ids.has(row.custom_id)) {
    throw new Error("Use one Chat Completions model and a unique custom_id for each row.");
  }
  ids.add(row.custom_id);
  row.body.model = model;
}
console.log(`Submitting ${rows.length} requests for ${model} at Batch rates in one 24h window.`);
const openai = new OpenAI();
const input = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
const file = await openai.files.create({
  file: await toFile(Buffer.from(input), "requests.jsonl"),
  purpose: "batch",
});
console.log("Input file", file.id);

// Batch validates model access before processing these requests.
const batch = await openai.batches.create({
  input_file_id: file.id,
  endpoint,
  completion_window: "24h",
}, { maxRetries: 0 }).catch((error) => {
  console.error(`If the response was lost, check existing batches for input_file_id ${file.id} before resubmitting.`);
  throw error;
});
console.log("Batch", batch.id, batch.status);
console.log("Check validation errors and request counts. Match output and error rows by custom_id.");
console.log("https://platform.openai.com/batches");
if (["failed", "expired", "cancelled"].includes(batch.status)) {
  process.exitCode = 1;
}
