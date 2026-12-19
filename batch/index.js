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
console.log("Batch model", model);
const openai = new OpenAI();

async function submit(requests) {
  const input = requests.map((row) => JSON.stringify(row)).join("\n") + "\n";
  const file = await openai.files.create({
    file: await toFile(Buffer.from(input), "requests.jsonl"),
    purpose: "batch",
  });
  console.log("Input file", file.id);
  const batch = await openai.batches.create({
    input_file_id: file.id,
    endpoint,
    completion_window: "24h",
  }, { maxRetries: 0 });
  console.log("Batch created", batch.id);
  return batch;
}

// Use the first real request to check Batch access and keep its result.
let trial = await submit(rows.slice(0, 1));
let delay = 120_000;
while (["validating", "in_progress", "finalizing"].includes(trial.status)) {
  await new Promise((resolve) => setTimeout(resolve, delay));
  delay = Math.min(2 * delay, 15 * 60_000);
  trial = await openai.batches.retrieve(trial.id);
}

console.log("First batch", trial.id, trial.status);
console.log("Output file", trial.output_file_id, "Error file", trial.error_file_id);
if (trial.status !== "completed" || !trial.output_file_id) {
  throw new Error("Check the first batch before submitting the remaining requests.");
}

const output = await openai.files.content(trial.output_file_id);
const result = JSON.parse(await output.text());
const choice = result.response?.body?.choices?.[0];
if (
  result.custom_id !== rows[0].custom_id ||
  result.error ||
  result.response?.status_code !== 200 ||
  choice?.finish_reason !== "stop" ||
  choice.message?.refusal ||
  !choice.message?.content?.trim()
) {
  throw new Error("The first request did not return a complete answer. Check its result.");
}

if (rows.length > 1) {
  const rest = await submit(rows.slice(1));
  console.log("Keep results from both batches", trial.id, rest.id);
}
