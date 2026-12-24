import { createReadStream } from "node:fs";
import OpenAI from "openai";

const openai = new OpenAI();
const file = await openai.files.create({
  file: createReadStream(new URL("./requests.jsonl", import.meta.url)),
  purpose: "batch",
});

const batch = await openai.batches.create({
  input_file_id: file.id,
  endpoint: "/v1/responses",
  completion_window: "24h",
});

console.log(`Created batch ${batch.id}. Processing can take up to 24 hours.`);
console.log(`Check results with node batch/retrieve_results.js ${batch.id}`);
