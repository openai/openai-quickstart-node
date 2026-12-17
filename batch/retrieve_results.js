import OpenAI from "openai";
const openai = new OpenAI();

// Set the batch job ID here or pass it as an argument
const BATCH_JOB_ID = "";

const batchId = process.argv[2] ?? BATCH_JOB_ID;

let batch = await openai.batches.retrieve(batchId);

console.log("Batch: ", batch);

// Poll for up to 20 minutes. Only wait while the batch is still active.
const terminalStatuses = ["completed", "failed", "expired", "cancelled"];
const TIMEOUT = 1200000;
const startTime = Date.now();
while (
  !terminalStatuses.includes(batch.status) &&
  Date.now() - startTime < TIMEOUT
) {
  batch = await openai.batches.retrieve(batch.id);
  console.log("Batch status: ", batch.status);
  if (terminalStatuses.includes(batch.status)) break;
  await new Promise((resolve) => setTimeout(resolve, 30000));
}

if (batch.status === "completed") {
  console.log("Batch completed");
  if (!batch.output_file_id) {
    throw new Error("Completed batch has no output_file_id");
  }

  // Retrieve the results from the output file returned with the batch.
  const resultsFile = await openai.files.content(batch.output_file_id);
  const results = await resultsFile.text();
  console.log("Results: ", results);
} else {
  console.log("Batch did not complete. Last status:", batch.status);
}
