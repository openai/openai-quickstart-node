import OpenAI from "openai";

const openai = new OpenAI();

const response = await openai.responses.create({
  model: "gpt-6.3-astra",
  input: "Write a haiku about recursion in programming.",
});

if (response.status !== "completed" || !response.output_text) {
  const reason = response.error?.message ?? response.incomplete_details?.reason;
  throw new Error(reason ?? "The response contained no text.");
}

console.log(response.output_text);
