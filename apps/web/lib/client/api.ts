// Calls to this app's own API. A failure is always one of two things: the server was not
// reached, or it answered with its error envelope.
import type { ApiErrorBody, ErrorCode, Session } from "@cascade/shared/api";
import { TransportError } from "@cascade/local";

export type Method = "GET" | "POST" | "PATCH" | "DELETE";

export class Refused extends TransportError {
  readonly code: ErrorCode;
  readonly retryAfter: number | undefined;
  constructor(code: ErrorCode, message: string, retryAfter?: number) {
    super(
      code === "unauthorized"
        ? "auth"
        : ["bad_request", "not_found", "conflict", "forbidden", "locked"].includes(code)
          ? "refused"
          : "network",
      message,
    );
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const LONGEST = 45_000;

/** One request, with no session. */
export async function ask<T>(
  method: Method,
  path: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      cache: "no-store",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(LONGEST),
    });
  } catch {
    throw new TransportError("network", "The server was not reached.");
  }
  const type = response.headers.get("content-type") ?? "";
  if (response.ok)
    return (type.includes("json") ? await response.json() : await response.text()) as T;
  const said = type.includes("json")
    ? ((await response.json().catch(() => null)) as ApiErrorBody | null)
    : null;
  if (said?.error)
    throw new Refused(said.error.code, said.error.message, said.error.retry_after_seconds);
  // Not this app's answer: a proxy's page, for one.
  throw new TransportError("network", `The server answered ${response.status}.`);
}

/**
 * Whether this server can be reached: `no` when nothing answers at all, `badly` when something
 * does and it is not the server as it should be. Asked, because a browser's own word for being
 * offline is often wrong on a computer.
 */
export const reach = (): Promise<"well" | "badly" | "no"> =>
  fetch("/api/v1/health", {
    cache: "no-store",
    // A sign-in page that somebody put in front of the server leads elsewhere.
    redirect: "manual",
    signal: AbortSignal.timeout(4000),
  }).then(
    (r) => (r.ok ? "well" : "badly"),
    () => "no",
  );

let session: Session | null = null;
let asking: Promise<Session> | null = null;

/** The session, renewed when it is about to end. */
export function currentSession(): Promise<Session> {
  if (session && session.expires_at * 1000 > Date.now() + 60_000) return Promise.resolve(session);
  asking ??= ask<Session>("GET", "/auth/session")
    .then((s) => (session = s))
    .finally(() => (asking = null));
  return asking;
}
export const forgetSession = (): void => void (session = null);

/** A request as the owner. */
export async function call<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const { access_token } = await currentSession();
  try {
    return await ask<T>(method, path, body, access_token);
  } catch (error) {
    // A wrong PIN is no ended session: sent once more, it would count as two wrong ones.
    if (path === "/auth/pin/change") throw error;
    if (!(error instanceof Refused && error.code === "unauthorized")) throw error;
    forgetSession();
    return ask<T>(method, path, body, (await currentSession()).access_token);
  }
}
