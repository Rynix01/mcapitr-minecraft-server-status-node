const MCAPIError = require("./errors");

const DEFAULT_BASE_URL = "https://mcapi.tr/api/v1";
const DEFAULT_TIMEOUT_MS = 15_000;
const TEXT_FIELDS = Object.freeze(["online", "players", "max_players", "version", "protocol", "motd", "ping"]);
const SERVER_STATES = ["online", "stale", "offline"];
const EDITIONS = Object.freeze(["java", "bedrock", "legacy", "auto"]);
const HISTORY_PERIODS = Object.freeze(["24h", "7d", "30d"]);
const BULK_LIMIT = 50;

class MCAPITR {
  constructor(options = {}) {
    this.baseURL = String(options.baseURL || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = Number.isFinite(options.timeoutMs)
      ? Math.max(1, Number(options.timeoutMs))
      : DEFAULT_TIMEOUT_MS;
    this.fetch = options.fetch || globalThis.fetch;

    if (typeof this.fetch !== "function") {
      throw new TypeError("A fetch implementation is required (Node.js 18 or newer).");
    }
  }

  _address(address) {
    if (typeof address !== "string" || !address.trim()) {
      throw new TypeError("address must be a non-empty string");
    }
    return address.trim();
  }

  _text(value, name) {
    if (typeof value !== "string" || !value.trim()) {
      throw new TypeError(`${name} must be a non-empty string`);
    }
    return value.trim();
  }

  _url(endpoint, options = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(options)) {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, String(value));
      }
    }
    const query = params.toString();
    return `${this.baseURL}${endpoint}${query ? `?${query}` : ""}`;
  }

  async _send(endpoint, options, accept, read, body) {
    const url = this._url(endpoint, options);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const init = { headers: { Accept: accept }, signal: controller.signal };
    if (body !== undefined) {
      init.method = "POST";
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    try {
      const response = await this.fetch(url, init);
      return await read(response, url);
    } catch (error) {
      if (error instanceof MCAPIError) throw error;
      if (error?.name === "AbortError") {
        throw new MCAPIError(`MCAPI.TR request timed out after ${this.timeoutMs}ms`, {
          code: "ETIMEDOUT",
          url,
          cause: error,
        });
      }
      throw new MCAPIError(`MCAPI.TR request failed: ${error?.message || String(error)}`, {
        code: error?.code,
        url,
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async _request(endpoint, options = {}, responseType = "json", body) {
    const accept = responseType === "json" ? "application/json" : "*/*";
    return this._send(endpoint, options, accept, async (response, url) => {
      if (responseType === "buffer") {
        if (!response.ok) {
          throw new MCAPIError(`MCAPI.TR request failed with HTTP ${response.status}`, {
            status: response.status,
            url,
          });
        }
        return Buffer.from(await response.arrayBuffer());
      }

      const rawBody = await response.text();
      let data = null;
      if (rawBody) {
        try {
          data = JSON.parse(rawBody);
        } catch {
          throw new MCAPIError("MCAPI.TR returned an invalid JSON response", {
            status: response.status,
            url,
          });
        }
      }

      if (!response.ok) {
        const message = data?.error || data?.message || `MCAPI.TR request failed with HTTP ${response.status}`;
        throw new MCAPIError(message, { status: response.status, url, data });
      }

      return data;
    }, body);
  }

  // Plain-text endpoints: 404 is an answer (offline / unavailable), not an error.
  async _requestText(endpoint, options = {}) {
    return this._send(endpoint, options, "text/plain", async (response, url) => {
      const body = await response.text();
      if (response.status !== 200 && response.status !== 404) {
        let data = null;
        try {
          data = JSON.parse(body);
        } catch {
          // Errors from these endpoints are short text such as "invalid address".
        }
        const text = body.trim();
        const plain = !data && text && text.length <= 200 && !text.includes("<") ? text : "";
        const message = data?.error || data?.message || plain || `MCAPI.TR request failed with HTTP ${response.status}`;
        throw new MCAPIError(message, { status: response.status, url, data: data ?? (plain || null) });
      }
      const state = typeof response.headers?.get === "function" ? response.headers.get("x-mcapi-state") : null;
      return { status: response.status, body, state, url };
    });
  }

  _modeQuery(options) {
    const query = {};
    if (options.edition !== undefined) {
      if (!EDITIONS.includes(options.edition)) {
        throw new TypeError(`edition must be one of: ${EDITIONS.join(", ")}`);
      }
      if (options.legacy || options.bedrock) {
        throw new TypeError("Use edition or the legacy/bedrock flags, not both");
      }
      query.edition = options.edition;
      return query;
    }
    if (options.legacy !== undefined) query.legacy = Boolean(options.legacy);
    if (options.bedrock !== undefined) query.bedrock = Boolean(options.bedrock);
    return query;
  }

  async health() {
    return this._request("/status");
  }

  async serverStatus(address, options = {}) {
    const query = this._modeQuery(options);
    // Java UDP Query (software, plugins, map, player list). A queryPort turns it on.
    if (options.queryPort !== undefined) {
      const port = options.queryPort;
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new TypeError("queryPort must be an integer between 1 and 65535");
      }
      query.query = true;
      query.queryPort = port;
    } else if (options.query !== undefined) {
      query.query = Boolean(options.query);
    }
    return this._request(`/status/${encodeURIComponent(this._address(address))}`, query);
  }

  /**
   * "online", "stale" or "offline" from /simple/{address}. An offline server is a
   * return value, not an error. "stale" is the last successful answer, kept while
   * an outage is not yet confirmed.
   */
  async simpleStatus(address, options = {}) {
    const { status, state } = await this._requestText(
      `/simple/${encodeURIComponent(this._address(address))}`,
      this._modeQuery(options),
    );
    const normalized = typeof state === "string" ? state.trim().toLowerCase() : "";
    if (SERVER_STATES.includes(normalized)) return normalized;
    return status === 200 ? "online" : "offline";
  }

  /**
   * One value as text from /text/{address}/{field}. Resolves to null when the server
   * is online but did not report the value; rejects with MCAPIError (status 404) when
   * it is offline, except field "online", which resolves to "false".
   */
  async textField(address, field, options = {}) {
    if (!TEXT_FIELDS.includes(field)) {
      throw new TypeError(`field must be one of: ${TEXT_FIELDS.join(", ")}`);
    }
    const { status, body, url } = await this._requestText(
      `/text/${encodeURIComponent(this._address(address))}/${field}`,
      this._modeQuery(options),
    );
    if (status === 200) return body;
    if (body.trim() === "unavailable") return null;
    throw new MCAPIError(body.trim() || "offline", { status, url, data: body.trim() || null });
  }

  /**
   * Recorded observations for one server over 24h, 7d or 30d. The online percentage
   * describes recorded observations, not time-based uptime.
   */
  async history(address, options = {}) {
    const period = options.period ?? "24h";
    if (!HISTORY_PERIODS.includes(period)) {
      throw new TypeError(`period must be one of: ${HISTORY_PERIODS.join(", ")}`);
    }
    const query = { period };
    if (options.bedrock !== undefined) query.bedrock = Boolean(options.bedrock);
    return this._request(`/history/${encodeURIComponent(this._address(address))}`, query);
  }

  /** DNS, SRV, transport and protocol steps from one MCAPI.TR probe location. */
  async diagnostics(address, options = {}) {
    const edition = options.edition ?? "java";
    if (!["java", "bedrock", "legacy"].includes(edition)) {
      throw new TypeError("edition must be one of: java, bedrock, legacy");
    }
    return this._request(`/diagnostics/${encodeURIComponent(this._address(address))}`, { edition });
  }

  /**
   * Up to 50 servers in one request. Each entry is an address string or
   * { address, bedrock?, legacy? }. Offline servers come back as entries with
   * status_code 404, not as a rejected promise.
   */
  async bulkStatus(servers) {
    if (!Array.isArray(servers) || servers.length < 1 || servers.length > BULK_LIMIT) {
      throw new TypeError(`servers must be an array of 1 to ${BULK_LIMIT} entries`);
    }
    const body = servers.map((server) => {
      const entry = typeof server === "string" ? { address: server } : { ...server };
      entry.address = this._address(entry.address);
      if (entry.legacy && entry.bedrock) {
        throw new TypeError("A server cannot be both legacy and bedrock");
      }
      const clean = { address: entry.address };
      if (entry.bedrock !== undefined) clean.bedrock = Boolean(entry.bedrock);
      if (entry.legacy !== undefined) clean.legacy = Boolean(entry.legacy);
      return clean;
    });
    return this._request("/status/bulk", {}, "json", { servers: body });
  }

  async trends(options = {}) {
    return this._request("/trends", {
      limit: options.limit,
      cursor: options.cursor,
    });
  }

  async popularServers(options = {}) {
    const response = await this.trends(options);
    return Array.isArray(response) ? response : response?.data || [];
  }

  async stats() {
    return this._request("/stats");
  }

  serverIcon(address, options = {}) {
    return this._url("/icon/dynamic", {
      address: this._address(address),
      size: options.size,
      format: options.format,
      bedrock: options.bedrock,
      legacy: options.legacy,
    });
  }

  async serverIconBuffer(address, options = {}) {
    return this._requestUrlBuffer(this.serverIcon(address, options));
  }

  sharpIcon(address, options = {}) {
    return this._url("/icon/sharp", {
      address: this._address(address),
      size: options.size,
      bedrock: options.bedrock,
      legacy: options.legacy,
    });
  }

  async sharpIconBuffer(address, options = {}) {
    return this._requestUrlBuffer(this.sharpIcon(address, options));
  }

  serverBanner(address, options = {}) {
    return this._url(`/banner/${encodeURIComponent(this._address(address))}`, options);
  }

  async serverBannerBuffer(address, options = {}) {
    return this._requestUrlBuffer(this.serverBanner(address, options));
  }

  motdBanner(motdText, options = {}) {
    return this._url("/banner/motd", {
      motd: this._text(motdText, "motdText"),
      textColor: options.textColor,
      accentColor: options.accentColor,
    });
  }

  async motdBannerBuffer(motdText, options = {}) {
    return this._requestUrlBuffer(this.motdBanner(motdText, options));
  }

  widget(address, size = "large", theme = "dark", options = {}) {
    const normalizedSize = size === "medium" ? "normal" : size;
    const validSize = ["small", "normal", "large"].includes(normalizedSize) ? normalizedSize : "large";
    const validTheme = theme === "light" ? "light" : "dark";
    return this._url(`/widget/${validSize}/${encodeURIComponent(this._address(address))}`, {
      theme: validTheme,
      ...options,
    });
  }

  async _requestUrlBuffer(url) {
    const endpoint = url.startsWith(this.baseURL) ? url.slice(this.baseURL.length) : url;
    const queryIndex = endpoint.indexOf("?");
    const path = queryIndex === -1 ? endpoint : endpoint.slice(0, queryIndex);
    const params = queryIndex === -1
      ? {}
      : Object.fromEntries(new URLSearchParams(endpoint.slice(queryIndex + 1)));
    return this._request(path, params, "buffer");
  }
}

MCAPITR.TEXT_FIELDS = TEXT_FIELDS;
MCAPITR.EDITIONS = EDITIONS;
MCAPITR.HISTORY_PERIODS = HISTORY_PERIODS;

module.exports = MCAPITR;
