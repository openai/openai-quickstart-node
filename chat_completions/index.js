import OpenAI from "openai";

const openai = new OpenAI();

const completion = await openai.chat.completions.create({
  model: "gpt-6-luna",
  messages: [
    { role: "user", content: "Write a haiku about recursion in programming." },
  ],
});

const { content, refusal } = completion.choices[0].message;
console.log(content ?? refusal);
