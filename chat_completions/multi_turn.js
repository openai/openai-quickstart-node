import { createInterface } from "node:readline";
import OpenAI from "openai";

const openai = new OpenAI();
const messages = [];
const terminal = createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: "You: ",
});

try {
  if (process.stdin.isTTY) terminal.prompt();
  for await (const line of terminal) {
    const input = line.trim();
    if (input === "/exit") break;

    if (input) {
      messages.push({ role: "user", content: input });
      const completion = await openai.chat.completions.create({
        model: "gpt-6-luna",
        messages,
      });

      const { content, refusal } = completion.choices[0].message;
      const reply = content ?? refusal;
      console.log(`Assistant: ${reply}`);
      messages.push({ role: "assistant", content: reply });
    }
    if (process.stdin.isTTY && !terminal.closed) terminal.prompt();
  }
} finally {
  terminal.close();
}
