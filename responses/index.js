import OpenAI from "openai";

const openai = new OpenAI();

const response = await openai.responses.create({
  model: "gpt-6.3-astra",
  input: "Write a haiku about recursion in programming.",
});

console.log(response.output_text);
