import OpenAI from "openai";

const openai = new OpenAI();

const embedding = await openai.embeddings.create({
  model: "text-embedding-3-small",
  input: "I love embeddings",
  encoding_format: "float",
});

// Node truncates long arrays when printing them directly.
console.log(JSON.stringify(embedding.data[0].embedding));
