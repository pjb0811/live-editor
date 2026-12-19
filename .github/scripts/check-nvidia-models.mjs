#!/usr/bin/env node
// Calls each NVIDIA model candidate once with the repo's key and prints which
// ones answer (#843). Only a call with the key shows whether a model can be
// used: a model `GET /v1/models` lists can still answer 404 to it.
//
// Checks MODEL_CANDIDATES from nvidia-chat.mjs, or the comma-separated ids in
// NVIDIA_CHECK_MODELS. Exits non-zero only when none answers.
import {
  MODEL_CANDIDATES,
  REQUEST_TIMEOUT_MS,
  nvidiaChat,
  requireEnv,
} from './nvidia-chat.mjs';

const listed = (process.env.NVIDIA_CHECK_MODELS ?? '')
  .split(',')
  .map(id => id.trim())
  .filter(Boolean);
const models = listed.length > 0 ? listed : MODEL_CANDIDATES;

const checkModel = async (apiKey, model) => {
  const started = Date.now();

  try {
    const content = await nvidiaChat(
      apiKey,
      {
        // Room for a reasoning model to think before it answers.
        max_tokens: 512,
        messages: [{ role: 'user', content: 'Reply with the word ok.' }],
      },
      { candidates: [model] },
    );

    return { model, ok: true, ms: Date.now() - started, detail: content };
  } catch (error) {
    return {
      model,
      ok: false,
      ms: Date.now() - started,
      detail: error.message,
    };
  }
};

const main = async () => {
  const apiKey = requireEnv('NVIDIA_API_KEY');
  const results = [];

  for (const model of models) {
    results.push(await checkModel(apiKey, model));
  }

  console.log(`Timeout per request: ${REQUEST_TIMEOUT_MS} ms\n`);

  for (const { model, ok, ms, detail } of results) {
    const summary = detail.replace(/\s+/g, ' ').slice(0, 120);

    console.log(`${ok ? 'ok    ' : 'failed'} ${model} (${ms} ms): ${summary}`);
  }

  if (!results.some(result => result.ok)) {
    console.log('\nNo candidate answered.');
    process.exitCode = 1;
  }
};

await main();
