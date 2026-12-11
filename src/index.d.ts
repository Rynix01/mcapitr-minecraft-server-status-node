/// <reference types="node" />

declare class MCAPITR {
  constructor(options?: MCAPITR.Options);

  static readonly TEXT_FIELDS: readonly MCAPITR.TextField[];
  static readonly EDITIONS: readonly MCAPITR.Edition[];
  static readonly HISTORY_PERIODS: readonly MCAPITR.HistoryPeriod[];

  readonly baseURL: string;
  readonly timeoutMs: number;

  health(): Promise<MCAPITR.HealthResponse>;
  serverStatus(address: string, options?: MCAPITR.ServerStatusOptions): Promise<MCAPITR.ServerStatusResponse>;
  simpleStatus(address: string, options?: MCAPITR.QueryModeOptions): Promise<MCAPITR.ServerState>;
  textField(address: string, field: MCAPITR.TextField, options?: MCAPITR.QueryModeOptions): Promise<string | null>;
  history(address: string, options?: MCAPITR.HistoryOptions): Promise<MCAPITR.HistoryResponse>;
  diagnostics(address: string, options?: MCAPITR.DiagnosticsOptions): Promise<MCAPITR.DiagnosticsResponse>;
  bulkStatus(servers: ReadonlyArray<string | MCAPITR.BulkServer>): Promise<MCAPITR.BulkStatusResponse>;
  trends(options?: MCAPITR.TrendOptions): Promise<MCAPITR.TrendResponse>;
  popularServers(options?: MCAPITR.TrendOptions): Promise<MCAPITR.PopularServer[]>;
  stats(): Promise<MCAPITR.PlatformStatistics>;

  serverIcon(address: string, options?: MCAPITR.ServerIconOptions): string;
  serverIconBuffer(address: string, options?: MCAPITR.ServerIconOptions): Promise<Buffer>;
  sharpIcon(address: string, options?: MCAPITR.SharpIconOptions): string;
  sharpIconBuffer(address: string, options?: MCAPITR.SharpIconOptions): Promise<Buffer>;
  serverBanner(address: string, options?: MCAPITR.BannerOptions): string;
  serverBannerBuffer(address: string, options?: MCAPITR.BannerOptions): Promise<Buffer>;
  motdBanner(motdText: string, options?: MCAPITR.MotdBannerOptions): string;
  motdBannerBuffer(motdText: string, options?: MCAPITR.MotdBannerOptions): Promise<Buffer>;
  widget(
    address: string,
    size?: MCAPITR.WidgetSize | "medium",
    theme?: MCAPITR.WidgetTheme,
    options?: MCAPITR.WidgetOptions,
  ): string;
}

declare namespace MCAPITR {
  type Fetch = typeof globalThis.fetch;
  type WidgetSize = "small" | "normal" | "large";
  type WidgetTheme = "dark" | "light";
  type HexColor = `#${string}`;
  type ServerState = "online" | "stale" | "offline";
  type TextField = "online" | "players" | "max_players" | "version" | "protocol" | "motd" | "ping";
  /** "auto" tries Java and Bedrock and answers with whichever responds; query.edition says which. */
  type Edition = "java" | "bedrock" | "legacy" | "auto";
  type HistoryPeriod = "24h" | "7d" | "30d";

  interface Options {
    baseURL?: string;
    timeoutMs?: number;
    fetch?: Fetch;
  }

  interface QueryModeOptions {
    legacy?: boolean;
    bedrock?: boolean;
    /** Replaces the legacy/bedrock flags; cannot be combined with them. */
    edition?: Edition;
  }

  interface HistoryOptions {
    period?: HistoryPeriod;
    bedrock?: boolean;
  }

  interface HistoryPoint {
    timestamp: string;
    samples: number;
    online_samples: number;
    offline_samples: number;
    average_players: number | null;
    min_players: number | null;
    max_players: number | null;
    average_ping: number | null;
  }

  interface HistoryTransition {
    timestamp: string;
    online: boolean;
  }

  interface HistoryResponse {
    success: boolean;
    data: {
      server_id: string | null;
      address: string;
      edition: "java" | "bedrock" | string;
      period: HistoryPeriod;
      from: string;
      to: string;
      bucket_seconds: number;
      summary: {
        samples: number;
        online_samples: number;
        offline_samples: number;
        /** Share of recorded observations that were online. Not time-based uptime. */
        observed_online_percentage: number | null;
        peak_players: number | null;
        covered_buckets: number;
        total_buckets: number;
        coverage_percentage: number;
      };
      points: HistoryPoint[];
      transitions: HistoryTransition[];
      measurement: string;
    };
  }

  interface DiagnosticsOptions {
    edition?: "java" | "bedrock" | "legacy";
  }

  interface DiagnosticStep {
    id: "dns" | "srv" | "transport" | "protocol" | string;
    state: "ok" | "failed" | "skipped" | "warning" | "unknown" | string;
    code: string;
    details?: Record<string, unknown>;
  }

  interface DiagnosticsResponse {
    success: boolean;
    data: {
      address: string;
      edition: string;
      state: "reachable" | "unreachable" | "inconclusive" | "blocked" | string;
      checked_at: string;
      duration_ms: number;
      target: { host: string; port: number };
      steps: DiagnosticStep[];
      server?: {
        connected: boolean;
        valid: boolean;
        code: string;
        latency_ms?: number | null;
        version?: string | null;
        players_online?: number | null;
        players_max?: number | null;
      } | null;
      scope: string;
    };
  }

  interface BulkServer {
    address: string;
    bedrock?: boolean;
    legacy?: boolean;
  }

  interface BulkStatusResult {
    address: string;
    /** 200 online, 404 offline, 400 rejected address, 500 failed check. */
    status_code: number;
    data: ServerStatusResponse | { error: string; [key: string]: unknown };
  }

  interface BulkStatusResponse {
    success: boolean;
    data: BulkStatusResult[];
    meta: { count: number };
  }

  interface ServerStatusOptions extends QueryModeOptions {
    /** Adds Java UDP Query data (software, plugins, query_data). The server must enable query. */
    query?: boolean;
    /** UDP port for Query when it differs from the game port; implies query: true. */
    queryPort?: number;
  }

  interface QueryData {
    port: number;
    map: string | null;
    game_type: string | null;
    game_id: string | null;
    version: string | null;
    players: { online: number | null; max: number | null; list: string[] };
  }

  interface Query {
    host: string;
    port: number;
    legacy: boolean;
    bedrock: boolean;
    /** The edition that answered; with edition "auto" this is the resolved one. */
    edition?: "java" | "bedrock" | "legacy";
  }

  interface PlayerSample {
    name: string;
    id?: string;
  }

  interface ServerPlayers {
    online: number;
    max: number;
    sample?: PlayerSample[];
  }

  interface ServerVersion {
    name: string;
    protocol: number;
    name_clean?: string;
  }

  interface ServerMotd {
    raw: string;
    clean: string;
    html: string;
    raw_lines?: string[];
    clean_lines?: string[];
    html_lines?: string[];
  }

  interface ModDetail {
    id: string;
    /** null for server-only mods */
    version: string | null;
  }

  interface HealthResponse {
    status: "OK" | string;
    timestamp: string;
    service: string;
    version: string;
  }

  interface ServerStatusResponse {
    query: Query;
    server_id?: string | null;
    ip_address?: string | null;
    /** ISO country of ip_address from MCAPI.TR's local GeoIP database (approximate). */
    ip_country?: string | null;
    icmp?: boolean | null;
    online: boolean;
    stale?: boolean;
    error?: string | null;
    checked_at?: string;
    version?: ServerVersion | null;
    players?: ServerPlayers | null;
    motd?: ServerMotd | null;
    favicon?: string | null;
    srvRecord?: unknown | null;
    roundTripLatency?: number | null;
    reason_code?: string | null;
    observed_at?: string | null;
    last_attempt_at?: string;
    cache_expires_at?: string;
    mods?: string[];
    mod_details?: ModDetail[];
    plugins?: string[];
    software?: string;
    query_data?: QueryData;
    /** Java 26.4+: the owner's status-contact-details text, when the server sends it. */
    contact?: string;
    /** How roundTripLatency was measured; "connect" is the TCP connect time of a NetherNet answer. */
    latency_source?: "pong" | "status" | "connect";
    /** IP and port that were queried, after SRV resolution. */
    target?: { ip?: string; port?: number } | null;
    /** Bedrock only: "raknet" for the UDP ping, "https" or "http" for a NetherNet /v1/join answer. */
    transport?: "raknet" | "https" | "http";
    /** Bedrock only: "MCPE" or "MCEE". */
    edition?: string;
    /** Bedrock only; null for NetherNet answers, like serverID and the ports. */
    serverGUID?: string | null;
    serverID?: string | null;
    gameMode?: string | null;
    gameModeID?: number;
    portIPv4?: number | null;
    portIPv6?: number | null;
    [key: string]: unknown;
  }

  interface TrendOptions {
    limit?: number;
    cursor?: string;
  }

  interface PopularServer {
    server_id: string;
    hostname: string;
    address: string;
    port: number;
    edition: "java" | "bedrock";
    trend_score: number;
    daily_growth: number;
    is_online: true;
    stale: false;
    checked_at: string;
    players_online: number;
    players_max: number;
    version: string | null;
    favicon: string | null;
    record_players: number;
    uptime_percentage: number;
  }

  interface TrendResponse {
    success: true;
    data: PopularServer[];
    meta: {
      nextCursor: string | null;
      hasNext: boolean;
      limit: number;
    };
  }

  interface RecentCheck {
    address: string;
    timestamp: string;
    online: boolean;
    players?: ServerPlayers | null;
    version?: ServerVersion | null;
    favicon?: string | null;
  }

  interface PlatformStatistics {
    totalRequests: number;
    apiRequests: number;
    serverQueries: number;
    totalChecks: number;
    onlineServers: number;
    offlineServers: number;
    activePlayers: number;
    recentChecks: RecentCheck[];
    onlineRate: number;
  }

  interface ServerIconOptions extends QueryModeOptions {
    size?: number;
    format?: "png" | "webp";
  }

  interface SharpIconOptions extends QueryModeOptions {
    size?: number;
  }

  interface BannerOptions {
    size?: WidgetSize;
    style?: "modern" | "classic" | "panorama";
    textColor?: HexColor;
    accentColor?: HexColor;
    showFavicon?: boolean;
    showMotd?: boolean;
    showPing?: boolean;
    borderRadius?: number;
    /** Leaves out the template background; pair with a dark textColor on light pages. */
    transparent?: boolean;
    /** UUID of a saved banner-editor design. */
    layout?: string;
  }

  interface MotdBannerOptions {
    textColor?: HexColor;
    accentColor?: HexColor;
  }

  interface WidgetOptions {
    showPlayers?: boolean;
    showVersion?: boolean;
    showMotd?: boolean;
    showLatency?: boolean;
    showFavicon?: boolean;
    showProtocol?: boolean;
    showBorder?: boolean;
    bgColor?: HexColor;
    textColor?: HexColor;
    onlineColor?: HexColor;
    offlineColor?: HexColor;
    gradientBg?: boolean;
    gradientFrom?: HexColor;
    gradientTo?: HexColor;
    statusIndicator?: "dot" | "text" | "badge" | "none";
    iconSize?: "small" | "medium" | "large";
    font?: "Inter" | "Roboto" | "Poppins" | "Montserrat" | "Outfit";
    textAlign?: "left" | "center" | "right";
    customHeight?: number | `${number}px`;
    borderRadius?: number;
    borderWidth?: number;
    borderColor?: HexColor;
    hoverEffect?: boolean;
    glowEffect?: boolean;
    glowColor?: HexColor;
    boxShadow?: boolean;
    shadowColor?: HexColor;
    playerBarStyle?: "default" | "gradient" | "striped" | "animated";
    playerBarColor?: HexColor;
    motdColor?: HexColor;
    versionColor?: HexColor;
    pingColor?: HexColor;
    animateStatus?: boolean;
  }

  class MCAPIError extends Error {
    readonly status: number | null;
    readonly code: string | null;
    readonly url: string | null;
    readonly data: unknown;
  }
}

export = MCAPITR;
