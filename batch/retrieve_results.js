import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import OpenAI from "openai";

const batchId = process.argv[2]?.trim();
const flag = process.argv[3];
if (
  !/^batch_[\w-]+$/.test(batchId) ||
  (flag !== undefined && flag !== "--wait") ||
  process.argv.length > 4
) {
  console.error("Usage: node batch/retrieve_results.js <batch-id> [--wait]");
  process.exit(1);
}

const openai = new OpenAI();
const wait = flag === "--wait";
const deadline = Date.now() + 20 * 60 * 1000;
const pending = ["validating", "in_progress", "finalizing", "cancelling"];

let batch = await openai.batches.retrieve(batchId);
while (
  wait &&
  pending.includes(batch.status) &&
  Date.now() + 30_000 <= deadline
) {
  console.error(`Batch is ${batch.status}. Checking again in 30 seconds.`);
  await delay(30_000);
  batch = await openai.batches.retrieve(batchId);
}

if (pending.includes(batch.status)) {
  console.error(
    `Batch is ${batch.status}. Check again with node batch/retrieve_results.js ${batchId}`,
  );
  if (wait) {
    console.error(
      "Stopped waiting after 20 minutes. The batch is still running.",
    );
    process.exitCode = 1;
  }
} else {
  // Stream large files without buffering the entire batch in memory.
  // Expired or cancelled batches can still have partial results.
  if (batch.output_file_id) {
    const output = await openai.files.content(batch.output_file_id);
    await pipeline(output.body, process.stdout, { end: false });
  }
  if (batch.error_file_id) {
    const errors = await openai.files.content(batch.error_file_id);
    await pipeline(errors.body, process.stderr, { end: false });
  }
  for (const error of batch.errors?.data ?? []) {
    console.error(error.message ?? error.code);
  }

  if (
    batch.status !== "completed" ||
    !batch.output_file_id ||
    batch.error_file_id ||
    batch.request_counts?.failed ||
    batch.errors?.data?.length
  ) {
    console.error(
      `Batch ${batch.id} ended with status ${batch.status} and missing or failed results.`,
    );
    process.exitCode = 1;
  }
}
