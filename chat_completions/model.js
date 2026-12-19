// Only warn about exact IDs on the same shutdown schedule as these examples.
const retiring = new Set([
  "gpt-4o",
  "gpt-4o-2024-08-06",
  "gpt-4o-2024-11-20",
  "gpt-4o-mini",
  "gpt-4o-mini-2024-07-18",
]);

export function selectChatModel(exampleModel) {
  const model = process.env.OPENAI_CHAT_MODEL?.trim() ?? exampleModel;
  if (!model) {
    throw new Error("Choose a model in OPENAI_CHAT_MODEL or unset it to use the example ID.");
  }
  if (retiring.has(model)) {
    console.warn(
      `Scheduled shutdown for ${model} on 2027-01-14. The listed replacement is gpt-6-luna.\n` +
      "Check access, features and pricing before setting OPENAI_CHAT_MODEL.\n" +
      "https://developers.openai.com/api/docs/deprecations#migration-guidance"
    );
  }
  return model;
}
