import { writeFile } from "node:fs/promises";
import OpenAI from "openai";

const openai = new OpenAI();

const response = await openai.images.generate({
  model: "gpt-image-2.6-flare",
  prompt: "A happy strawberry running through a field of flowers",
  size: "1024x1024",
  output_format: "png",
});

const image = response.data?.[0]?.b64_json;
if (!image) {
  throw new Error("The API returned no image data.");
}

const filename = `strawberry-${Date.now()}.png`;
await writeFile(filename, Buffer.from(image, "base64"), { flag: "wx" });
console.log(`Saved ${filename}`);
