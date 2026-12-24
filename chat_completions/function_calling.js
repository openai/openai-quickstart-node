import OpenAI from "openai";

const openai = new OpenAI();
const messages = [
  { role: "user", content: "What is the weather in New York and Paris?" },
];

const weatherTool = {
  type: "function",
  function: {
    name: "get_weather",
    description: "Get the current weather in a city using its local units.",
    strict: true,
    parameters: {
      type: "object",
      properties: {
        location: { type: "string", description: "City and country" },
        unit: { type: "string", enum: ["celsius", "fahrenheit"] },
      },
      required: ["location", "unit"],
      additionalProperties: false,
    },
  },
};

// This mock returns the same temperature for every city.
function getWeather(call) {
  if (call.type !== "function" || call.function.name !== "get_weather") {
    throw new Error("Unexpected tool call.");
  }

  const { location, unit } = JSON.parse(call.function.arguments);
  if (
    typeof location !== "string" ||
    !location.trim() ||
    !["celsius", "fahrenheit"].includes(unit)
  ) {
    throw new Error("Invalid weather arguments.");
  }
  return `${location}: ${unit === "fahrenheit" ? "68°F" : "20°C"}`;
}

// A turn can request several tools or answer directly. Bound the number of calls.
const maxTurns = 4;
for (let turn = 1; turn <= maxTurns; turn++) {
  const completion = await openai.chat.completions.create({
    model: "gpt-6-luna",
    // Luna requires this setting for tools in Chat Completions.
    reasoning_effort: "none",
    messages,
    tools: [weatherTool],
    tool_choice: turn === maxTurns ? "none" : "auto",
  });

  const { message } = completion.choices[0];
  if (!message.tool_calls?.length) {
    console.log(message.content ?? message.refusal);
    break;
  }

  messages.push(message);
  for (const call of message.tool_calls) {
    messages.push({
      role: "tool",
      tool_call_id: call.id,
      content: getWeather(call),
    });
  }
}
