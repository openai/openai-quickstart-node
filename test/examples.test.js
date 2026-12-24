import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Exercise the real CLI and SDK from outside the repo, without a key or API calls.
async function run(
  t,
  script,
  replies,
  { args = [], input = "", exitCode = 0, nodeArgs = [] } = {},
) {
  const cwd = await mkdtemp(join(tmpdir(), "quickstart-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));

  const requests = [];
  const server = createServer(async (req, res) => {
    const raw = await text(req);
    const body =
      req.headers["content-type"]?.includes("application/json") && raw
        ? JSON.parse(raw)
        : raw;
    const reply = replies[requests.length];
    requests.push({ path: req.url, method: req.method, body });

    if (typeof reply === "function") return reply(res);
    if (typeof reply === "string") {
      res.setHeader("Content-Type", "application/jsonl");
      res.end(reply);
    } else {
      if (!reply || reply.error) res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify(reply ?? { error: { message: "Unexpected request" } }),
      );
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());

  const filename = fileURLToPath(new URL(`../${script}`, import.meta.url));
  const child = spawn(process.execPath, [...nodeArgs, filename, ...args], {
    cwd,
    timeout: 10_000,
    env: {
      OPENAI_API_KEY: "test-key",
      OPENAI_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`,
    },
  });
  child.stdin.end(input);
  const [[code], stdout, stderr] = await Promise.all([
    once(child, "close"),
    text(child.stdout),
    text(child.stderr),
  ]);
  assert.equal(code, exitCode, stderr);
  assert.equal(requests.length, replies.length, stderr);
  return { requests, stdout, stderr, cwd };
}

function response(value) {
  return {
    object: "response",
    id: "resp_123",
    output: [
      { type: "message", content: [{ type: "output_text", text: value }] },
    ],
  };
}

function chat(content, tool_calls) {
  return { choices: [{ message: { role: "assistant", content, tool_calls } }] };
}

test("Responses prints text and continues the tutor conversation", async (t) => {
  const basic = await run(t, "responses/index.js", [response("Haiku")]);
  assert.equal(basic.requests[0].path, "/v1/responses");
  assert.equal(basic.stdout.trim(), "Haiku");

  const { requests, stdout } = await run(t, "responses/math_tutor.js", [
    response("Five"),
    response("Seven point zero seven"),
  ]);
  assert.equal(requests[1].body.previous_response_id, "resp_123");
  assert.equal(requests[1].body.tools[0].type, "code_interpreter");
  assert.match(stdout, /Five\nSeven point zero seven/);
});

test("chat examples print text and vision sends both images", async (t) => {
  const basic = await run(t, "chat_completions/index.js", [chat("Haiku")]);
  assert.equal(basic.requests[0].path, "/v1/chat/completions");
  assert.equal(basic.stdout.trim(), "Haiku");
  const { requests } = await run(t, "chat_completions/vision.js", [
    chat("Different"),
  ]);
  const parts = requests[0].body.messages[0].content;
  assert.deepEqual(
    parts.map((part) => part.type),
    ["text", "image_url", "image_url"],
  );
});

test("multi-turn chat skips blank lines, keeps history, and exits", async (t) => {
  const { requests } = await run(
    t,
    "chat_completions/multi_turn.js",
    [chat("One"), chat("Two")],
    {
      input: "\nFirst\nSecond\n/exit\nIgnored\n",
    },
  );
  assert.deepEqual(requests[1].body.messages, [
    { role: "user", content: "First" },
    { role: "assistant", content: "One" },
    { role: "user", content: "Second" },
  ]);
});

test("function calling also works when the model replies directly", async (t) => {
  const { stdout } = await run(t, "chat_completions/function_calling.js", [
    chat("Direct answer"),
  ]);
  assert.equal(stdout.trim(), "Direct answer");
});

test("function calling sends every tool result with its original call ID", async (t) => {
  const calls = ["New York", "Paris"].map((location, i) => ({
    type: "function",
    id: `call_${i}`,
    function: {
      name: "get_weather",
      arguments: JSON.stringify({
        location,
        unit: i ? "celsius" : "fahrenheit",
      }),
    },
  }));
  const { requests, stdout } = await run(
    t,
    "chat_completions/function_calling.js",
    [chat(null, calls), chat("Forecast")],
  );
  assert.equal(requests[0].body.reasoning_effort, "none");
  assert.deepEqual(requests[1].body.messages.slice(1), [
    { role: "assistant", content: null, tool_calls: calls },
    { role: "tool", tool_call_id: "call_0", content: "New York: 68°F" },
    { role: "tool", tool_call_id: "call_1", content: "Paris: 20°C" },
  ]);
  assert.equal(stdout.trim(), "Forecast");
});

test("batch upload uses one model, unique IDs and the same endpoint as the job", async (t) => {
  const { requests, stdout } = await run(t, "batch/index.js", [
    { id: "file_1" },
    { id: "batch_1" },
  ]);
  const [file, job] = requests;
  assert.equal(file.path, "/v1/files");
  assert.equal(job.path, "/v1/batches");
  assert.equal(job.body.input_file_id, "file_1");
  assert.equal(job.body.endpoint, "/v1/responses");
  const jsonl = await readFile(
    new URL("../batch/requests.jsonl", import.meta.url),
    "utf8",
  );
  assert.ok(file.body.includes(jsonl));
  const rows = jsonl
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(new Set(rows.map((row) => row.custom_id)).size, rows.length);
  for (const row of rows) {
    assert.equal(row.method, "POST");
    assert.equal(row.url, job.body.endpoint);
    assert.equal(row.body.model, rows[0].body.model);
    assert.ok(row.body.input);
  }
  assert.match(stdout, /retrieve_results.js batch_1/);
});

test("a lost creation response does not resubmit the batch", async (t) => {
  const { requests, stderr } = await run(
    t,
    "batch/index.js",
    [{ id: "file_1" }, (res) => res.destroy()],
    { exitCode: 1 },
  );
  assert.deepEqual(
    requests.map(({ method, path }) => `${method} ${path}`),
    ["POST /v1/files", "POST /v1/batches"],
  );
  assert.match(stderr, /input_file_id file_1 before resubmitting/);
});

const retrieve = "batch/retrieve_results.js";
const args = ["batch_1"];
const output = '{"custom_id":"request-1"}\n';

test("batch downloads the output file without another job request", async (t) => {
  const { requests, stdout } = await run(
    t,
    retrieve,
    [{ id: "batch_1", status: "completed", output_file_id: "file_ok" }, output],
    { args: [...args, "--wait"] },
  );
  assert.deepEqual(
    requests.map(({ method, path }) => `${method} ${path}`),
    ["GET /v1/batches/batch_1", "GET /v1/files/file_ok/content"],
  );
  assert.equal(stdout, output);
});

test("batch --wait downloads immediately when the next poll reports completion", async (t) => {
  const { requests, stdout } = await run(
    t,
    retrieve,
    [
      { id: "batch_1", status: "in_progress" },
      (res) => res.end(), // Record the wait between the two status checks.
      { id: "batch_1", status: "completed", output_file_id: "file_ok" },
      output,
    ],
    {
      args: [...args, "--wait"],
      nodeArgs: [
        "--import",
        new URL("../test-support/mock-poll-delay.js", import.meta.url).href,
      ],
    },
  );
  assert.deepEqual(
    requests.map(({ method, path }) => `${method} ${path}`),
    [
      "GET /v1/batches/batch_1",
      "POST /test/delay/30000",
      "GET /v1/batches/batch_1",
      "GET /v1/files/file_ok/content",
    ],
  );
  assert.equal(stdout, output);
});

test("a pending batch can be checked again without resubmitting it", async (t) => {
  const { stderr } = await run(
    t,
    retrieve,
    [{ id: "batch_1", status: "in_progress" }],
    { args },
  );
  assert.match(stderr, /retrieve_results.js batch_1/);
});

for (const status of ["cancelled", "expired", "completed"]) {
  test(`${status} batch preserves partial output and reports failed rows`, async (t) => {
    const { requests, stdout, stderr } = await run(
      t,
      retrieve,
      [
        {
          id: "batch_1",
          status,
          output_file_id: "file_ok",
          error_file_id: "file_error",
        },
        output,
        '{"error":"bad row"}\n',
      ],
      { args: [...args, "--wait"], exitCode: 1 },
    );
    assert.equal(requests[2].path, "/v1/files/file_error/content");
    assert.equal(stdout, output);
    assert.match(stderr, /bad row/);
  });
}

test("a failed batch reports validation errors without fetching a missing file", async (t) => {
  const { stderr } = await run(
    t,
    retrieve,
    [
      {
        id: "batch_1",
        status: "failed",
        errors: { data: [{ message: "Invalid input" }] },
      },
    ],
    { args, exitCode: 1 },
  );
  assert.match(stderr, /Invalid input/);
});

test("missing identifiers fail before making a request", async (t) => {
  for (const script of [retrieve, "fine_tuning/use_model.js"]) {
    const { stderr } = await run(t, script, [], { exitCode: 1 });
    assert.match(stderr, /Usage:/);
  }
});

test("existing fine-tuned models can be listed and used directly", async (t) => {
  const model = "ft:example:org:custom:id";
  const list = await run(t, "fine_tuning/index.js", [
    { data: [{ id: "unrelated" }, { id: model }] },
  ]);
  assert.equal(list.requests[0].path, "/v1/models");
  assert.ok(list.stdout.includes(model));
  assert.doesNotMatch(list.stdout, /unrelated/);
  const { requests } = await run(
    t,
    "fine_tuning/use_model.js",
    [chat("Leonardo")],
    { args: [model] },
  );
  assert.equal(requests[0].body.model, model);
});

test("the image example decodes the PNG into a new file", async (t) => {
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const { cwd, requests } = await run(t, "images/index.js", [
    { data: [{ b64_json: png.toString("base64") }] },
  ]);
  assert.equal(requests[0].body.output_format, "png");
  const [filename] = await readdir(cwd);
  assert.match(filename, /\.png$/);
  assert.deepEqual(await readFile(join(cwd, filename)), png);
});

test("missing image data does not leave an empty file", async (t) => {
  const { cwd, stderr } = await run(t, "images/index.js", [{ data: [] }], {
    exitCode: 1,
  });
  assert.match(stderr, /no image data/);
  assert.deepEqual(await readdir(cwd), []);
});

test("embeddings and moderation use their dedicated endpoints", async (t) => {
  const vector = await run(t, "embeddings/index.js", [
    { data: [{ embedding: [0.25] }] },
  ]);
  assert.equal(vector.requests[0].path, "/v1/embeddings");
  assert.match(vector.stdout, /0\.25/);
  for (const script of ["moderation/index.js", "moderation/images.js"]) {
    const { requests, stdout } = await run(t, script, [
      { results: [{ flagged: false }] },
    ]);
    assert.equal(requests[0].path, "/v1/moderations");
    assert.deepEqual(JSON.parse(stdout), [{ flagged: false }]);
  }
});

test("a completed batch with no output fails without downloading a missing file", async (t) => {
  const { stderr } = await run(
    t,
    retrieve,
    [{ id: "batch_1", status: "completed" }],
    {
      args,
      exitCode: 1,
    },
  );
  assert.match(stderr, /missing or failed results/);
});

test("the chat CLI stops on an API error instead of sending another turn", async (t) => {
  const { stderr } = await run(
    t,
    "chat_completions/multi_turn.js",
    [{ error: { message: "Invalid chat input" } }],
    { input: "First\nSecond\n", exitCode: 1 },
  );
  assert.match(stderr, /Invalid chat input/);
});

test("the weather tool rejects unexpected arguments before sending results", async (t) => {
  const call = {
    type: "function",
    id: "call_0",
    function: {
      name: "get_weather",
      arguments: JSON.stringify({ location: "Paris", unit: "invalid" }),
    },
  };
  const { stderr } = await run(
    t,
    "chat_completions/function_calling.js",
    [chat(null, [call])],
    { exitCode: 1 },
  );
  assert.match(stderr, /Invalid weather arguments/);
});
