import OpenAI from "openai";

const openai = new OpenAI();

// This mock returns the same temperature for every city.
function getWeather(args) {
  const { location, unit } = args ?? {};
  if (
    typeof location !== "string" ||
    !location.trim() ||
    !["celsius", "fahrenheit"].includes(unit) ||
    Object.keys(args).length !== 2
  ) {
    throw new Error("Invalid weather arguments.");
  }
  return `${location}: ${unit === "fahrenheit" ? "68°F" : "20°C"}`;
}

const weatherTool = {
  type: "function",
  function: {
    name: "get_weather",
    description: "Get simulated weather in a city using its local units.",
    function: getWeather,
    parse: JSON.parse,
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

// The SDK runs the callback for each call and sends results back with their IDs.
const runner = openai.chat.completions.runTools(
  {
    model: "gpt-6-luna",
    // Luna requires this setting for tools in Chat Completions.
    reasoning_effort: "none",
    messages: [
      { role: "user", content: "What is the weather in New York and Paris?" },
    ],
    tools: [weatherTool],
  },
  { maxChatCompletions: 4 },
);

const message = await runner.finalMessage();
if (message.tool_calls?.length) {
  throw new Error("Reached the turn limit before receiving a final answer.");
}
const reply = message.refusal ?? message.content;
if (!reply) {
  throw new Error("No weather reply received.");
}
console.log(reply);
