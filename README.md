# MCAPI.TR Node.js SDK

The official, typed and zero-dependency Node.js client for the [MCAPI.TR Minecraft Server Status API](https://mcapi.tr/api-docs).

It supports Java, legacy Java and Bedrock server queries, discovery endpoints, platform statistics, icons, banners and embeddable widgets.

Bedrock servers that use NetherNet and no longer answer the RakNet ping are supported too ([how it works](https://mcapi.tr/bedrock-nethernet)).

## Installation

```bash
npm install mcapitr
```

Node.js 18 or newer is required.

## Quick start

```javascript
const MCAPITR = require("mcapitr");

const api = new MCAPITR();
const status = await api.serverStatus("mc.hypixel.net");

console.log(status.online);
console.log(status.players?.online);
```

ES modules can use the CommonJS default export:

```javascript
import MCAPITR from "mcapitr";

const api = new MCAPITR();
```

## Java, Bedrock and legacy queries

```javascript
const java = await api.serverStatus("mc.hypixel.net");
const bedrock = await api.serverStatus("play.example.net:19132", { bedrock: true });
const legacy = await api.serverStatus("old.example.net", { legacy: true });
// "auto" tries Java and Bedrock; status.query.edition says which one answered.
const either = await api.serverStatus("play.example.net", { edition: "auto" });
```

`edition` (`java`, `bedrock`, `legacy`, `auto`) replaces the `legacy`/`bedrock` flags and
cannot be combined with them. An offline server rejects with an `MCAPIError` whose
`status` is 404 and whose `data` holds the offline response.

The canonical API base URL is `https://mcapi.tr/api/v1`. Override it or the request timeout when needed:

```javascript
const api = new MCAPITR({
  baseURL: "https://mcapi.tr/api/v1",
  timeoutMs: 10_000,
});
```

## Java Query

Servers with `enable-query=true` can return software, plugins, the map and the full
player list. Pass `queryPort` when Query listens on a different UDP port (it turns
Query on):

```javascript
const status = await api.serverStatus("mc.example.net", { query: true });
const other = await api.serverStatus("mc.example.net", { queryPort: 25575 });
console.log(status.software, status.plugins, status.query_data?.map, status.query_data?.players.list);
```

## Plain-text status

For uptime checks, overlays and bots that need one value instead of JSON:

```javascript
const state = await api.simpleStatus("mc.hypixel.net");          // "online", "stale" or "offline"
const players = await api.textField("mc.hypixel.net", "players"); // "52184"
const ping = await api.textField("mc.hypixel.net", "ping");       // null if not reported
```

`simpleStatus` resolves to `"offline"` instead of rejecting. `"stale"` is the last
successful answer, kept while an outage is not yet confirmed. `textField` accepts
the names in `MCAPITR.TEXT_FIELDS` (`online`, `players`, `max_players`, `version`,
`protocol`, `motd`, `ping`); for an offline server it rejects with an `MCAPIError`
(status 404), except `"online"`, which resolves to `"false"`.

## Forge mods

Java status responses include `mods` (mod IDs) and `mod_details` with versions when
a Forge server advertises them:

```javascript
const status = await api.serverStatus("modded.example.net");
for (const mod of status.mod_details ?? []) {
  console.log(mod.id, mod.version); // version is null for server-only mods
}
```

## History, diagnostics and bulk status

```javascript
// Recorded observations, bucketed. observed_online_percentage is the share of
// recorded observations that were online, not time-based uptime.
const history = await api.history("mc.hypixel.net", { period: "7d" }); // 24h, 7d, 30d
console.log(history.data.summary.observed_online_percentage, history.data.points.length);

// DNS, SRV, TCP/UDP and protocol steps from the MCAPI.TR probe location.
const report = await api.diagnostics("mc.hypixel.net", { edition: "java" });
for (const step of report.data.steps) console.log(step.id, step.state, step.code);

// Up to 50 servers per request. Offline entries come back with status_code 404.
const bulk = await api.bulkStatus([
  "mc.hypixel.net",
  { address: "play.example.net:19132", bedrock: true },
]);
for (const entry of bulk.data) console.log(entry.address, entry.status_code);
```

## Discovery and statistics

```javascript
const health = await api.health();
const firstPage = await api.trends({ limit: 20 });
const statistics = await api.stats();

for (const server of firstPage.data) {
  console.log(server.address, server.players_online);
}

if (firstPage.meta.hasNext) {
  const nextPage = await api.trends({
    limit: 20,
    cursor: firstPage.meta.nextCursor,
  });
}
```

`popularServers(options)` remains available for backwards compatibility and returns only the `data` array from `trends(options)`.

## Media URLs and buffers

URL helpers do not make a network request:

```javascript
const iconUrl = api.serverIcon("mc.hypixel.net", {
  size: 128,
  format: "webp",
});

const bannerUrl = api.serverBanner("mc.hypixel.net", {
  size: "large",
  accentColor: "#10B981",
  showPing: true,
});

const widgetUrl = api.widget("mc.hypixel.net", "large", "dark", {
  showFavicon: true,
  statusIndicator: "badge",
});

const motdUrl = api.motdBanner("&aWelcome to &bMy Server!");

// No template background; on light pages use a dark text colour.
const clearBannerUrl = api.serverBanner("mc.hypixel.net", {
  style: "panorama",
  transparent: true,
  textColor: "#111111",
});
```

The matching methods download the generated media as a native `Buffer`:

```javascript
const icon = await api.serverIconBuffer("mc.hypixel.net", { size: 128 });
const banner = await api.serverBannerBuffer("mc.hypixel.net", { size: "large" });
const motd = await api.motdBannerBuffer("&aWelcome!");
```

## Errors

HTTP, timeout and connection errors are represented by `MCAPIError`. The error keeps the HTTP status and parsed API response when available.

```javascript
const { MCAPIError } = require("mcapitr");

try {
  await api.serverStatus("offline.example.net");
} catch (error) {
  if (error instanceof MCAPIError) {
    console.error(error.status, error.message, error.data);
  }
}
```

## TypeScript

Type declarations ship with the package and cover the current status, trends, statistics and media contracts.

```typescript
import MCAPITR = require("mcapitr");

const api = new MCAPITR();
const server: MCAPITR.ServerStatusResponse = await api.serverStatus("mc.hypixel.net");
```

## Changelog

**2.3.1**: Types for `transport` (`raknet`, `https`, `http`), `latency_source`, `target`
and the Bedrock fields (`serverGUID`, `gameMode`, …) in `ServerStatusResponse`. No runtime change.

**2.3.0**: `history()`, `diagnostics()` and `bulkStatus()`; the `edition` option
(`java`, `bedrock`, `legacy`, `auto`) for `serverStatus`, `simpleStatus` and
`textField`; `MCAPITR.EDITIONS`, `MCAPITR.HISTORY_PERIODS` and `query.edition` in the types.

**2.2.0**: `simpleStatus()` and `textField()` for the plain-text endpoints,
`MCAPITR.TEXT_FIELDS`, the `transparent` option and `panorama` style in the banner
types, and `mod_details`, `mods`, `plugins`, `software` and freshness fields in
`ServerStatusResponse`. `serverStatus` accepts `query` and `queryPort`; responses
type `query_data` (map, game type, version, player list).

## License

MIT
