import OpenAI from "openai";

const openai = new OpenAI();
const query =
  process.argv.slice(2).join(" ").trim() || "How do I send something back?";
const documents = [
  "Reset your password from the sign-in page.",
  "Track a shipment from your order history.",
  "Start a return by printing a prepaid shipping label.",
];

const input = [query, ...documents];
const { data } = await openai.embeddings.create({
  model: "text-embedding-3-small",
  input,
  encoding_format: "float",
});

// Each index identifies the input text that produced the vector.
const vectors = new Map(data.map(({ index, embedding }) => [index, embedding]));
if (input.some((_, index) => !vectors.has(index))) {
  throw new Error("Expected one embedding per input.");
}

const queryVector = vectors.get(0);
const results = documents.map((document, i) => {
  const vector = vectors.get(i + 1);
  // OpenAI embeddings have unit length, so their dot product gives cosine similarity.
  const score = queryVector.reduce(
    (sum, value, j) => sum + value * vector[j],
    0,
  );
  return { document, score };
});

results.sort((a, b) => b.score - a.score);
for (const { document, score } of results) {
  console.log(score.toFixed(3), document);
}
