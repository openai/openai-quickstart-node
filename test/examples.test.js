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
    status: "completed",
    output: [
      { type: "message", content: [{ type: "output_text", text: value }] },
    ],
  };
}

function chat(content, tool_calls) {
  return {
    choices: [
      {
        finish_reason: tool_calls ? "tool_calls" : "stop",
        message: { role: "assistant", content, tool_calls },
      },
    ],
  };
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
  for (const { body } of requests) {
    assert.equal(body.tools[0].type, "code_interpreter");
    assert.equal(body.tool_choice, "required");
    assert.ok(body.instructions);
    assert.equal(body.instructions, requests[0].body.instructions);
  }
  assert.match(stdout, /Five\nSeven point zero seven/);
});

test("incomplete responses do not print partial text or start a follow-up", async (t) => {
  const incomplete = {
    ...response("Partial answer"),
    status: "incomplete",
    incomplete_details: { reason: "max_output_tokens" },
  };
  for (const script of ["responses/index.js", "responses/math_tutor.js"]) {
    const { stdout, stderr } = await run(t, script, [incomplete], {
      exitCode: 1,
    });
    assert.equal(stdout, "");
    assert.match(stderr, /max_output_tokens/);
  }
});

test("the tutor stops if the first response has no usable text", async (t) => {
  const refused = {
    ...response(""),
    output: [
      { type: "reasoning", summary: [] },
      {
        type: "message",
        content: [{ type: "refusal", refusal: "Cannot help." }],
      },
    ],
  };
  const { stderr } = await run(t, "responses/math_tutor.js", [refused], {
    exitCode: 1,
  });
  assert.match(stderr, /Cannot help\./);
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
  assert.notEqual(parts[1].image_url.url, parts[2].image_url.url);
});

test("chat stops on truncated or filtered replies before continuing the conversation", async (t) => {
  for (const reason of ["length", "content_filter"]) {
    const partial = chat(reason === "length" ? "Partial" : null);
    partial.choices[0].finish_reason = reason;
    const { stdout, stderr } = await run(
      t,
      "chat_completions/multi_turn.js",
      [partial],
      {
        input: "First\nSecond\n",
        exitCode: 1,
      },
    );
    assert.equal(stdout, "");
    assert.match(stderr, new RegExp(reason));
  }
});

test("chat prints a refusal when there is no text", async (t) => {
  const refusal = chat(null);
  refusal.choices[0].message.refusal = "Cannot help.";
  const { stdout } = await run(t, "chat_completions/index.js", [refusal]);
  assert.equal(stdout.trim(), "Cannot help.");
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
  assert.equal(requests[0].body.tools[0].function.strict, true);
  assert.deepEqual(requests[1].body.messages.slice(1), [
    { role: "assistant", content: null, tool_calls: calls },
    { role: "tool", tool_call_id: "call_0", content: "New York: 68°F" },
    { role: "tool", tool_call_id: "call_1", content: "Paris: 20°C" },
  ]);
  assert.equal(stdout.trim(), "Forecast");
});

test("the weather example fails clearly if the model keeps requesting tools", async (t) => {
  const turns = Array.from({ length: 4 }, (_, i) =>
    chat(null, [
      {
        type: "function",
        id: `call_${i}`,
        function: {
          name: "get_weather",
          arguments: JSON.stringify({ location: "Paris", unit: "celsius" }),
        },
      },
    ]),
  );
  const { stderr } = await run(
    t,
    "chat_completions/function_calling.js",
    turns,
    { exitCode: 1 },
  );
  assert.match(stderr, /turn limit/);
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
  assert.equal(job.body.completion_window, "24h");
  assert.match(file.body, /name="purpose"\r\n\r\nbatch/);
  const jsonl = await readFile(
    new URL("../batch/requests.jsonl", import.meta.url),
    "utf8",
  );
  assert.ok(file.body.includes(jsonl));
  const rows = jsonl
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(rows.length, 5);
  assert.equal(new Set(rows.map((row) => row.custom_id)).size, rows.length);
  for (const row of rows) {
    assert.equal(row.method, "POST");
    assert.equal(row.url, job.body.endpoint);
    assert.equal(row.body.model, rows[0].body.model);
    assert.equal(row.body.reasoning.effort, "none");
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

const checkResults = "batch/check_results.js";
const completedBatch = {
  id: "batch_1",
  status: "completed",
  input_file_id: "file_in",
  output_file_id: "file_out",
};

test("batch report matches out-of-order rows to the submitted file", async (t) => {
  const { stdout, requests } = await run(
    t,
    checkResults,
    [
      completedBatch,
      '{"custom_id":"café","body":{"input":"private"}}\r\n{"custom_id":"2"}',
      (res) => {
        const raw = Buffer.from(
          '{"custom_id":"2","response":{"status_code":200,"body":{"status":"completed"}}}\n' +
            '{"custom_id":"café","response":{"status_code":200,"body":{"status":"completed"}}}',
        );
        const split = raw.indexOf("é") + 1;
        res.write(raw.subarray(0, split));
        res.end(raw.subarray(split));
      },
    ],
    { args },
  );
  assert.deepEqual(
    requests.map((r) => [r.method, r.path]),
    [
      ["GET", "/v1/batches/batch_1"],
      ["GET", "/v1/files/file_in/content"],
      ["GET", "/v1/files/file_out/content"],
    ],
  );
  assert.deepEqual(stdout.trim().split("\n").map(JSON.parse), [
    { custom_id: "café", status: "completed" },
    { custom_id: "2", status: "completed" },
  ]);
});

test("batch report separates incomplete, failed and missing requests", async (t) => {
  const { stdout, stderr } = await run(
    t,
    checkResults,
    [
      { ...completedBatch, status: "expired", error_file_id: "file_err" },
      ["a", "b", "c", "d"]
        .map((custom_id) => JSON.stringify({ custom_id }))
        .join("\n"),
      '{"custom_id":"c","response":{"status_code":200,"body":{"status":"incomplete"}}}\n' +
        '{"custom_id":"a","response":{"status_code":200,"body":{"status":"completed"}}}',
      '{"custom_id":"b","response":null,"error":{"code":"batch_expired","message":"private"}}',
    ],
    { args, exitCode: 1 },
  );
  assert.deepEqual(stdout.trim().split("\n").map(JSON.parse), [
    { custom_id: "a", status: "completed" },
    { custom_id: "b", status: "failed", error_code: "batch_expired" },
    { custom_id: "c", status: "incomplete" },
    { custom_id: "d", status: "missing" },
  ]);
  assert.doesNotMatch(stdout + stderr, /private/);
});

test("batch report refuses ambiguous data before printing rows", async (t) => {
  const row = '{"custom_id":"a"}';
  const success =
    '{"custom_id":"a","response":{"status_code":200,"body":{"status":"completed"}}}';
  for (const replies of [
    [completedBatch, `${row}\n${row}`],
    [completedBatch, row, '{"custom_id":"other","error":{"code":"failed"}}'],
    [completedBatch, row, `${success}\n${success}`],
    [completedBatch, row, `${success}\nprivate invalid JSON`],
    [
      { ...completedBatch, error_file_id: "file_err" },
      row,
      success,
      '{"custom_id":"a","error":{"code":"failed"}}',
    ],
  ]) {
    const { stdout, stderr } = await run(t, checkResults, replies, {
      args,
      exitCode: 1,
    });
    assert.equal(stdout, "");
    assert.match(stderr, /custom_id|JSON/);
    assert.doesNotMatch(stderr, /private/);
  }
});

test("batch report stops on a truncated input file", async (t) => {
  const { stdout, stderr } = await run(
    t,
    checkResults,
    [{ ...completedBatch, request_counts: { total: 2 } }, '{"custom_id":"a"}'],
    { args, exitCode: 1 },
  );
  assert.equal(stdout, "");
  assert.match(stderr, /request count/);
});

test("batch report waits for a terminal state before reading files", async (t) => {
  const { stdout, stderr } = await run(
    t,
    checkResults,
    [{ ...completedBatch, status: "in_progress" }],
    { args, exitCode: 1 },
  );
  assert.equal(stdout, "");
  assert.match(stderr, /in_progress/);
});

test("batch output preserves JSONL across chunk boundaries", async (t) => {
  const rows = '{"custom_id":"café"}\n'.repeat(10000);
  const { stdout } = await run(
    t,
    retrieve,
    [
      { id: "batch_1", status: "completed", output_file_id: "file_ok" },
      (res) => {
        const bytes = Buffer.from(rows);
        const split = bytes.indexOf("é") + 1;
        res.write(bytes.subarray(0, split));
        res.end(bytes.subarray(split));
      },
    ],
    { args },
  );
  assert.equal(stdout, rows);
});

test("invalid batch arguments fail before making a request", async (t) => {
  for (const invalid of [
    ["batch_1", "--watch"],
    ["batch_1", ""],
    ["batch_1/other"],
  ]) {
    const { stderr } = await run(t, retrieve, [], {
      args: invalid,
      exitCode: 1,
    });
    assert.match(stderr, /Usage:/);
  }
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

test("the model list shows announced shutdown dates, including on the base model", async (t) => {
  const { stdout } = await run(t, "fine_tuning/index.js", [
    {
      data: [
        { id: "ft:example:org:custom:id", shutdown_date: "2027-01-14" },
        { id: "other", shutdown_date: "2027-04-01" },
        { id: "ft:other:org:custom:id" },
      ],
    },
  ]);
  assert.match(stdout, /ft:example:org:custom:id.*2027-01-14/);
  assert.match(stdout, /ft:other:org:custom:id.*2027-04-01/);
});

test("the image example decodes the PNG into a new file", async (t) => {
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const { cwd, requests } = await run(t, "images/index.js", [
    { data: [{ b64_json: png.toString("base64") }] },
  ]);
  assert.equal(requests[0].body.output_format, "png");
  assert.equal(requests[0].path, "/v1/images/generations");
  const [filename] = await readdir(cwd);
  assert.match(filename, /\.png$/);
  assert.deepEqual(await readFile(join(cwd, filename)), png);
});

test("a lost image response does not trigger another generation", async (t) => {
  const { cwd } = await run(t, "images/index.js", [(res) => res.destroy()], {
    exitCode: 1,
  });
  assert.deepEqual(await readdir(cwd), []);
});

test("missing image data does not leave an empty file", async (t) => {
  const { cwd, stderr } = await run(t, "images/index.js", [{ data: [] }], {
    exitCode: 1,
  });
  assert.match(stderr, /no image data/);
  assert.deepEqual(await readdir(cwd), []);
});

test("an unexpected image format does not leave a mislabeled PNG", async (t) => {
  const { cwd, stderr } = await run(
    t,
    "images/index.js",
    [{ data: [{ b64_json: Buffer.from("bad data").toString("base64") }] }],
    { exitCode: 1 },
  );
  assert.match(stderr, /PNG/);
  assert.deepEqual(await readdir(cwd), []);
});

test("embeddings print the complete vector as JSON", async (t) => {
  const embedding = Array.from({ length: 1536 }, (_, i) => i / 1536);
  const vector = await run(t, "embeddings/index.js", [
    { data: [{ embedding }] },
  ]);
  assert.equal(vector.requests[0].path, "/v1/embeddings");
  assert.deepEqual(JSON.parse(vector.stdout), embedding);
});

test("moderation sends text or multimodal input and preserves flags", async (t) => {
  for (const script of ["moderation/index.js", "moderation/images.js"]) {
    const { requests, stdout } = await run(t, script, [
      { results: [{ flagged: true }] },
    ]);
    assert.equal(requests[0].path, "/v1/moderations");
    const { model, input } = requests[0].body;
    assert.equal(model, "omni-moderation-latest");
    if (script === "moderation/images.js") {
      assert.deepEqual(
        input.map((part) => part.type),
        ["text", "image_url"],
      );
      assert.ok(URL.canParse(input[1].image_url.url));
    } else {
      assert.equal(typeof input, "string");
    }
    assert.deepEqual(JSON.parse(stdout), [{ flagged: true }]);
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
