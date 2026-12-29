import OpenAI from "openai";
import { finalText } from "./final_text.js";

const openai = new OpenAI();

const response = await openai.responses.create({
  model: "gpt-6.3-astra",
  input: "Write a haiku about recursion in programming.",
});

const text = finalText(response);
if (response.status !== "completed" || !text) {
  const reason = response.error?.message ?? response.incomplete_details?.reason;
  throw new Error(reason ?? "The response contained no text.");
}

console.log(text);
