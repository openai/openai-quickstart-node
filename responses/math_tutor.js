import OpenAI from "openai";

const openai = new OpenAI();
const tutor = {
  model: "gpt-6.3-astra",
  instructions:
    "You are a math tutor. Use Python to check your work and explain each step.",
  tools: [{ type: "code_interpreter", container: { type: "auto" } }],
};

const first = await openai.responses.create({
  ...tutor,
  input: "What is the square root of 25?",
});
console.log(first.output_text);

// The previous response supplies conversation history. Repeat the instructions and tools.
const followUp = await openai.responses.create({
  ...tutor,
  previous_response_id: first.id,
  input: "Now find the square root of twice that original number.",
});
console.log(followUp.output_text);
