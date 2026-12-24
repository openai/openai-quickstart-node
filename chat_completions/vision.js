import OpenAI from "openai";

const openai = new OpenAI();

const USER_INPUT = "What are the main differences between the two images?";

const completion = await openai.chat.completions.create({
  model: "gpt-6-luna",
  messages: [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: USER_INPUT,
        },
        {
          type: "image_url",
          image_url: {
            url: "https://publicstorageoaidemoenv.blob.core.windows.net/oai-sample-apps/vision-sample-image.webp",
          },
        },
        {
          type: "image_url",
          image_url: {
            url: "https://publicstorageoaidemoenv.blob.core.windows.net/oai-sample-apps/vision-sample-image2.webp",
          },
        },
      ],
    },
  ],
});

const { message, finish_reason } = completion.choices[0];
const reply = message.refusal ?? message.content;
if (finish_reason !== "stop" || !reply) {
  throw new Error(`No complete reply (finish_reason: ${finish_reason}).`);
}
console.log(`User input: ${USER_INPUT}\n-------------\n`);
console.log(reply);
