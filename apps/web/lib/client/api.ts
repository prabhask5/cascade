// Calls to this app's own API. A failure is always one of two things: the server was not
// reached, or it answered with its error envelope.
import type { ApiErrorBody, ErrorCode, Session } from "@cascade/shared/api";
import { TransportError } from "@cascade/local";
import { type Asked, log, watch } from "./watch";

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

/** Called with each answer of a server that is another build than this page (edition.ts). */
export const served = { another: (): void => {} };

/** One request, with no session. */
export async function ask<T>(
  method: Method,
  path: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  let response: Response;
  const at = Date.now();
  const began = performance.now();
  const sending = body === undefined ? undefined : JSON.stringify(body);
  const over = (status: number) => {
    watch.requests++;
    watch.sent += sending?.length ?? 0;
    if (!status || status >= 500) watch.failed++;
    const about = (body as { notes?: unknown[] } | undefined)?.notes?.length;
    if (about && status === 200) watch.notes = { sent: watch.notes.sent + about, last: at };
    const ms = Math.round(performance.now() - began);
    const one: Asked = { at, method, path, status, ms, ...(about ? { about } : {}) };
    log(one);
    return one;
  };
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      cache: "no-store",
      headers: {
        ...(sending === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(sending === undefined ? {} : { body: sending }),
      signal: AbortSignal.timeout(LONGEST),
    });
  } catch {
    over(0);
    throw new TransportError("network", "The server was not reached.");
  }
  const asked = over(response.status);
  const build = response.headers.get("cascade-build");
  if (build && build !== process.env.CASCADE_BUILD) served.another();
  const type = response.headers.get("content-type") ?? "";
  if (response.ok) {
    const text = await response.text();
    watch.received += text.length;
    return (type.includes("json") ? JSON.parse(text) : text) as T;
  }
  const said = type.includes("json")
    ? ((await response.json().catch(() => null)) as ApiErrorBody | null)
    : null;
  if (said?.error)
    throw new Refused(said.error.code, said.error.message, said.error.retry_after_seconds);
  // Not this app's answer: a proxy's page, for one.
  asked.proxy = true;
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
    // A wrong passcode is no ended session: sent once more, it would count as two wrong ones.
    if (path === "/auth/passcode/change") throw error;
    if (!(error instanceof Refused && error.code === "unauthorized")) throw error;
    forgetSession();
    return ask<T>(method, path, body, (await currentSession()).access_token);
  }
}
