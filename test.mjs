import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createGikyApi } from "./index.mjs";

test("createGikyApi imageModel generates image bytes compatible with Vercel AI SDK", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/v1/tasks" && req.method === "POST") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ task_id: "img_1", status: "queued" }));
      return;
    }
    if (req.url === "/v1/tasks/img_1") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ task_id: "img_1", status: "succeeded", outputs: [`http://127.0.0.1:${server.address().port}/asset.png`] }));
      return;
    }
    if (req.url === "/asset.png") {
      res.setHeader("Content-Type", "image/png");
      res.end(Buffer.from([137, 80, 78, 71]));
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const provider = createGikyApi({ apiKey: "gk_test", baseUrl: `http://127.0.0.1:${server.address().port}`, pollIntervalMs: 10 });
    const model = provider.imageModel("nano-banana-3");
    const out = await model.doGenerate({ prompt: "minimalist studio bottle" });
    assert.equal(out.images.length, 1);
    assert.equal(out.images[0][0], 137);
    assert.equal(out.providerMetadata.gikyapi.taskId, "img_1");
  } finally {
    server.close();
  }
});
