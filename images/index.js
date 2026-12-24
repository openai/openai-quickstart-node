import { writeFile } from "node:fs/promises";
import OpenAI from "openai";

// A lost response can still mean a billable image was generated.
const openai = new OpenAI({ maxRetries: 0 });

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

const bytes = Buffer.from(image, "base64");
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
if (!bytes.subarray(0, pngSignature.length).equals(pngSignature)) {
  throw new Error("Expected a PNG image.");
}

const filename = `strawberry-${Date.now()}.png`;
await writeFile(filename, bytes, { flag: "wx" });
console.log(`Saved ${filename}`);
