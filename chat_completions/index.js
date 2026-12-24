import OpenAI from "openai";

const openai = new OpenAI();

const completion = await openai.chat.completions.create({
  model: "gpt-6-luna",
  messages: [
    { role: "user", content: "Write a haiku about recursion in programming." },
  ],
});

const { message, finish_reason } = completion.choices[0];
const reply = message.refusal ?? message.content;
if (finish_reason !== "stop" || !reply) {
  throw new Error(`No complete reply (finish_reason: ${finish_reason}).`);
}
console.log(reply);
