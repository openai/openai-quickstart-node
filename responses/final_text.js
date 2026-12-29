// output_text also includes intermediate progress from multi-phase replies.
export function finalText(response) {
  return response.output
    .filter((item) => item.type === "message" && item.phase !== "commentary")
    .flatMap((message) => message.content)
    .filter((part) => part.type === "output_text")
    .map((part) => part.text)
    .join("");
}
