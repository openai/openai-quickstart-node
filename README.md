# OpenAI API quickstart for Node.js

Run your first [Responses API](https://developers.openai.com/api/docs/quickstart) request, then explore chat, tool calling, images, embeddings, moderation, and asynchronous batches. Each example is a standalone JavaScript file using the [OpenAI Node SDK](https://github.com/openai/openai-node).

## Run your first request

Use [Node.js](https://nodejs.org/) 26 LTS with npm. The examples also run on Node 22 and 24. If you use nvm, run `nvm install` from the project directory to select the version in `.nvmrc`.

```sh
git clone https://github.com/openai/openai-quickstart-node.git
cd openai-quickstart-node
npm ci
```

Create an [API key](https://platform.openai.com/api-keys) and set it in your current shell. Keep the key private. Running examples can incur [API charges](https://openai.com/api/pricing/).

**macOS or Linux**

```sh
export OPENAI_API_KEY="your-api-key"
```

**Windows PowerShell**

```powershell
$env:OPENAI_API_KEY = "your-api-key"
```

Run the [first example](responses/index.js) to print a haiku about recursion.

```sh
npm start
```

You can also copy `.env.example` to `.env`, fill in the key, and pass that file to Node for any example, for instance `node --env-file=.env responses/index.js`. Keep `.env` out of source control.

## Examples

Run these commands from the project directory. The first request and math tutor use `gpt-6.3-astra`. The Chat Completions and Batch examples use the lower-cost `gpt-6-luna`. See the [model guide](https://developers.openai.com/api/docs/models) for capabilities and availability.

| What to try                                                                               | Command                                     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| [Generate text with Responses](responses/index.js)                                        | `node responses/index.js`                   |
| [Solve a math problem with Code Interpreter and ask a follow-up](responses/math_tutor.js) | `node responses/math_tutor.js`              |
| [Send a Chat Completions request](chat_completions/index.js)                              | `node chat_completions/index.js`            |
| [Chat in the terminal](chat_completions/multi_turn.js) (type `/exit` to quit)             | `node chat_completions/multi_turn.js`       |
| [Call a mock weather function for two cities](chat_completions/function_calling.js)       | `node chat_completions/function_calling.js` |
| [Compare two images](chat_completions/vision.js)                                          | `node chat_completions/vision.js`           |
| [Generate a PNG with GPT Image 2.6 Flare](images/index.js)                                | `node images/index.js`                      |
| [Create a vector with text-embedding-3-small](embeddings/index.js)                        | `node embeddings/index.js`                  |
| [Moderate text](moderation/index.js)                                                      | `node moderation/index.js`                  |
| [Moderate an image and text together](moderation/images.js)                               | `node moderation/images.js`                 |

Image generation writes a new `strawberry-<timestamp>.png` in the current directory. The math tutor makes two requests and can incur a separate Code Interpreter container charge.

### Process a batch

1. Run [`node batch/index.js`](batch/index.js) once to upload [five sample requests](batch/requests.jsonl) and create a batch. Save the printed input file ID and batch ID. If you lose the response, check [your batches](https://platform.openai.com/batches) for the same `input_file_id` before running the script again. Each run can create a new billable batch.
2. Run [`node batch/retrieve_results.js batch_abc123`](batch/retrieve_results.js) with your batch ID. Repeat this command later if the batch is still running, or append `--wait` to poll every 30 seconds for up to 20 minutes. A batch can take up to 24 hours.

The script sends successful rows to standard output and diagnostics to standard error. To save the JSONL, append `> results.jsonl` to the retrieval command. Match rows by `custom_id` because [batch results can arrive out of order](https://developers.openai.com/api/docs/guides/batch). The script preserves available partial results and exits with a nonzero status for failed requests, cancelled or expired batches, and polling timeouts.

### Use an existing fine-tuned model

1. Run [`node fine_tuning/index.js`](fine_tuning/index.js) to list the fine-tuned models available to your project.
2. Run [`node fine_tuning/use_model.js "ft:..."`](fine_tuning/use_model.js), replacing `ft:...` with the full ID of a model that supports Chat Completions.

The Assistants API and self-serve fine-tuning jobs have [shut down](https://developers.openai.com/api/docs/deprecations). The math tutor now uses Responses and `previous_response_id` for conversation history. Fine-tuned models can still serve requests until their base model shuts down. Job IDs no longer work.

## Development

```sh
npm run check
npm test
npm run format
```

`npm run check` checks formatting, imports, and lint rules with [Biome](https://biomejs.dev/). `npm test` runs the examples against a local mock API using Node's test runner. Neither command needs an API key. Use `npm run format` to apply formatting and safe fixes.

[GitHub Actions](.github/workflows/ci.yml) runs both checks on Node 22, 24, and 26 for pull requests, pushes to `main`, and version tags. Pushing a tag such as `v1.2.3` publishes a GitHub release with generated notes and source archives after all checks pass.
