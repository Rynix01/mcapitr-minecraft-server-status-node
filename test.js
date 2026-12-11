const test = require("node:test");
const assert = require("node:assert/strict");
const MCAPITR = require(".");
const { MCAPIError } = require(".");

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  };
}

test("uses the canonical v1 API and exports CommonJS helpers", () => {
  const api = new MCAPITR();
  assert.equal(api.baseURL, "https://mcapi.tr/api/v1");
  assert.equal(require(".").MCAPITR, MCAPITR);
  assert.equal(typeof MCAPIError, "function");
});

test("generates encoded media URLs with supported options", () => {
  const api = new MCAPITR({ baseURL: "https://example.test/api/v1/" });
  assert.equal(
    api.serverIcon("play.example.net:19132", { size: 128, format: "webp", bedrock: true }),
    "https://example.test/api/v1/icon/dynamic?address=play.example.net%3A19132&size=128&format=webp&bedrock=true",
  );
  assert.equal(
    api.sharpIcon("play.example.net", { size: 256 }),
    "https://example.test/api/v1/icon/sharp?address=play.example.net&size=256",
  );
  assert.equal(
    api.serverBanner("play.example.net:25565", { size: "large", accentColor: "#10B981" }),
    "https://example.test/api/v1/banner/play.example.net%3A25565?size=large&accentColor=%2310B981",
  );
  assert.equal(
    api.widget("play.example.net", "medium", "light", { showFavicon: false }),
    "https://example.test/api/v1/widget/normal/play.example.net?theme=light&showFavicon=false",
  );
});

test("validates required text inputs", () => {
  const api = new MCAPITR();
  assert.throws(() => api.serverIcon("  "), /non-empty string/);
  assert.throws(() => api.motdBanner("  "), /motdText must be a non-empty string/);
});

test("serverStatus sends encoded address and explicit query options", async () => {
  let requestedUrl = "";
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url) => {
      requestedUrl = String(url);
      return jsonResponse({ online: true, query: {} });
    },
  });

  await api.serverStatus("play.example.net:25565", { legacy: true });
  assert.equal(requestedUrl, "https://example.test/api/v1/status/play.example.net%3A25565?legacy=true");
});

test("exposes health, trends, stats and the backwards-compatible popular list", async () => {
  const requestedUrls = [];
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url) => {
      requestedUrls.push(String(url));
      if (String(url).endsWith("/status")) return jsonResponse({ status: "OK" });
      if (String(url).includes("/trends")) {
        return jsonResponse({ success: true, data: [{ hostname: "play.example.net" }], meta: { hasNext: false } });
      }
      return jsonResponse({ totalRequests: 1 });
    },
  });

  assert.equal((await api.health()).status, "OK");
  assert.equal((await api.trends({ limit: 20 })).data[0].hostname, "play.example.net");
  assert.deepEqual(await api.popularServers(), [{ hostname: "play.example.net" }]);
  assert.equal((await api.stats()).totalRequests, 1);
  assert.deepEqual(requestedUrls, [
    "https://example.test/api/v1/status",
    "https://example.test/api/v1/trends?limit=20",
    "https://example.test/api/v1/trends",
    "https://example.test/api/v1/stats",
  ]);
});

test("preserves HTTP status and API error data", async () => {
  const api = new MCAPITR({
    fetch: async () => jsonResponse({ error: "Server is offline", query: { host: "offline.example" } }, 404),
  });

  await assert.rejects(
    api.serverStatus("offline.example"),
    (error) => {
      assert.ok(error instanceof MCAPIError);
      assert.equal(error.status, 404);
      assert.equal(error.message, "Server is offline");
      assert.equal(error.data.query.host, "offline.example");
      return true;
    },
  );
});

test("downloads media as a Buffer", async () => {
  const api = new MCAPITR({
    fetch: async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => Uint8Array.from([1, 2, 3]).buffer,
    }),
  });

  assert.deepEqual(await api.serverIconBuffer("play.example.net"), Buffer.from([1, 2, 3]));
});

function textResponse(body, status = 200, headers = {}) {
  const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => lower[String(name).toLowerCase()] ?? null },
    text: async () => body,
  };
}

test("simpleStatus reads the state header and treats offline as a value", async () => {
  const cases = [
    [200, { "X-MCAPI-State": "online" }, "online"],
    [200, { "x-mcapi-state": "stale" }, "stale"],
    [404, { "X-MCAPI-State": "offline" }, "offline"],
    [200, {}, "online"],
    [404, {}, "offline"],
  ];
  for (const [status, headers, expected] of cases) {
    const api = new MCAPITR({ fetch: async () => textResponse(status === 200 ? "online" : "offline", status, headers) });
    assert.equal(await api.simpleStatus("play.example.net"), expected);
  }
  let requestedUrl = "";
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url) => {
      requestedUrl = String(url);
      return textResponse("online", 200, { "X-MCAPI-State": "online" });
    },
  });
  await api.simpleStatus(" play.example.net:19132 ", { bedrock: true });
  assert.equal(requestedUrl, "https://example.test/api/v1/simple/play.example.net%3A19132?bedrock=true");
});

test("textField returns values, null for unreported and rejects offline servers", async () => {
  const urls = [];
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url) => {
      urls.push(String(url));
      return textResponse("Paper 1.21.4");
    },
  });
  assert.equal(await api.textField("mc.example.net", "version", { legacy: true }), "Paper 1.21.4");
  assert.equal(urls[0], "https://example.test/api/v1/text/mc.example.net/version?legacy=true");

  assert.equal(await new MCAPITR({ fetch: async () => textResponse("unavailable", 404) }).textField("mc.example.net", "ping"), null);
  assert.equal(await new MCAPITR({ fetch: async () => textResponse("false") }).textField("mc.example.net", "online"), "false");

  await assert.rejects(
    new MCAPITR({ fetch: async () => textResponse("offline", 404) }).textField("offline.example.net", "players"),
    (error) => error instanceof MCAPIError && error.status === 404 && error.message === "offline",
  );
  await assert.rejects(api.textField("mc.example.net", "favicon"), /field must be one of/);
  assert.deepEqual([...MCAPITR.TEXT_FIELDS], ["online", "players", "max_players", "version", "protocol", "motd", "ping"]);
});

test("plain-text errors keep their message; HTML error pages do not leak into it", async () => {
  await assert.rejects(
    new MCAPITR({ fetch: async () => textResponse("invalid address", 400) }).simpleStatus("127.0.0.1"),
    (error) => error instanceof MCAPIError && error.status === 400 && error.message === "invalid address",
  );
  await assert.rejects(
    new MCAPITR({ fetch: async () => textResponse("<html>Bad gateway</html>", 502) }).textField("mc.example.net", "players"),
    (error) => error.status === 502 && error.message === "MCAPI.TR request failed with HTTP 502",
  );
  await assert.rejects(
    new MCAPITR({ fetch: async () => textResponse(JSON.stringify({ status: "error", error: "Rate limit exceeded" }), 429) }).simpleStatus("mc.example.net"),
    (error) => error.status === 429 && error.message === "Rate limit exceeded",
  );
});

test("banner URLs pass the transparent option and panorama style through", () => {
  const api = new MCAPITR({ baseURL: "https://example.test/api/v1" });
  assert.equal(
    api.serverBanner("mc.example.net", { style: "panorama", transparent: true, textColor: "#111111" }),
    "https://example.test/api/v1/banner/mc.example.net?style=panorama&transparent=true&textColor=%23111111",
  );
});

test("serverStatus can request Java Query, with queryPort turning it on", async () => {
  const urls = [];
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url) => {
      urls.push(String(url));
      return jsonResponse({ online: true, query: {}, query_data: { port: 25575, map: "world", players: { list: ["Alice"] } } });
    },
  });
  await api.serverStatus("mc.example.net", { query: true });
  const status = await api.serverStatus("mc.example.net", { queryPort: 25575 });
  assert.deepEqual(urls, [
    "https://example.test/api/v1/status/mc.example.net?query=true",
    "https://example.test/api/v1/status/mc.example.net?query=true&queryPort=25575",
  ]);
  assert.equal(status.query_data.map, "world");
  for (const queryPort of [0, 65536, 1.5, "25575"]) {
    await assert.rejects(api.serverStatus("mc.example.net", { queryPort }), /queryPort must be an integer/);
  }
});

test("edition replaces the legacy/bedrock flags and is validated", async () => {
  const urls = [];
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url) => {
      urls.push(String(url));
      return jsonResponse({ online: true, query: { edition: "bedrock" } });
    },
  });
  await api.serverStatus("play.example.net", { edition: "auto" });
  assert.equal(urls[0], "https://example.test/api/v1/status/play.example.net?edition=auto");
  await assert.rejects(api.serverStatus("play.example.net", { edition: "pocket" }), /edition must be one of/);
  await assert.rejects(api.serverStatus("play.example.net", { edition: "java", bedrock: true }), /not both/);
  assert.deepEqual([...MCAPITR.EDITIONS], ["java", "bedrock", "legacy", "auto"]);
});

test("history and diagnostics send period and edition", async () => {
  const urls = [];
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url) => {
      urls.push(String(url));
      return jsonResponse({ success: true, data: { summary: {}, points: [], steps: [] } });
    },
  });
  await api.history("play.example.net:19132", { period: "7d", bedrock: true });
  await api.history("mc.example.net");
  await api.diagnostics("mc.example.net", { edition: "bedrock" });
  await api.diagnostics("mc.example.net");
  assert.deepEqual(urls, [
    "https://example.test/api/v1/history/play.example.net%3A19132?period=7d&bedrock=true",
    "https://example.test/api/v1/history/mc.example.net?period=24h",
    "https://example.test/api/v1/diagnostics/mc.example.net?edition=bedrock",
    "https://example.test/api/v1/diagnostics/mc.example.net?edition=java",
  ]);
  await assert.rejects(api.history("mc.example.net", { period: "1y" }), /period must be one of/);
  await assert.rejects(api.diagnostics("mc.example.net", { edition: "auto" }), /edition must be one of/);
});

test("bulkStatus posts a JSON server list and keeps offline entries as data", async () => {
  let request;
  const api = new MCAPITR({
    baseURL: "https://example.test/api/v1",
    fetch: async (url, init) => {
      request = { url: String(url), init };
      return jsonResponse({
        success: true,
        data: [
          { address: "mc.example.net", status_code: 200, data: { online: true } },
          { address: "down.example.net", status_code: 404, data: { online: false } },
        ],
        meta: { count: 2 },
      });
    },
  });
  const result = await api.bulkStatus([" mc.example.net ", { address: "down.example.net:19132", bedrock: true }]);
  assert.equal(request.url, "https://example.test/api/v1/status/bulk");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(request.init.body), {
    servers: [{ address: "mc.example.net" }, { address: "down.example.net:19132", bedrock: true }],
  });
  assert.equal(result.data[1].status_code, 404);
  await assert.rejects(api.bulkStatus([]), /1 to 50 entries/);
  await assert.rejects(api.bulkStatus(Array(51).fill("mc.example.net")), /1 to 50 entries/);
  await assert.rejects(api.bulkStatus([{ address: "a.example.net", legacy: true, bedrock: true }]), /both legacy and bedrock/);
});
