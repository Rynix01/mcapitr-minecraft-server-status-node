import MCAPITR = require("..");

const api = new MCAPITR({ timeoutMs: 10_000 });

async function verifyTypes(): Promise<void> {
  const health: MCAPITR.HealthResponse = await api.health();
  const status: MCAPITR.ServerStatusResponse = await api.serverStatus("mc.hypixel.net");
  const trends: MCAPITR.TrendResponse = await api.trends({ limit: 10 });
  const stats: MCAPITR.PlatformStatistics = await api.stats();
  const servers: MCAPITR.PopularServer[] = await api.popularServers();

  console.log(health.status, status.online, trends.meta.hasNext, stats.totalRequests, servers.length);

  const state: MCAPITR.ServerState = await api.simpleStatus("mc.hypixel.net", { bedrock: false });
  const players: string | null = await api.textField("mc.hypixel.net", "players");
  const mods: MCAPITR.ModDetail[] = status.mod_details ?? [];
  const fields: readonly MCAPITR.TextField[] = MCAPITR.TEXT_FIELDS;
  const queried = await api.serverStatus("mc.hypixel.net", { queryPort: 25575 });
  const auto = await api.serverStatus("play.example.net", { edition: "auto" });
  const history: MCAPITR.HistoryResponse = await api.history("mc.hypixel.net", { period: "7d" });
  const diagnostics: MCAPITR.DiagnosticsResponse = await api.diagnostics("mc.hypixel.net", { edition: "java" });
  const bulk: MCAPITR.BulkStatusResponse = await api.bulkStatus(["mc.hypixel.net", { address: "play.example.net:19132", bedrock: true }]);
  console.log(auto.query.edition, history.data.summary.observed_online_percentage, diagnostics.data.steps.length, bulk.data[0].status_code);
  const transport: "raknet" | "https" | "http" | undefined = status.transport;
  console.log(transport, status.latency_source, status.target?.port, status.serverGUID, status.gameMode);
  const map: string | null | undefined = queried.query_data?.map;
  console.log(map, queried.query_data?.players.list.length);
  console.log(state, players, mods.map((mod) => mod.version ?? "server-only"), fields.length);
}

const banner: string = api.serverBanner("mc.hypixel.net", { style: "panorama", transparent: true, textColor: "#111111" });
console.log(banner);

const icon: string = api.serverIcon("mc.hypixel.net", { size: 128, format: "webp" });
const widget: string = api.widget("mc.hypixel.net", "large", "dark", {
  showFavicon: true,
  statusIndicator: "badge",
});

void verifyTypes();
console.log(icon, widget);
