import OpenAI from "openai";

const openai = new OpenAI();

const moderation = await openai.moderations.create({
  model: "omni-moderation-latest",
  input: [
    { type: "text", text: "A photo from my trip." },
    {
      type: "image_url",
      image_url: {
        url: "https://publicstorageoaidemoenv.blob.core.windows.net/oai-sample-apps/vision-sample-image.webp",
      },
    },
  ],
});

console.log(JSON.stringify(moderation.results, null, 2));
