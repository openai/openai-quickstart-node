import OpenAI from "openai";
import { finalText } from "./final_text.js";

const openai = new OpenAI();
const tutor = {
  model: "gpt-6.3-astra",
  instructions:
    "You are a math tutor. Use Python to check your work and explain each step.",
  tools: [{ type: "code_interpreter", container: { type: "auto" } }],
  tool_choice: "required",
};

function printAnswer(response) {
  const text = finalText(response);
  if (response.status !== "completed" || !text) {
    const refusal = response.output
      .flatMap((item) => (item.type === "message" ? item.content : []))
      .find((part) => part.type === "refusal");
    throw new Error(
      response.error?.message ??
        response.incomplete_details?.reason ??
        refusal?.refusal ??
        "The tutor returned no answer.",
    );
  }
  console.log(text);
}

const first = await openai.responses.create({
  ...tutor,
  input: "What is the square root of 25?",
});
printAnswer(first);

// The previous response supplies conversation history. Repeat the instructions and tools.
const followUp = await openai.responses.create({
  ...tutor,
  previous_response_id: first.id,
  input: "Now find the square root of twice that original number.",
});
printAnswer(followUp);
