import { createReadStream } from "node:fs";
import OpenAI from "openai";

const openai = new OpenAI();
const file = await openai.files.create({
  file: createReadStream(new URL("./requests.jsonl", import.meta.url)),
  purpose: "batch",
});

console.log(`Uploaded input file ${file.id}`);

try {
  // The server may have created the batch even if the response was lost.
  const batch = await openai.batches.create(
    {
      input_file_id: file.id,
      endpoint: "/v1/responses",
      completion_window: "24h",
    },
    { maxRetries: 0 },
  );

  console.log(`Created batch ${batch.id}. Processing can take up to 24 hours.`);
  console.log(`Check results with node batch/retrieve_results.js ${batch.id}`);
} catch (error) {
  console.error(
    `Check https://platform.openai.com/batches for input_file_id ${file.id} before resubmitting.`,
  );
  throw error;
}
