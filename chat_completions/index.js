import OpenAI from "openai";
import { selectChatModel } from "./model.js";
const model = selectChatModel("gpt-4o-mini");
const openai = new OpenAI();

const completion = await openai.chat.completions.create({
  model,
  messages: [
    { role: "system", content: "You are a helpful assistant." },
    {
      role: "user",
      content: "Write a haiku about recursion in programming.",
    },
  ],
});

console.log(completion.choices[0].message);
