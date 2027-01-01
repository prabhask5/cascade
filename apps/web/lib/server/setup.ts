import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import type {
  CheckFieldRequest,
  ConnectionTest,
  FieldCheck,
  SetupState,
} from "@cascade/shared/api";
import {
  connect,
  LATEST_SCHEMA_VERSION,
  type MigrationProgress,
  runMigrations,
  runMigrationsWith,
} from "@cascade/db";
import {
  type EffectiveConfig,
  getConfig,
  readStoredConfig,
  resetPasscodeRequested,
  type StoredConfig,
  updateStoredConfig,
} from "./config";
import { DecryptError } from "./crypto";
import { ApiError } from "./http";
import { endSession, everyDeviceLeaves } from "./leaving";
import { clearLockout } from "./lockout";
import { hashPasscode, isPasscode, shapeOf } from "./passcode";
import { passkeyIds } from "./passkeys";
import { type Check, get, passes, probeSupabase, roleOf } from "./probe";
import { appSecret } from "./secret";
import { adminClient, statelessClient } from "./supabase";
import { away } from "./rows";
import { normalizeSupabaseUrl } from "./url";

export const OWNER_EMAIL = "owner@cascade.local";

type Connected = EffectiveConfig & {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
};

export function requireSupabase(): Connected {
  const c = getConfig();
  if (!c.supabaseUrl || !c.supabaseAnonKey || !c.supabaseServiceRoleKey) {
    throw new ApiError("bad_request", "Connect Supabase first.");
  }
  return c as Connected;
}

/** What `/setup/state` reports. Never throws: an unreadable configuration is a state too. */
export function setupState(req?: NextRequest): SetupState {
  try {
    const c = getConfig();
    return {
      stage: c.stage,
      unreadable: false,
      from_env: {
        supabase_url: c.fromEnv.supabaseUrl,
        anon_key: c.fromEnv.anonKey,
        service_role_key: c.fromEnv.serviceRoleKey,
        database_url: c.fromEnv.databaseUrl,
      },
      has_database_url: Boolean(c.databaseUrl),
      // Shown back to the owner while they are still setting up, and to nobody after that.
      supabase_url: c.setupCompletedAt ? null : c.supabaseUrl,
      secret_from: appSecret().source,
      passcode: c.passcodeHash ? c.passcodeShape : null,
      passcode_version: c.passcodeVersion,
      passkeys: req ? passkeyIds(req) : [],
      passcode_reset: c.setupCompletedAt !== null && c.stage === "passcode",
      reset_passcode_env: resetPasscodeRequested(),
    };
  } catch (err) {
    if (!(err instanceof DecryptError)) throw err;
    return {
      stage: "connect",
      unreadable: true,
      from_env: {
        supabase_url: false,
        anon_key: false,
        service_role_key: false,
        database_url: false,
      },
      has_database_url: false,
      supabase_url: null,
      secret_from: "file",
      passcode: null,
      passcode_version: 0,
      passkeys: [],
      passcode_reset: false,
      reset_passcode_env: resetPasscodeRequested(),
    };
  }
}

// ── one field of the first page ────────────────────────────────────────────
const NAMES: Record<string, string> = { anon: "publishable", service_role: "secret" };
/** Looks at one field as it is left. What takes another one that is not there yet is not told. */
export async function checkField(asked: CheckFieldRequest): Promise<FieldCheck> {
  const now = getConfig();
  const url = normalizeSupabaseUrl(asked.supabase_url || (now.supabaseUrl ?? ""));
  const wrong = (message: string): FieldCheck => ({ ok: false, message });
  if (asked.field === "supabase_url") {
    if (!url) return wrong("That is not an address. It looks like https://database.example.com.");
    // (It wants a key before it says anything, and that is an answer.)
    const answer = await get(`${url}/auth/v1/health`, asked.anon_key ?? "");
    if ("error" in answer) return wrong(`Nothing answers there (${answer.error}).`);
    return answer.status === 404 || answer.status >= 500
      ? wrong(`Something answers there, and it is not a Supabase (HTTP ${answer.status}).`)
      : { ok: true, message: "" };
  }
  const isAnon = asked.field === "anon_key";
  const key = (isAnon ? asked.anon_key : asked.service_role_key) ?? "";
  const [wanted, other] = isAnon ? ["anon", "service_role"] : ["service_role", "anon"];
  const role = roleOf(key);
  if (role === other)
    return wrong(
      `That is the ${NAMES[other as string]} key${key === (isAnon ? asked.service_role_key : asked.anon_key) ? " again" : ""}. The ${NAMES[wanted as string]} key is the other one.`,
    );
  if (role !== wanted)
    return wrong(`That does not look like ${isAnon ? "a publishable" : "a secret"} key.`);
  if (!url) return { ok: null, message: "" };
  const answer = await get(
    isAnon ? `${url}/auth/v1/health` : `${url}/auth/v1/admin/users?per_page=1`,
    key,
  );
  if ("error" in answer) return { ok: null, message: "" };
  return answer.status === 200
    ? { ok: true, message: "" }
    : wrong("It was refused. Copy it again from your Supabase settings.");
}

/** Looks at everything setup looked at, with what was saved then. Changes nothing. */
export async function testConnection(): Promise<ConnectionTest> {
  const config = requireSupabase();
  const { checks } = await probeSupabase({
    url: config.supabaseUrl,
    anonKey: config.supabaseAnonKey,
    serviceRoleKey: config.supabaseServiceRoleKey,
  });
  return { ok: checks.every((check) => check.ok), checks };
}

// ── the connection ─────────────────────────────────────────────────────────
/** Checks the connection and, when every check passes, saves it. Values set by the environment are kept. */
export async function saveConnection(input: {
  supabase_url?: string;
  anon_key?: string;
  service_role_key?: string;
  database_url?: string;
}): Promise<{ ok: boolean; checks: Check[] }> {
  const now = getConfig();
  // What was typed; else what is kept already, so that a field may be left empty to keep it.
  const typed = now.fromEnv.supabaseUrl ? null : input.supabase_url;
  // What is kept goes to the Supabase it is of, and to no other address that somebody enters.
  const same = !typed || normalizeSupabaseUrl(typed) === now.supabaseUrl;
  const kept = <T>(value: T | null): T | null => (same ? value : null);
  const candidate = {
    url: typed || now.supabaseUrl || "",
    anonKey: now.fromEnv.anonKey
      ? (now.supabaseAnonKey ?? "")
      : input.anon_key || kept(now.supabaseAnonKey) || "",
    serviceRoleKey: now.fromEnv.serviceRoleKey
      ? (now.supabaseServiceRoleKey ?? "")
      : input.service_role_key || kept(now.supabaseServiceRoleKey) || "",
  };
  const databaseUrl = now.fromEnv.databaseUrl
    ? now.databaseUrl
    : input.database_url || kept(now.databaseUrl);
  const { url, checks } = await probeSupabase(candidate);
  if (databaseUrl && !/^postgres(ql)?:\/\//i.test(databaseUrl))
    checks.push({
      id: "postgres",
      label: "Postgres connection",
      ok: false,
      message: "It begins with postgres:// or postgresql://.",
      hint: "It looks like postgresql://postgres:password@host:5432/postgres.",
    });
  else if (databaseUrl && passes(checks)) {
    try {
      const pg = await connect(databaseUrl);
      await pg.end().catch(() => {});
      checks.push({
        id: "postgres",
        label: "Postgres connection",
        ok: true,
        message: "Postgres answers.",
      });
    } catch (err) {
      checks.push({
        id: "postgres",
        label: "Postgres connection",
        ok: false,
        message: `Could not connect to Postgres: ${err instanceof Error ? err.message : "unknown error"}.`,
        hint: "This server must reach it, by a name or address that is right from where it runs.",
      });
    }
  }
  const ok = passes(checks);
  if (ok) {
    // Another Supabase, or another project's keys, is another database: its tables have not been
    // seen yet.
    const moved =
      url !== now.supabaseUrl ||
      candidate.anonKey !== now.supabaseAnonKey ||
      candidate.serviceRoleKey !== now.supabaseServiceRoleKey;
    updateStoredConfig({
      supabaseUrl: url,
      supabaseAnonKey: candidate.anonKey,
      supabaseServiceRoleKey: candidate.serviceRoleKey,
      ...(now.fromEnv.databaseUrl ? {} : { databaseUrl: databaseUrl ?? null }),
      ...(moved ? { schemaVerified: false } : {}),
    });
  }
  return { ok, checks };
}

// ── the database ───────────────────────────────────────────────────────────
function serviceHeaders(key: string): Record<string, string> {
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/** Runs SQL through the pg-meta endpoint that a self-hosted Supabase offers the service role. */
async function pgMetaQuery(sql: string): Promise<unknown> {
  const c = requireSupabase();
  const res = await fetch(`${c.supabaseUrl}/pg/query`, {
    method: "POST",
    headers: serviceHeaders(c.supabaseServiceRoleKey),
    body: JSON.stringify({ query: sql }),
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  if (!res.ok) {
    let message = text.slice(0, 300);
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string };
      message = parsed.message ?? parsed.error ?? message;
    } catch {
      // Keep the raw text.
    }
    throw new Error(`pg-meta HTTP ${res.status}: ${message}`);
  }
  return text ? JSON.parse(text) : null;
}

/**
 * Runs one statement as the database's owner, by whichever way in this instance has: the
 * Postgres connection string, or pg-meta. Null when it has neither. The statement carries no
 * parameters, so callers put in nothing but values they have checked.
 */
export async function runSql(sql: string): Promise<unknown[] | null> {
  const c = requireSupabase();
  if (c.databaseUrl) {
    const pg = await connect(c.databaseUrl);
    try {
      return (await pg.query(sql)).rows;
    } finally {
      await pg.end().catch(() => {});
    }
  }
  try {
    return ((await pgMetaQuery(sql)) as unknown[] | null) ?? [];
  } catch {
    return null;
  }
}

/** The applied schema version, read through PostgREST with the service role. Null when the table is missing. */
export async function readSchemaVersion(): Promise<number | null> {
  const c = requireSupabase();
  const res = await fetch(
    `${c.supabaseUrl}/rest/v1/cr_schema_version?select=version&order=version.desc&limit=1`,
    {
      headers: serviceHeaders(c.supabaseServiceRoleKey),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    },
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    // PostgREST reports a missing relation, or a stale schema cache, as PGRST205 or 42P01.
    if (/PGRST205|42P01|schema cache/i.test(await res.text())) return null;
    throw new ApiError(
      "upstream_error",
      `Supabase answered HTTP ${res.status} while checking the schema.`,
    );
  }
  const rows = (await res.json()) as { version: number }[];
  return rows[0]?.version ?? 0;
}

export interface MigrateOutcome {
  ok: boolean;
  method: "connection" | "pg-meta" | "manual";
  applied: number[];
  schemaVersion: number;
  message: string;
}

/**
 * Brings the database up to date: over the Postgres connection string, else through pg-meta.
 * With neither, the owner pastes the SQL, and this checks that they have.
 */
export async function migrate(
  onProgress?: (step: MigrationProgress) => void,
): Promise<MigrateOutcome> {
  const c = requireSupabase();
  const done = (outcome: Omit<MigrateOutcome, "message"> & { error?: string }): MigrateOutcome => {
    // Once setup is finished a failed check never takes the instance out of service: the
    // database may be briefly unreachable, or one update behind.
    if (outcome.ok && !readStoredConfig()?.schemaVerified)
      updateStoredConfig({ schemaVerified: true });
    return {
      ...outcome,
      message: outcome.ok
        ? `The database is ready (schema version ${outcome.schemaVersion}).`
        : (outcome.error ?? "The database is not ready."),
    };
  };
  if (c.databaseUrl) {
    const result = await runMigrations(c.databaseUrl, onProgress);
    return done({
      ok: result.ok,
      method: "connection",
      applied: result.applied,
      schemaVersion: result.schemaVersion,
      error: result.error,
    });
  }
  const viaMeta = await pgMetaQuery("select 1 as ok").then(
    () => true,
    () => false,
  );
  if (viaMeta) {
    const result = await runMigrationsWith(
      pgMetaQuery,
      async () =>
        (
          (await pgMetaQuery("select version from public.cr_schema_version order by version")) as {
            version: number;
          }[]
        ).map((r) => r.version),
      onProgress,
    );
    return done({
      ok: result.ok,
      method: "pg-meta",
      applied: result.applied,
      schemaVersion: result.schemaVersion,
      error: result.error,
    });
  }
  let version = await readSchemaVersion();
  if (version === null) {
    // PostgREST caches the schema; give it a moment after the SQL was pasted.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    version = await readSchemaVersion();
  }
  return done({
    ok: version !== null && version >= LATEST_SCHEMA_VERSION,
    method: "manual",
    applied: [],
    schemaVersion: version ?? 0,
    error:
      version === null
        ? "Cascade’s tables were not found. Run the SQL in your Supabase SQL editor, then check again."
        : `The database is at schema version ${version}; version ${LATEST_SCHEMA_VERSION} is needed. Run the SQL again.`,
  });
}

// ── the owner and the passcode ─────────────────────────────────────────────
function newPassword(): string {
  return randomBytes(48).toString("base64url").slice(0, 64);
}

async function findOwner(): Promise<string | null> {
  // Asked in one go where there is a way in; else through the list of users, page by page.
  const rows = await runSql(
    `select id from auth.users where email = '${OWNER_EMAIL}' limit 1`,
  ).catch(() => null);
  const id = (rows?.[0] as { id?: string } | undefined)?.id;
  if (id) return id;
  const admin = adminClient(requireSupabase());
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error)
      throw new ApiError("upstream_error", `Could not look up the owner account: ${error.message}`);
    const hit = data.users.find((user) => user.email === OWNER_EMAIL);
    if (hit) return hit.id;
    if (data.users.length < 200) break;
  }
  return null;
}

/** Creates the hidden owner, or gives it a new password. The password exists only in the encrypted configuration. */
async function ensureOwner(): Promise<Pick<StoredConfig, "ownerUserId" | "ownerPassword">> {
  const admin = adminClient(requireSupabase());
  const password = newPassword();
  const rekey = async (id: string) => {
    const { data, error } = await admin.auth.admin.updateUserById(id, {
      password,
      email_confirm: true,
    });
    return error ?? (data.user.id === id ? null : away());
  };

  const known = readStoredConfig()?.ownerUserId ?? null;
  if (known) {
    const error = await rekey(known);
    if (!error) return { ownerUserId: known, ownerPassword: password };
    if (!/not found/i.test(error.message)) {
      throw new ApiError("upstream_error", `Could not update the owner account: ${error.message}`);
    }
  }
  const created = await admin.auth.admin.createUser({
    email: OWNER_EMAIL,
    password,
    email_confirm: true,
    user_metadata: { cascade: "owner" },
  });
  if (created.data.user?.id) return { ownerUserId: created.data.user.id, ownerPassword: password };
  // The account is already there, for example after /data was lost: take it over.
  if (/already|exists|registered/i.test(created.error?.message ?? "")) {
    const existing = await findOwner();
    if (existing) {
      const error = await rekey(existing);
      if (!error) return { ownerUserId: existing, ownerPassword: password };
      throw new ApiError("upstream_error", `Could not update the owner account: ${error.message}`);
    }
  }
  throw new ApiError(
    "upstream_error",
    `Could not create the owner account: ${created.error?.message ?? "unknown error"}`,
  );
}

/** Ends every session the owner has, on every device. */
async function endEverySession(password: string): Promise<void> {
  // The auth server ends sessions for the bearer of one: sign in once more, and end them all.
  const { data } = await statelessClient(requireSupabase()).auth.signInWithPassword({
    email: OWNER_EMAIL,
    password,
  });
  if (!data.session) throw away();
  await endSession(data.session.access_token, "global");
}

export function passcodeProblem(passcode: string, confirm: string): string | null {
  if (!isPasscode(passcode)) return "A passcode is six to twelve digits.";
  if (passcode !== confirm) return "The two passcodes are not the same.";
  return null;
}

/** The last step of setup, and where RESET_PASSCODE lands. Re-keys the owner, which signs every device out. */
export async function createPasscode(passcode: string, confirm: string): Promise<void> {
  const c = getConfig();
  if (c.stage === "connect" || c.stage === "database")
    throw new ApiError("bad_request", "Finish connecting the database first.");
  if (c.stage === "complete")
    throw new ApiError("forbidden", "A passcode is already set. Change it in Settings.");
  const problem = passcodeProblem(passcode, confirm);
  if (problem) throw new ApiError("bad_request", problem);

  const owner = await ensureOwner();
  const again = c.setupCompletedAt !== null;
  // Every device is signed out. Until that is done there is no new passcode, and it is tried again.
  if (again) {
    updateStoredConfig(owner);
    await everyDeviceLeaves(owner.ownerUserId as string);
    await endEverySession(owner.ownerPassword as string);
  }
  updateStoredConfig({
    ...owner,
    passcodeHash: await hashPasscode(passcode),
    passcodeShape: shapeOf(passcode),
    passcodeVersion: c.passcodeVersion + 1,
    setupCompletedAt: c.setupCompletedAt ?? new Date().toISOString(),
  });
  clearLockout();
  if (again) {
    await adminClient(requireSupabase())
      .from("cr_auth_events")
      .insert({ user_id: owner.ownerUserId, kind: "passcode_reset" });
  }
}
