/**
 * Xray Cloud API client — the single place credentials are read and used.
 *
 * Auth flow (Xray Cloud): POST {base}/api/v2/authenticate with {client_id, client_secret}
 * returns a bearer token (a JSON-quoted string), valid ~24h. We cache it, refresh on
 * expiry, and transparently re-authenticate once on a 401.
 *
 * REST  -> importing automation results (/api/v2/import/execution/...)
 * GraphQL -> managing entities (/api/v2/graphql)
 */

const DEFAULT_BASE_URL = 'https://xray.cloud.getxray.app';

// Re-auth a little before the ~24h expiry to avoid mid-request token death.
const TOKEN_TTL_MS = 23 * 60 * 60 * 1000;

export class XrayError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly body?: string,
  ) {
    super(message);
    this.name = 'XrayError';
  }
}

export class XrayClient {
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private token: string | null = null;
  private tokenFetchedAt = 0;

  constructor(opts?: { clientId?: string; clientSecret?: string; baseUrl?: string }) {
    const clientId = opts?.clientId ?? process.env.XRAY_CLIENT_ID;
    const clientSecret = opts?.clientSecret ?? process.env.XRAY_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new XrayError(
        'Missing Xray credentials. They should be resolved via loadCredentials() (Azure Key Vault ' +
          'or XRAY_CLIENT_ID/XRAY_CLIENT_SECRET env vars) and passed to XrayClient. See README.',
      );
    }
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.baseUrl = (opts?.baseUrl ?? process.env.XRAY_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  }

  /** Obtain (or reuse a cached) bearer token. The token value is never logged. */
  async authenticate(force = false): Promise<string> {
    const fresh = this.token && Date.now() - this.tokenFetchedAt < TOKEN_TTL_MS;
    if (this.token && fresh && !force) {
      return this.token;
    }
    const res = await fetch(`${this.baseUrl}/api/v2/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: this.clientId, client_secret: this.clientSecret }),
    });
    const text = await res.text();
    if (!res.ok) {
      // 401 here almost always means bad/expired API key credentials.
      throw new XrayError(`Xray authentication failed (${res.status}).`, res.status, text);
    }
    // The body is the token as a JSON-quoted string, e.g. "eyJhbGci...".
    this.token = text.trim().replace(/^"|"$/g, '');
    this.tokenFetchedAt = Date.now();
    return this.token;
  }

  /** Low-level authenticated fetch against an Xray path, re-authenticating once on 401. */
  private async request(path: string, init: RequestInit, retryOn401 = true): Promise<Response> {
    const token = await this.authenticate();
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 && retryOn401) {
      await this.authenticate(true);
      return this.request(path, init, false);
    }
    return res;
  }

  /** Run a GraphQL operation. Throws XrayError on transport or GraphQL-level errors. */
  async graphql<T = unknown>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const res = await this.request('/api/v2/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new XrayError(`Xray GraphQL request failed (${res.status}).`, res.status, text);
    }
    let json: { data?: T; errors?: Array<{ message: string }> };
    try {
      json = JSON.parse(text);
    } catch {
      throw new XrayError('Xray GraphQL returned a non-JSON response.', res.status, text);
    }
    if (json.errors?.length) {
      throw new XrayError(`Xray GraphQL errors: ${json.errors.map((e) => e.message).join('; ')}`);
    }
    return json.data as T;
  }

  /**
   * Import JUnit XML results into a Test Execution.
   * - projectKey: required when creating a new Test Execution.
   * - testPlanKey / testExecKey: optionally target an existing Test Plan / Execution.
   * Returns the Xray import response (contains the created/updated Test Execution key).
   */
  async importJunit(opts: {
    xml: string;
    projectKey?: string;
    testPlanKey?: string;
    testExecKey?: string;
  }): Promise<unknown> {
    const params = new URLSearchParams();
    if (opts.projectKey) params.set('projectKey', opts.projectKey);
    if (opts.testPlanKey) params.set('testPlanKey', opts.testPlanKey);
    if (opts.testExecKey) params.set('testExecKey', opts.testExecKey);
    const qs = params.toString();
    const res = await this.request(`/api/v2/import/execution/junit${qs ? `?${qs}` : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml' },
      body: opts.xml,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new XrayError(`Xray JUnit import failed (${res.status}).`, res.status, text);
    }
    return safeJson(text);
  }

  /** Import results using the native Xray JSON execution format. */
  async importXrayJson(execution: unknown): Promise<unknown> {
    const res = await this.request('/api/v2/import/execution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(execution),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new XrayError(`Xray JSON import failed (${res.status}).`, res.status, text);
    }
    return safeJson(text);
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
