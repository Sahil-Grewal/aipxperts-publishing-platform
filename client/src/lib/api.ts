const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Error carrying the HTTP status and the server's message(s). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messages: string[],
  ) {
    super(messages.join(" ") || `Request failed (${status})`);
  }
}

// Super Admin's selected tenant (not a secret; validated by the server on every request).
let selectedTenantId: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setApiTenant(tenantId: string | null) {
  selectedTenantId = tenantId;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

interface ApiOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** Do not trigger the global "session expired" handler on 401 (login, initial session check). */
  skipAuthRedirect?: boolean;
}

/**
 * Same-origin API client. /api/* is proxied to the server by next.config.ts, so
 * the httpOnly auth cookie is first-party; the JWT is never readable here.
 */
export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { body, skipAuthRedirect, ...init } = options;
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (UNSAFE_METHODS.has(method)) headers.set("X-CSRF-Protection", "1");
  if (selectedTenantId) headers.set("X-Tenant-Id", selectedTenantId);

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      method,
      headers,
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, ["Cannot reach the server. Check your connection and try again."]);
  }

  if (res.status === 401 && !skipAuthRedirect) onUnauthorized?.();
  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.message;
    const messages = Array.isArray(message) ? message : message ? [String(message)] : [];
    throw new ApiError(res.status, messages);
  }
  return data as T;
}
