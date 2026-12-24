import OpenAI from "openai";

const model = process.argv[2]?.trim();
if (!model?.startsWith("ft:") || model === "ft:" || process.argv.length !== 3) {
  console.error("Usage: node fine_tuning/use_model.js <fine-tuned-model-id>");
  console.error("Run node fine_tuning/index.js to find an existing model ID.");
  process.exit(1);
}

const openai = new OpenAI();
const completion = await openai.chat.completions.create({
  model,
  messages: [{ role: "user", content: "Who painted the Mona Lisa?" }],
});

const { message, finish_reason } = completion.choices[0];
const reply = message.refusal ?? message.content;
if (finish_reason !== "stop" || !reply) {
  throw new Error(`No complete reply (finish_reason: ${finish_reason}).`);
}
console.log(reply);
