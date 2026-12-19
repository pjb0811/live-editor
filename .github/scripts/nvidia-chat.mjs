// Shared NVIDIA API Catalog chat helper.
// Imported by polish-release-notes.mjs and draft-changeset.mjs.
//
// Key behaviours
//   - Tries MODEL_CANDIDATES in order; moves to the next on 404/410 (gone),
//     on a network error, and when a request gets no answer in time.
//   - Retries 429/5xx with exponential backoff.
//   - Strips a leading <think>…</think> block from content defensively
//     (several NVIDIA-hosted reasoning models emit one into message.content).
//   - On total exhaustion, throws a descriptive error — callers decide whether
//     to surface it as ::warning:: or ::error::.

export const API_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

// Tried in order. First success wins; 404/410 advances to the next candidate.
// Override the whole list by setting NVIDIA_MODEL (single model, no fallback).
export const MODEL_CANDIDATES = process.env.NVIDIA_MODEL
  ? [process.env.NVIDIA_MODEL]
  : [
      // Only a call with the key shows whether a model can be used: a listed
      // model can still answer 404 to it (#843). Check the list with
      // check-nvidia-models.mjs, which the NVIDIA Models workflow runs.
      'qwen/qwen4-35b-a3b',
      'nvidia/nemotron-3.5-lightning-30b-a3b',
      'moonshotai/kimi-k3.1-pro',
      'nvidia/nemotron-3-ultra-550b-a55b',
      'stepfun-ai/step-5-preview',
      'thinkingmachines/inkling-2-small',
    ];

// How long one request may take before the next candidate is tried. Without
// it, a model that never answers holds the job until Node gives up, after
// five minutes (#843).
export const REQUEST_TIMEOUT_MS = 60_000;

const MAX_ATTEMPTS = 4;
const RETRY_BASE_DELAY_MS = 2000;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const GONE_STATUSES = new Set([404, 410]);

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Strip a leading <think>…</think> block that some reasoning-tuned models
 * emit into message.content (as opposed to the separate reasoning_content
 * field some models use instead). The block may span multiple lines.
 */
export function stripThinkBlock(text) {
  return text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i, '').trim();
}

/**
 * POST a single chat-completion request to one model with retry/backoff.
 * Returns the raw fetch Response (ok or not).
 * Throws only on network-level failures.
 */
async function fetchModel(model, apiKey, body, { timeoutMs, retryDelayMs }) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...body, model }),
      // A timeout throws, so it ends this model's attempts at once.
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.ok) return response;
    if (GONE_STATUSES.has(response.status)) return response; // caller advances candidate
    if (!RETRYABLE_STATUSES.has(response.status)) return response; // fail fast
    if (attempt === MAX_ATTEMPTS) return response;

    const delayMs = retryDelayMs * 2 ** (attempt - 1);
    console.error(
      `NVIDIA API [${model}] returned ${response.status}, retrying in ${delayMs}ms` +
      ` (attempt ${attempt}/${MAX_ATTEMPTS})...`,
    );
    await sleep(delayMs);
  }
}

/**
 * Send a chat-completion request, falling through MODEL_CANDIDATES on 404/410.
 *
 * @param {string}   apiKey  NVIDIA_API_KEY value
 * @param {object}   body    Request body fields (except `model`; that's injected here)
 * @param {object}   [options]
 * @param {string[]} [options.candidates]   Models to try, in order
 * @param {number}   [options.timeoutMs]    Limit for one request
 * @param {number}   [options.retryDelayMs] First backoff delay for 429/5xx
 * @returns {Promise<string>} Polished content string (think-block stripped)
 * @throws  {Error}          When all candidates are exhausted or the last one fails
 */
export async function nvidiaChat(
  apiKey,
  body,
  {
    candidates = MODEL_CANDIDATES,
    timeoutMs = REQUEST_TIMEOUT_MS,
    retryDelayMs = RETRY_BASE_DELAY_MS,
  } = {},
) {
  let lastError;

  for (const model of candidates) {
    let response;
    try {
      response = await fetchModel(model, apiKey, body, {
        timeoutMs,
        retryDelayMs,
      });
    } catch (err) {
      lastError = err;
      console.error(`NVIDIA API [${model}] network error: ${err.message} — trying next candidate`);
      continue;
    }

    if (GONE_STATUSES.has(response.status)) {
      const detail = await response.text().catch(() => '');
      console.error(
        `NVIDIA API [${model}] returned ${response.status} (model gone) — trying next candidate.\n  ${detail}`,
      );
      lastError = new Error(`Model gone: ${response.status} — ${detail}`);
      continue;
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `NVIDIA API [${model}] request failed: ${response.status} ${response.statusText} — ${detail}`,
      );
    }

    const json = await response.json();
    const raw = json.choices?.[0]?.message?.content;
    if (!raw) {
      throw new Error(
        `NVIDIA API [${model}] response missing choices[0].message.content`,
      );
    }

    const content = stripThinkBlock(raw);
    console.error(`NVIDIA API: used model ${model}`);
    return content;
  }

  throw lastError ?? new Error('All NVIDIA model candidates exhausted with no response');
}

export function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}
