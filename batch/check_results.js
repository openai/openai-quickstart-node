import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import OpenAI from "openai";

const batchId = process.argv[2]?.trim();
if (!/^batch_[\w-]+$/.test(batchId) || process.argv.length !== 3) {
  console.error("Usage: node batch/check_results.js <batch-id>");
  process.exit(1);
}

const openai = new OpenAI();

// Keep identifiers and outcomes in memory, not prompts or generated content.
async function* rows(fileId) {
  const file = await openai.files.content(fileId);
  const input = Readable.fromWeb(file.body);
  try {
    for await (const line of createInterface({ input, crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        throw new Error("Invalid JSON in batch file.");
      }
      if (typeof row?.custom_id !== "string" || !row.custom_id) {
        throw new Error("Missing custom_id in batch file.");
      }
      yield row;
    }
  } finally {
    input.destroy();
  }
}

const batch = await openai.batches.retrieve(batchId);
if (!["completed", "expired", "cancelled"].includes(batch.status)) {
  console.error(
    `Batch is ${batch.status}. Check its status before reconciling results.`,
  );
  process.exit(1);
}

// A Map keeps the original request order even when outputs arrive out of order.
const results = new Map();
for await (const { custom_id } of rows(batch.input_file_id)) {
  if (results.has(custom_id)) throw new Error("Duplicate input custom_id.");
  results.set(custom_id, null);
}

if (
  !results.size ||
  (batch.request_counts && results.size !== batch.request_counts.total)
) {
  throw new Error("The input file does not match the batch request count.");
}

for (const fileId of [batch.output_file_id, batch.error_file_id]) {
  if (!fileId) continue;
  for await (const { custom_id, response, error } of rows(fileId)) {
    if (results.get(custom_id) !== null) {
      throw new Error("Unknown or repeated result custom_id.");
    }
    if (
      error ||
      fileId === batch.error_file_id ||
      response?.status_code !== 200
    ) {
      results.set(custom_id, { status: "failed", error_code: error?.code });
    } else {
      results.set(custom_id, { status: response.body?.status ?? "unknown" });
    }
  }
}

for (const [custom_id, result] of results) {
  console.log(
    JSON.stringify({ custom_id, ...(result ?? { status: "missing" }) }),
  );
  if (result?.status !== "completed") process.exitCode = 1;
}
