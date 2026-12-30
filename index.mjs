/**
 * Giky API provider for Vercel AI SDK (ImageModelV1-compatible + video/audio task runner).
 * Zero external runtime dependencies. Docs: https://gikyapi.com/docs/client-libraries/
 */

export const DEFAULT_BASE_URL = "https://gikyapi.com";
const TERMINAL = new Set(["succeeded", "completed", "failed", "canceled", "cancelled"]);

function makeUuid() {
  return globalThis.crypto?.randomUUID?.() ?? `giky-aisdk-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function submitAndPoll({ baseUrl, apiKey, fetchImpl, model, operation, input, pollIntervalMs = 2000, timeoutMs = 300000, abortSignal }) {
  if (!apiKey) throw new Error("Missing GIKY_API_KEY for gikyapi-ai-sdk-provider.");
  const headers = {
    "Accept": "application/json",
    "Content-Type": "application/json",
    "Authorization": `Bearer ${apiKey}`,
    "Idempotency-Key": makeUuid(),
    "User-Agent": "gikyapi-ai-sdk-provider/1.0.0",
  };
  const body = { model, input };
  if (operation) body.operation = operation;

  const createRes = await fetchImpl(`${baseUrl}/v1/tasks`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: abortSignal,
  });
  const created = await createRes.json();
  if (!createRes.ok) {
    throw new Error(created?.error?.message || created?.message || `Giky API HTTP ${createRes.status}`);
  }
  const taskId = created.task_id || created.id;
  if (!taskId) return created;

  const deadline = Date.now() + timeoutMs;
  while (true) {
    const pollRes = await fetchImpl(`${baseUrl}/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { "Accept": "application/json", "Authorization": `Bearer ${apiKey}`, "User-Agent": "gikyapi-ai-sdk-provider/1.0.0" },
      signal: abortSignal,
    });
    const task = await pollRes.json();
    if (!pollRes.ok) {
      throw new Error(task?.error?.message || task?.message || `Giky API poll HTTP ${pollRes.status}`);
    }
    const status = String(task.status || "").toLowerCase();
    if (TERMINAL.has(status)) {
      if (status === "failed" || status === "canceled" || status === "cancelled") {
        throw new Error(`Giky API task ${taskId} ${status}: ${task.error?.message || task.error || "unknown error"}`);
      }
      return task;
    }
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for Giky API task ${taskId}`);
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }
}

function extractUrls(task) {
  const candidates = [];
  if (Array.isArray(task?.outputs)) {
    for (const item of task.outputs) {
      if (typeof item === "string") candidates.push(item);
      else if (item?.url) candidates.push(item.url);
    }
  }
  if (typeof task?.output_url === "string") candidates.push(task.output_url);
  if (typeof task?.result?.url === "string") candidates.push(task.result.url);
  return candidates;
}

export function createGikyApi({
  apiKey = typeof process !== "undefined" ? process.env?.GIKY_API_KEY || "" : "",
  baseUrl = DEFAULT_BASE_URL,
  fetch: fetchImpl = globalThis.fetch,
  pollIntervalMs = 2000,
  timeoutMs = 300000,
} = {}) {
  const cleanBase = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");

  function imageModel(modelId, settings = {}) {
    return {
      specificationVersion: "v1",
      provider: "gikyapi.image",
      modelId,
      maxImagesPerCall: 1,
      async doGenerate({ prompt, aspectRatio, size, seed, providerOptions, abortSignal }) {
        const input = { prompt, ...(providerOptions?.gikyapi || {}), ...(settings.defaultInput || {}) };
        if (aspectRatio) input.aspect_ratio = aspectRatio;
        if (size) input.size = size;
        if (seed !== undefined) input.seed = seed;

        const task = await submitAndPoll({
          baseUrl: cleanBase,
          apiKey,
          fetchImpl,
          model: modelId,
          operation: settings.operation || "text-to-image",
          input,
          pollIntervalMs,
          timeoutMs,
          abortSignal,
        });
        const urls = extractUrls(task);
        const images = [];
        for (const u of urls) {
          const r = await fetchImpl(u, { signal: abortSignal });
          const buf = new Uint8Array(await r.arrayBuffer());
          images.push(buf);
        }
        return {
          images,
          warnings: [],
          response: { timestamp: new Date(), modelId, headers: {} },
          providerMetadata: { gikyapi: { taskId: task.task_id || task.id, urls, task } },
        };
      },
    };
  }

  function videoModel(modelId, settings = {}) {
    return {
      provider: "gikyapi.video",
      modelId,
      async doGenerate({ prompt, input = {}, operation, abortSignal } = {}) {
        const merged = { ...(prompt ? { prompt } : {}), ...(settings.defaultInput || {}), ...input };
        const task = await submitAndPoll({
          baseUrl: cleanBase,
          apiKey,
          fetchImpl,
          model: modelId,
          operation: operation || settings.operation || "text-to-video",
          input: merged,
          pollIntervalMs,
          timeoutMs,
          abortSignal,
        });
        return { urls: extractUrls(task), task };
      },
    };
  }

  return {
    provider: "gikyapi",
    image: imageModel,
    imageModel,
    video: videoModel,
    videoModel,
  };
}

export const gikyapi = createGikyApi();
export default createGikyApi;
