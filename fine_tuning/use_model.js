import OpenAI from "openai";

const model = process.argv[2]?.trim();
if (!model?.startsWith("ft:") || model === "ft:") {
  console.error("Usage: node fine_tuning/use_model.js <fine-tuned-model-id>");
  console.error("Run node fine_tuning/index.js to find an existing model ID.");
  process.exit(1);
}

const openai = new OpenAI();
const completion = await openai.chat.completions.create({
  model,
  messages: [{ role: "user", content: "Who painted the Mona Lisa?" }],
});

const { content, refusal } = completion.choices[0].message;
console.log(content ?? refusal);
