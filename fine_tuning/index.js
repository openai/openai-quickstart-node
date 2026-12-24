import OpenAI from "openai";

const openai = new OpenAI();

// Existing fine-tuned models remain available until their base model shuts down.
const { data } = await openai.models.list();
const models = data.filter((model) => model.id.startsWith("ft:"));

if (models.length === 0) {
  console.log("This project has no accessible fine-tuned models.");
} else {
  for (const model of models) {
    console.log(model.id);
  }
  console.log(
    "Run node fine_tuning/use_model.js with a chat model ID from this list.",
  );
}
