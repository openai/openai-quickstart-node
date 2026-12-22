import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../fine_tuning/use_model.js", import.meta.url), "utf8");

async function runExample(statuses) {
  const waits = [];
  let retrieves = 0;
  let completions = 0;
  const context = vm.createContext({
    console: { log() {} },
    process: { argv: ["node", "use_model.js", "job-id"] },
    setTimeout(resolve, delay) { waits.push(delay); resolve(); },
  });
  const sdk = new vm.SyntheticModule(["default"], function () {
    this.setExport("default", class {
      fineTuning = { jobs: { retrieve: async () => ({
        id: "job-id", status: statuses[retrieves++], fine_tuned_model: "model-id",
      }) } };
      chat = { completions: { create: async () => {
        completions++;
        return { choices: [{ message: { content: "answer" } }] };
      } } };
    });
  }, { context });
  const example = new vm.SourceTextModule(source, { context });
  await example.link(() => sdk);
  await example.evaluate();
  return { waits, retrieves, completions };
}

assert.deepEqual(await runExample(["cancelled"]), { waits: [], retrieves: 1, completions: 0 });
assert.deepEqual(await runExample(["running", "cancelled"]), { waits: [], retrieves: 2, completions: 0 });

assert.deepEqual(await runExample(["running", "running", "succeeded"]), {
  waits: [10000], retrieves: 3, completions: 3,
});
assert.deepEqual(await runExample(["running", "failed"]), { waits: [], retrieves: 2, completions: 0 });
console.log("Fine-tuning polling tests passed");
