import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";

const model = process.env.OPENAI_IMAGE_MODEL?.trim();
if (!model) {
  throw new Error(
    "Choose a model in OPENAI_IMAGE_MODEL. DALL·E 3 has shut down.\n" +
    "https://developers.openai.com/api/docs/guides/image-generation"
  );
}
const openai = new OpenAI();

const response = await openai.images.generate({
  model,
  prompt: "A happy strawberry running through a field of flowers",
  n: 1,
  size: "1024x1024",
});

const image = response.data?.[0];
if (image?.b64_json) {
  const file = `image-${randomUUID()}.png`;
  await writeFile(file, Buffer.from(image.b64_json, "base64"), { flag: "wx" });
  console.log("Saved", file);
} else if (image?.url) {
  console.log(image.url);
} else {
  throw new Error("The request returned no image.");
}
