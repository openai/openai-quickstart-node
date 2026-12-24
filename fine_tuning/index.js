import OpenAI from "openai";

const openai = new OpenAI();

// Existing fine-tuned models remain available until their base model shuts down.
const { data } = await openai.models.list();
const models = data.filter((model) => model.id.startsWith("ft:"));
const shutdownDates = new Map(
  data.map((model) => [model.id, model.shutdown_date]),
);

if (models.length === 0) {
  console.log("This project has no accessible fine-tuned models.");
} else {
  for (const { id, shutdown_date } of models) {
    // A fine-tuned model ID starts with ft:<base-model>:...
    const baseModel = id.split(":")[1];
    const shutdown = shutdown_date ?? shutdownDates.get(baseModel);
    console.log(shutdown ? `${id} (shuts down ${shutdown})` : id);
  }
}
