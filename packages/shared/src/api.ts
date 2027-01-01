// The shape of `/api/v1`: its errors, the body of every request and response as zod schemas,
// and the list of routes. The OpenAPI document is built from this list, and a test fails when
// a route file exists that is not in it. Pages import only the types from here: zod stays out
// of the first bundle.
import { z } from "zod";

export const ERROR_STATUS = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  locked: 423,
  rate_limited: 429,
  internal_error: 500,
  // Not 502: Cloudflare, for one, puts a page of its own in the place of what a 502 says.
  upstream_error: 503,
  not_configured: 503,
  // An API token that asks for what the passcode has to come with.
  needs_proof: 403,
  wrong_passcode: 403,
  wait: 429,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;
const errorCodes = Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]];

/** Every failure, from every route. */
export const errorSchema = z.object({
  error: z.object({
    code: z.enum(errorCodes),
    message: z.string(),
    retry_after_seconds: z.number().int().optional(),
    /** With `wait`: whether this passcode was looked at and was wrong. */
    wrong: z.boolean().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof errorSchema>;

const uuid = z.uuid();
const moment = z.iso.datetime({ offset: true });
const ok = z.object({ ok: z.literal(true) });
const kind = z.enum(["wiki", "scp", "tale", "group", "feed"]);
export type ItemKind = z.infer<typeof kind>;

// ── health and setup ───────────────────────────────────────────────────────
const healthSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  checks: z.record(z.string(), z.enum(["ok", "failing"])),
});
const passcodeShape = z.object({ kind: z.literal("digits"), length: z.number().int() });
export type PasscodeShape = z.infer<typeof passcodeShape>;

export const setupStateSchema = z.object({
  stage: z.enum(["connect", "database", "passcode", "complete"]),
  /** True when the saved configuration cannot be read with this `APP_SECRET`. */
  unreadable: z.boolean(),
  /** Which values the server's environment sets; the wizard shows those as fixed. */
  from_env: z.object({
    supabase_url: z.boolean(),
    anon_key: z.boolean(),
    service_role_key: z.boolean(),
    database_url: z.boolean(),
  }),
  has_database_url: z.boolean(),
  /** What was entered before, until setup is finished. */
  supabase_url: z.string().nullable(),
  /** Where the key that encrypts the configuration is: `env` is safer, apart from the data. */
  secret_from: z.enum(["env", "file"]),
  /** How many digits the passcode has. Null until there is one. */
  passcode: passcodeShape.nullable(),
  /** Goes up each time a passcode is chosen: a device compares it with the one its own copy was made from. */
  passcode_version: z.number().int(),
  /** The ids of the passkeys for this address. They open nothing by themselves. */
  passkeys: z.array(z.string()),
  /** RESET_PASSCODE took the passcode away: a new one is chosen, and nothing else is asked. */
  passcode_reset: z.boolean(),
  /** RESET_PASSCODE is still set: the next start would take the passcode away again. */
  reset_passcode_env: z.boolean(),
});
export type SetupState = z.infer<typeof setupStateSchema>;

export const connectRequestSchema = z.object({
  supabase_url: z.string().trim().max(500).optional(),
  anon_key: z.string().trim().max(2000).optional(),
  service_role_key: z.string().trim().max(2000).optional(),
  database_url: z.string().trim().max(2000).optional(),
});
export type ConnectRequest = z.infer<typeof connectRequestSchema>;

/** One thing of the connection, looked at by itself as its field is left. */
export const checkFieldRequestSchema = z.object({
  field: z.enum(["supabase_url", "anon_key", "service_role_key"]),
  supabase_url: z.string().trim().max(500).optional(),
  anon_key: z.string().trim().max(2000).optional(),
  service_role_key: z.string().trim().max(2000).optional(),
});
export type CheckFieldRequest = z.infer<typeof checkFieldRequestSchema>;
export const fieldCheckSchema = z.object({
  /** Null: it cannot be told yet, since it takes an address that answers. */
  ok: z.boolean().nullable(),
  message: z.string(),
});
export type FieldCheck = z.infer<typeof fieldCheckSchema>;
const checkSchema = z.object({
  /** `live`: whether changes are told as they happen. It may fail, and all the rest works. */
  id: z.enum(["url", "auth", "rest", "service", "postgres", "live"]),
  label: z.string(),
  ok: z.boolean(),
  message: z.string(),
  hint: z.string().optional(),
});
export type SetupCheck = z.infer<typeof checkSchema>;
export const connectionTestSchema = z.object({ ok: z.boolean(), checks: z.array(checkSchema) });
export type ConnectionTest = z.infer<typeof connectionTestSchema>;
export const connectResponseSchema = z.object({
  ok: z.boolean(),
  checks: z.array(checkSchema),
  state: setupStateSchema,
});
export type ConnectResponse = z.infer<typeof connectResponseSchema>;
export const migrateResponseSchema = z.object({
  ok: z.boolean(),
  /** `manual`: there is no automatic way in, and the owner pastes the SQL. */
  method: z.enum(["connection", "pg-meta", "manual"]),
  applied: z.array(z.number().int()),
  schema_version: z.number().int(),
  latest_version: z.number().int(),
  message: z.string(),
  state: setupStateSchema,
});
export type MigrateResponse = z.infer<typeof migrateResponseSchema>;
/** Asked for with `Accept: application/x-ndjson`, one of these on each line. */
export type MigrateEvent =
  | { type: "plan"; steps: { version: number; name: string }[] }
  | {
      type: "step";
      version: number;
      status: "pending" | "running" | "done" | "skipped" | "failed";
    }
  | ({ type: "result" } & MigrateResponse);
export const connectionSchema = z.object({
  supabase_url: z.string(),
  reachable: z.boolean(),
  schema_version: z.number().int().nullable(),
  latest_version: z.number().int(),
  has_database_url: z.boolean(),
  secret_from: z.enum(["env", "file"]),
  reset_passcode_env: z.boolean(),
  version: z.string(),
});
export type Connection = z.infer<typeof connectionSchema>;
const passedSchema = z.object({ at: z.number(), ms: z.number(), ok: z.boolean() });
export const trafficSchema = z.object({
  /** The server's clock, in milliseconds. */
  now: z.number(),
  since: z.number(),
  supabase: z.object({
    answers: z.boolean(),
    requests: z.number().int(),
    failed: z.number().int(),
    sent: z.number().int(),
    received: z.number().int(),
    recent: z.array(passedSchema),
    /** The last thing that went wrong, and when it was well again. */
    trouble: z
      .object({ at: z.number(), message: z.string(), over: z.number().nullable() })
      .nullable(),
  }),
  jobs: z.array(
    z.object({
      name: z.enum(["feeds", "library", "tidy"]),
      at: z.number(),
      next: z.number(),
      ok: z.boolean(),
    }),
  ),
  /** How many listen at `/live`. */
  listening: z.number().int(),
  /** Devices that are signed in, and how many of them know of the last change. */
  devices: z.object({ signed_in: z.number().int(), in_step: z.number().int() }).nullable(),
  tables: z.object({ version: z.number().int().nullable(), latest: z.number().int() }),
});
export type Traffic = z.infer<typeof trafficSchema>;
const passcode = z.string().min(1).max(200);
const newPasscode = z.string().regex(/^\d{6,12}$/, "A passcode is six to twelve digits.");
export const createPasscodeRequestSchema = z.object({ passcode: newPasscode, confirm: passcode });
export const setupSourcesRequestSchema = z.object({
  wiki: z.boolean(),
  scp: z.boolean(),
  tale: z.boolean(),
  feeds: z.array(z.string().trim().min(3).max(2000)).max(500).default([]),
  opml: z.string().max(5_000_000).optional(),
  episodes: z.boolean(),
});
export type SetupSourcesRequest = z.infer<typeof setupSourcesRequestSchema>;
const libraryStep = z.object({
  id: z.enum(["wiki", "scp", "tale", "episodes"]),
  state: z.enum(["waiting", "working", "done", "failed"]),
  count: z.number().int(),
  message: z.string().nullable(),
});
/** How far the first filling of the library is: the paper layers of setup's last page. */
export const libraryStateSchema = z.object({
  steps: z.array(libraryStep),
  ready: z.number().int(),
  done: z.boolean(),
});
export type LibraryState = z.infer<typeof libraryStateSchema>;

// ── sign-in ────────────────────────────────────────────────────────────────
const signingIn = z.object({
  name: z.string().trim().min(1).max(120),
  /** A browser is given its session in a cookie; a `client` is given its tokens, and keeps them. */
  kind: z.enum(["web", "pwa", "client"]),
});
export const passcodeRequestSchema = z.object({ passcode, device: signingIn });
export type PasscodeRequest = z.infer<typeof passcodeRequestSchema>;
export const changePasscodeRequestSchema = z.object({
  current: passcode,
  passcode: newPasscode,
  confirm: passcode,
});
/** As the document says it: which of the two says the passcode there is. */
const describedChange = changePasscodeRequestSchema.extend({
  current: changePasscodeRequestSchema.shape.current
    .optional()
    .describe("Needed with a session. With an API token the `proof` says it"),
});
/** The same with an API token: the passcode there is comes as the proof. */
export const newPasscodeRequestSchema = changePasscodeRequestSchema.omit({ current: true });

/**
 * The passcode beside an API token, in the body of the request that needs it, each time. The server
 * takes it out before anything else reads the body (`proven`).
 */
const proofSchema = z.object({
  proof: z
    .object({ passcode: z.string().describe("The passcode of the web app, as it was typed") })
    .optional()
    .describe("Needed with an API token, and with nothing else"),
});

/** What a browser gave for its passkey: a `PublicKeyCredential` as JSON. The server's library reads it. */
const credentialSchema = z.looseObject({ id: z.string().min(1).max(2000) });
export const passkeyRequestSchema = z.object({ response: credentialSchema, device: signingIn });
export type PasskeyRequest = z.infer<typeof passkeyRequestSchema>;
/** The options to give to `navigator.credentials`, as JSON. */
const passkeyOptionsSchema = z.looseObject({ challenge: z.string() });
export const addPasskeyRequestSchema = z.object({
  response: credentialSchema,
  /** What it is called in the list, such as "This iPhone". */
  name: z.string().trim().min(1).max(120),
});
export type AddPasskeyRequest = z.infer<typeof addPasskeyRequestSchema>;
const passkeySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The address it was made at. It works nowhere else. */
  host: z.string(),
  created_at: moment,
  last_used_at: moment.nullable(),
});
export type Passkey = z.infer<typeof passkeySchema>;
const passkeysSchema = z.object({ passkeys: z.array(passkeySchema) });

export const sessionSchema = z.object({
  access_token: z.string(),
  /** Epoch seconds. */
  expires_at: z.number().int(),
  user_id: uuid,
  device_id: uuid.nullable(),
  /** Where changes are listened for: the owner's Supabase and its public (anon) key. */
  supabase_url: z.string(),
  anon_key: z.string(),
});
export type Session = z.infer<typeof sessionSchema>;
/** What a client that is not a browser is given: the session, and the token that renews it. */
export const clientSessionSchema = sessionSchema.extend({
  /** Used once: `POST /auth/refresh` answers with the next. */
  refresh_token: z.string(),
});
export type ClientSession = z.infer<typeof clientSessionSchema>;
export const refreshRequestSchema = z.object({ refresh_token: z.string().min(1).max(4000) });

/** What a server says of itself to whoever has its address: enough for a client to begin. */
export const instanceSchema = z.object({
  name: z.literal("Cascade"),
  version: z.string(),
  api_version: z.literal(1),
  configured: z.boolean(),
  stage: setupStateSchema.shape.stage,
  passcode: passcodeShape.nullable(),
  /** What an API token may send as a `proof`, for what a token alone may not. */
  proof: z.array(z.string()),
  limits: z.object({
    notes_per_request: z.number().int(),
    rows_per_pull: z.number().int(),
    audio_piece_bytes: z.number().int(),
  }),
});
export type Instance = z.infer<typeof instanceSchema>;

// ── what is synced ─────────────────────────────────────────────────────────
const stateName = z.enum(["table", "open", "later", "finished", "removed"]);
export type StateName = z.infer<typeof stateName>;

export const itemSchema = z.object({
  id: uuid,
  source_id: uuid.nullable(),
  kind,
  title: z.string(),
  /** The line above the title: "Wikipedia", "SCP page, Safe", "SCP tale by qntm", the feed's name. */
  label: z.string(),
  author: z.string().nullable(),
  class: z.string().nullable(),
  blurb: z.string(),
  minutes: z.number().int(),
  url: z.string(),
  credit: z.string(),
  /** The path of its picture: `/api/v1/art/{art}/card.webp` or `wide.webp`. */
  art: z.string(),
  published_at: moment.nullable(),
  state: stateName,
  kept: z.boolean(),
  /** How far it is read, 0 to 1. */
  place: z.number(),
  /** Its order in Browse: higher is nearer the top. */
  dealt: z.number(),
  at: z.string(),
  finished_at: moment.nullable(),
});
export type Item = z.infer<typeof itemSchema>;

export const sourceSchema = z.object({
  id: uuid,
  kind: z.enum(["wiki-unusual", "wiki-best", "scp-page", "scp-tale", "scp-group", "feed"]),
  title: z.string(),
  subtitle: z.string().nullable(),
  address: z.string().nullable(),
  enabled: z.boolean(),
  removed: z.boolean(),
  last_checked_at: moment.nullable(),
  last_error: z.string().nullable(),
  created_at: moment,
});
export type Source = z.infer<typeof sourceSchema>;

const act = z.object({ title: z.string(), minutes: z.number() });
export type Act = z.infer<typeof act>;
export const episodeSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  aired: z.string().nullable(),
  summary: z.string(),
  acts: z.array(act),
  minutes: z.number().int().nullable(),
  url: z.string(),
});
export type Episode = z.infer<typeof episodeSchema>;
export const listenSchema = z.object({
  number: z.number().int(),
  second: z.number(),
  furthest: z.number(),
  duration: z.number().nullable(),
  heard: z.boolean(),
  heard_at: moment.nullable(),
  on_list: z.boolean(),
  list_order: z.number().int().nullable(),
  at: z.string(),
  device: z.string().nullable(),
});
export type Listen = z.infer<typeof listenSchema>;

const percent = z.number().int().min(0).max(100);
export const widthsSchema = z.object({ wiki: percent, scp: percent, tale: percent, feed: percent });
export const settingsSchema = z.object({
  theme: z.enum(["system", "day", "night"]),
  text_size: z.number().int().min(15).max(27),
  speed: z.number().min(0.5).max(3),
  widths: widthsSchema,
  /** How many seconds the app may be out of sight before it asks for the passcode. Null: never. */
  lock_after_s: z.union([z.literal(0), z.literal(60), z.literal(300), z.literal(3600)]).nullable(),
});
export type Settings = z.infer<typeof settingsSchema>;

const changesSchema = z.object({
  /** Ask from here next. */
  seq: z.number().int(),
  more: z.boolean(),
  /** From the beginning (`after=0`): how many stories and episodes there are to come in all. */
  total: z.number().int().optional(),
  items: z.array(itemSchema).optional(),
  sources: z.array(sourceSchema).optional(),
  episodes: z.array(episodeSchema).optional(),
  listens: z.array(listenSchema).optional(),
  settings: settingsSchema.nullable().optional(),
});
export type Changes = z.infer<typeof changesSchema>;
export const syncQuerySchema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(2000).default(500),
});

// ── notes ──────────────────────────────────────────────────────────────────
const base = { id: uuid, at: moment };
const onItem = { ...base, item: uuid };
const onEpisode = { ...base, number: z.number().int().positive() };
export const noteSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("open"), ...onItem }),
  z.object({ kind: z.literal("later"), ...onItem }),
  z.object({ kind: z.literal("keep"), ...onItem, kept: z.boolean() }),
  z.object({ kind: z.literal("remove"), ...onItem }),
  z.object({ kind: z.literal("done"), ...onItem }),
  z.object({ kind: z.literal("place"), ...onItem, place: z.number().min(0).max(1) }),
  z.object({
    kind: z.literal("undo"),
    ...onItem,
    /** What it was before. */
    state: z.enum(["table", "open", "later", "removed", "finished"]),
    kept: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("listen"),
    ...onEpisode,
    second: z.number().min(0),
    duration: z.number().positive().optional(),
    device: z.string().max(120).optional(),
    /** The `at` of the place this device had when it went on from it. Without it, or with another than
     *  the server has, the furthest of the two places is kept. */
    base: z.string().optional(),
  }),
  z.object({ kind: z.literal("heard"), ...onEpisode, heard: z.boolean() }),
  z.object({
    kind: z.literal("list"),
    ...onEpisode,
    on: z.boolean(),
    order: z.number().int().optional(),
  }),
  z.object({ kind: z.literal("settings"), ...base, changes: settingsSchema.partial() }),
]);
export type Note = z.infer<typeof noteSchema>;
export const notesRequestSchema = z.object({ notes: z.array(noteSchema).min(1).max(100) });
const noteResult = z.object({
  id: uuid,
  status: z.enum(["applied", "replayed", "refused"]),
  code: z.string().optional(),
  message: z.string().optional(),
});
export type NoteResult = z.infer<typeof noteResult>;
export const notesResponseSchema = z.object({ results: z.array(noteResult) });

// ── the table, items, the catalogue ────────────────────────────────────────
export const dealRequestSchema = z.object({
  count: z.number().int().min(1).max(60).default(20),
  /** Only of this kind; all of them, by the widths, when left out. */
  kind: kind.optional(),
  /** Under what is there instead of on top: for whoever has scrolled to the end. */
  below: z.boolean().default(false),
});
export const dealResponseSchema = z.object({
  /** How many were put on the table. They arrive by `/sync`. */
  dealt: z.number().int(),
  /** How many more are ready. When it is low the server is fetching more. */
  ready: z.number().int(),
});
export type DealResponse = z.infer<typeof dealResponseSchema>;
const tableSchema = z.object({ items: z.array(itemSchema), ready: z.number().int() });

export const bodySchema = z.object({ id: uuid, html: z.string(), words: z.number().int() });
export type Body = z.infer<typeof bodySchema>;
export const bodiesRequestSchema = z.object({ ids: z.array(uuid).min(1).max(60) });
export const bodiesResponseSchema = z.object({
  bodies: z.array(bodySchema),
  /** Asked for and not here yet: ask for them one at a time at `/items/{id}`. */
  missing: z.array(uuid),
});
export type Bodies = z.infer<typeof bodiesResponseSchema>;
const itemWithBody = z.object({ item: itemSchema, body: bodySchema });

export const catalogueQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  kind: z.enum(["wiki", "scp", "tale", "group"]).optional(),
  class: z.string().max(40).optional(),
  after_title: z.string().max(1000).optional(),
  after_key: z.string().max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export const catalogueEntrySchema = z.object({
  key: z.string(),
  kind: z.enum(["wiki", "scp", "tale", "group"]),
  list: z.string().nullable(),
  title: z.string(),
  author: z.string().nullable(),
  class: z.string().nullable(),
  url: z.string(),
  words: z.number().int().nullable(),
  /** When it has been fetched before: its item, and what was done with it. */
  item_id: uuid.nullable(),
  state: stateName.nullable(),
  finished_at: z.string().nullable(),
  at: z.string().nullable(),
  minutes: z.number().int().nullable(),
  /** What it is about, when it has been fetched before. */
  blurb: z.string().nullable(),
});
export type CatalogueEntry = z.infer<typeof catalogueEntrySchema>;
export const seriesSchema = z.object({
  /** The series it belongs to, when the library knows one. */
  series: z.string().nullable(),
  /** The next part of it that is not finished or removed. */
  next: catalogueEntrySchema.nullable(),
});
export type Series = z.infer<typeof seriesSchema>;
export const catalogueSchema = z.object({ entries: z.array(catalogueEntrySchema) });
const countSchema = z.object({
  all: z.number().int(),
  classes: z.record(z.string(), z.number().int()),
});
export const catalogueCountsSchema = z.object({ counts: z.record(z.string(), countSchema) });
export type CatalogueCounts = z.infer<typeof catalogueCountsSchema>["counts"];
export const fetchEntryRequestSchema = z.object({
  key: z.string().min(1).max(1000),
  /** Put it on the table as well, on top. */
  deal: z.boolean().default(true),
});
/** The SCP library's titles, for searching with no signal: rows of [key, title, author, class]. */
const titlesSchema = z.object({
  version: z.string(),
  titles: z.array(z.tuple([z.string(), z.string(), z.string().nullable(), z.string().nullable()])),
});
export type Titles = z.infer<typeof titlesSchema>;

// ── episodes ───────────────────────────────────────────────────────────────
export const episodesQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  year: z.coerce.number().int().min(1995).max(2200).optional(),
  list: z.enum(["mine", "heard", "unheard"]).optional(),
});
const episodeRow = episodeSchema.extend({ listen: listenSchema.nullable() });
const audioState = z.object({
  state: z.enum(["none", "fetching", "ready", "failed"]),
  /** Bytes the server has, and how many there are, when it knows. */
  have: z.number().int(),
  size: z.number().int().nullable(),
  type: z.string().nullable(),
  message: z.string().nullable(),
});
export type AudioState = z.infer<typeof audioState>;
export const listRequestSchema = z.object({
  /** Episode numbers, in the order of the list. */
  numbers: z.array(z.number().int().positive()).min(1).max(2000),
  replace: z.boolean().default(false),
});
const listResponse = z.object({ added: z.number().int(), unknown: z.array(z.number().int()) });

// ── sources ────────────────────────────────────────────────────────────────
export const addSourceRequestSchema = z.object({ address: z.string().trim().min(3).max(2000) });
export const changeSourceRequestSchema = z.object({
  enabled: z.boolean().optional(),
  title: z.string().trim().min(1).max(300).optional(),
});
export const opmlRequestSchema = z.object({ opml: z.string().min(1).max(5_000_000) });
const opmlResponse = z.object({
  added: z.number().int(),
  already: z.number().int(),
  failed: z.array(z.object({ address: z.string(), message: z.string() })),
});
export type OpmlResponse = z.infer<typeof opmlResponse>;

// ── devices, tokens, the rest ──────────────────────────────────────────────
export const deviceSchema = z.object({
  id: uuid,
  name: z.string(),
  kind: z.enum(["web", "pwa", "client"]),
  last_seen_at: moment,
  created_at: moment,
  current: z.boolean(),
});
export type Device = z.infer<typeof deviceSchema>;
export const createTokenRequestSchema = z.object({ name: z.string().trim().min(1).max(120) });
const tokenSchema = z.object({
  id: uuid,
  name: z.string(),
  hint: z.string(),
  last_used_at: moment.nullable(),
  created_at: moment,
  /** The token that asks. */
  current: z.literal(true).optional(),
});
export type ApiToken = z.infer<typeof tokenSchema>;
export const exportSchema = z.object({
  // The second is its name in the files of 2026.
  app: z.enum(["Cascade", "Cascade Reader"]),
  version: z.literal(1),
  exported_at: moment,
  items: z.array(
    z.object({
      key: z.string(),
      kind,
      title: z.string(),
      label: z.string(),
      author: z.string().nullable(),
      class: z.string().nullable(),
      blurb: z.string(),
      minutes: z.number().int(),
      url: z.string(),
      credit: z.string(),
      art: z.string(),
      published_at: moment.nullable(),
      state: stateName,
      kept: z.boolean(),
      place: z.number(),
      dealt: z.number(),
      at: z.string(),
      finished_at: moment.nullable(),
    }),
  ),
  listens: z.array(listenSchema),
  sources: z.array(z.object({ title: z.string(), address: z.string(), enabled: z.boolean() })),
  // An export from before there was a lock says nothing of it.
  settings: settingsSchema
    .extend({ lock_after_s: settingsSchema.shape.lock_after_s.default(null) })
    .nullable(),
});
export type Export = z.infer<typeof exportSchema>;
const importResponse = z.object({
  items: z.number().int(),
  listens: z.number().int(),
  sources: z.number().int(),
});
const storageSchema = z.object({
  /** Episodes the server holds, and their size. It deletes each two weeks after it was fetched. */
  episodes: z.array(
    z.object({ number: z.number().int(), bytes: z.number().int(), fetched_at: moment }),
  ),
  pictures_bytes: z.number().int(),
  library_bytes: z.number().int(),
});

// ── the routes ─────────────────────────────────────────────────────────────
export interface Route {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  summary: string;
  /** open: anyone. setup: anyone until setup is finished, then the owner. */
  auth: "open" | "setup" | "browser" | "session" | "cookie" | "owner";
  query?: z.ZodType;
  request?: z.ZodType;
  /** What the document says is asked for, where that is not just what the server looks at. */
  described?: z.ZodType;
  response?: z.ZodType;
  status?: number;
  /** For an answer that is not JSON. */
  type?: string;

  /** Or an API token with the passcode beside it. A token alone is refused. */
  proof?: true;
}

export const ROUTES: readonly Route[] = [
  {
    method: "GET",
    path: "/instance",
    summary: "What this server is: the first thing a client asks.",
    auth: "open",
    response: instanceSchema,
  },
  {
    method: "GET",
    path: "/health",
    summary: "Whether the server is well. Open, for an uptime monitor.",
    auth: "open",
    response: healthSchema,
  },
  {
    method: "GET",
    path: "/openapi.json",
    summary: "This description.",
    auth: "open",
    response: z.record(z.string(), z.unknown()),
  },
  {
    method: "GET",
    path: "/setup/state",
    summary: "How far setup is.",
    auth: "open",
    response: setupStateSchema,
  },
  {
    method: "POST",
    path: "/setup/check",
    summary: "Look at one field of the connection. Nothing is saved.",
    auth: "setup",
    request: checkFieldRequestSchema,
    response: fieldCheckSchema,
  },
  {
    method: "POST",
    path: "/setup/connect",
    summary: "Check a Supabase connection, and save it when every check passes.",
    auth: "setup",
    request: connectRequestSchema,
    response: connectResponseSchema,
  },
  {
    method: "POST",
    path: "/setup/migrate",
    summary:
      "Make or update the tables. With `Accept: application/x-ndjson`, each step is told as it happens.",
    auth: "setup",
    proof: true,
    response: migrateResponseSchema,
  },
  {
    method: "GET",
    path: "/setup/connection",
    summary: "Where everything is kept, and whether the tables are the newest. Never the keys.",
    auth: "owner",
    response: connectionSchema,
  },
  {
    method: "GET",
    path: "/connection",
    summary:
      "What passes between this server and Supabase: how long answers take, what failed, when the server's own jobs ran. Asks Supabase once to find out.",
    auth: "owner",
    response: trafficSchema,
  },
  {
    method: "POST",
    path: "/connection/test",
    summary: "Look at everything setup looked at, with what was saved then. Changes nothing.",
    auth: "owner",
    response: connectionTestSchema,
  },
  {
    method: "GET",
    path: "/setup/sql",
    summary: "The SQL to paste, when there is no automatic way in.",
    auth: "setup",
    type: "text/plain",
  },
  {
    method: "POST",
    path: "/setup/sql/read",
    summary: "The same SQL, for an app: a GET has no body for its proof.",
    auth: "setup",
    proof: true,
    type: "text/plain",
  },
  {
    method: "POST",
    path: "/setup/passcode",
    summary: "Choose the passcode: setup's last step before the sources.",
    auth: "setup",
    request: createPasscodeRequestSchema,
    response: ok,
  },
  {
    method: "POST",
    path: "/setup/sources",
    summary: "Choose what to be dealt, and start filling the library.",
    auth: "session",
    request: setupSourcesRequestSchema,
    response: libraryStateSchema,
  },
  {
    method: "GET",
    path: "/setup/library",
    summary: "How far the library is filled.",
    auth: "owner",
    response: libraryStateSchema,
  },
  {
    method: "POST",
    path: "/auth/passcode",
    summary:
      "Sign in with the passcode. A `client` is answered with its tokens; a browser gets a cookie.",
    auth: "open",
    request: passcodeRequestSchema,
    response: z.union([clientSessionSchema, sessionSchema]),
  },
  {
    method: "POST",
    path: "/auth/passcode/change",
    summary: "Choose another passcode.",
    auth: "session",
    proof: true,
    request: changePasscodeRequestSchema,
    described: describedChange,
    response: ok,
  },
  {
    method: "POST",
    path: "/auth/passkey/options",
    summary: "What to ask a browser for, to sign in with a passkey of this address.",
    auth: "open",
    response: passkeyOptionsSchema,
  },
  {
    method: "POST",
    path: "/auth/passkey",
    summary: "Sign in with a passkey.",
    auth: "open",
    request: passkeyRequestSchema,
    response: z.union([clientSessionSchema, sessionSchema]),
  },
  {
    method: "GET",
    path: "/auth/passkeys",
    summary: "The passkeys, of every address.",
    auth: "session",
    response: passkeysSchema,
  },
  {
    method: "POST",
    path: "/auth/passkeys/read",
    summary: "The passkeys, for an app: a GET has no body for its proof.",
    auth: "session",
    proof: true,
    response: passkeysSchema,
  },
  {
    method: "POST",
    path: "/auth/passkeys/options",
    summary: "What to ask a browser for, to make a passkey for this address.",
    auth: "session",
    response: passkeyOptionsSchema,
  },
  {
    method: "POST",
    path: "/auth/passkeys",
    summary: "Add the passkey a browser made.",
    auth: "session",
    request: addPasskeyRequestSchema,
    response: passkeySchema,
    status: 201,
  },
  {
    method: "DELETE",
    path: "/auth/passkeys/{id}",
    summary: "Remove a passkey.",
    auth: "session",
    proof: true,
    response: ok,
  },
  {
    method: "GET",
    path: "/auth/session",
    summary: "The browser's session, renewed when it is about to end.",
    auth: "browser",
    response: sessionSchema,
  },
  {
    method: "POST",
    path: "/auth/refresh",
    summary: "A client's next tokens.",
    auth: "open",
    request: refreshRequestSchema,
    response: clientSessionSchema,
  },
  {
    method: "POST",
    path: "/auth/logout",
    summary: "Sign this device out.",
    auth: "session",
    proof: true,
    response: ok,
  },
  {
    method: "POST",
    path: "/auth/logout-everywhere",
    summary: "Sign every device out.",
    auth: "session",
    proof: true,
    response: ok,
  },
  {
    method: "GET",
    path: "/table",
    summary: "What is on the table now, the newest deal first.",
    auth: "owner",
    response: tableSchema,
  },
  {
    method: "POST",
    path: "/table/deal",
    summary: "Deal more, of everything by the widths or of one kind.",
    auth: "owner",
    request: dealRequestSchema,
    response: dealResponseSchema,
  },
  {
    method: "GET",
    path: "/items/{id}",
    summary: "One item with its clean text. Fetched again if it was put away.",
    auth: "owner",
    response: itemWithBody,
  },
  {
    method: "GET",
    path: "/items/{id}/next",
    summary: "The series a tale belongs to, and its next part.",
    auth: "owner",
    response: seriesSchema,
  },
  {
    method: "POST",
    path: "/items/bodies",
    summary: "The texts of many items at once, for keeping on a device.",
    auth: "owner",
    request: bodiesRequestSchema,
    response: bodiesResponseSchema,
  },
  {
    method: "GET",
    path: "/pictures/{hash}",
    summary: "A picture of a text, through this server.",
    auth: "cookie",
    type: "image/*",
  },
  {
    method: "GET",
    path: "/art/{kind}/{name}/{file}",
    summary: "The cut paper of a card or an episode, as `card.webp` or `wide.webp`.",
    auth: "open",
    type: "image/webp",
  },
  {
    method: "GET",
    path: "/sync",
    summary: "Everything that changed after a number.",
    auth: "owner",
    query: syncQuerySchema,
    response: changesSchema,
  },
  {
    method: "GET",
    path: "/live",
    summary:
      'Hear that something changed, as it happens: `event: ready` once the server listens, then `event: change`, each with the newest number of `/sync` as `{ "seq": 123 }`. A line `: beat` every 20 seconds. Pull with `/sync` when the number is newer than yours.',
    auth: "cookie",
    type: "text/event-stream",
  },
  {
    method: "POST",
    path: "/notes",
    summary: "Up to 100 things done on a device, each applied once however often it is sent.",
    auth: "owner",
    request: notesRequestSchema,
    response: notesResponseSchema,
  },
  {
    method: "GET",
    path: "/catalogue",
    summary: "Search and lists of SCP and Wikipedia, and what was finished or removed.",
    auth: "owner",
    query: catalogueQuerySchema,
    response: catalogueSchema,
  },
  {
    method: "GET",
    path: "/catalogue/counts",
    summary: "How many there are of each kind and class.",
    auth: "owner",
    response: catalogueCountsSchema,
  },
  {
    method: "GET",
    path: "/catalogue/titles",
    summary: "The SCP library's titles, for searching with no signal.",
    auth: "owner",
    response: titlesSchema,
  },
  {
    method: "POST",
    path: "/catalogue/fetch",
    summary: "Fetch one entry of the catalogue, with its text.",
    auth: "owner",
    request: fetchEntryRequestSchema,
    response: itemWithBody,
  },
  {
    method: "GET",
    path: "/episodes",
    summary: "The archive of This American Life, with how far each is heard.",
    auth: "owner",
    query: episodesQuerySchema,
    response: z.object({ episodes: z.array(episodeRow) }),
  },
  {
    method: "GET",
    path: "/episodes/{number}",
    summary: "One episode with its acts, read from its page the first time.",
    auth: "owner",
    response: episodeRow,
  },
  {
    method: "POST",
    path: "/episodes/list",
    summary: "Put episodes on My list, in order.",
    auth: "owner",
    request: listRequestSchema,
    response: listResponse,
  },
  {
    method: "POST",
    path: "/episodes/{number}/fetch",
    summary: "Have the server get an episode's audio.",
    auth: "owner",
    response: audioState,
  },
  {
    method: "GET",
    path: "/episodes/{number}/fetch",
    summary: "How far that is.",
    auth: "owner",
    response: audioState,
  },
  {
    method: "GET",
    path: "/episodes/{number}/audio",
    summary: "The audio, in ranges, so that a download can stop and carry on.",
    auth: "cookie",
    type: "audio/mpeg",
    status: 206,
  },
  {
    method: "GET",
    path: "/sources",
    summary: "The sources.",
    auth: "owner",
    response: z.object({ sources: z.array(sourceSchema) }),
  },
  {
    method: "POST",
    path: "/sources",
    summary: "Add a feed, by its address or its website's.",
    auth: "owner",
    request: addSourceRequestSchema,
    response: sourceSchema,
    status: 201,
  },
  {
    method: "PATCH",
    path: "/sources/{id}",
    summary: "Switch a source on or off, or rename a feed.",
    auth: "owner",
    request: changeSourceRequestSchema,
    response: sourceSchema,
  },
  {
    method: "DELETE",
    path: "/sources/{id}",
    summary: "Take a feed away. What came from it stays.",
    auth: "owner",
    response: ok,
  },
  {
    method: "POST",
    path: "/sources/{id}/check",
    summary: "Check a feed now.",
    auth: "owner",
    response: sourceSchema,
  },
  {
    method: "GET",
    path: "/sources/opml",
    summary: "The feeds as OPML.",
    auth: "owner",
    type: "text/x-opml",
  },
  {
    method: "POST",
    path: "/sources/opml",
    summary: "Add the feeds of an OPML file.",
    auth: "owner",
    request: opmlRequestSchema,
    response: opmlResponse,
  },
  {
    method: "GET",
    path: "/settings",
    summary: "The settings.",
    auth: "owner",
    response: settingsSchema,
  },
  {
    method: "PATCH",
    path: "/settings",
    summary: "Change settings.",
    auth: "owner",
    request: settingsSchema.partial(),
    response: settingsSchema,
  },
  {
    method: "GET",
    path: "/devices",
    summary: "The devices that are signed in.",
    auth: "owner",
    response: z.object({ devices: z.array(deviceSchema) }),
  },
  {
    method: "DELETE",
    path: "/devices/{id}",
    summary: "Sign one device out.",
    auth: "session",
    proof: true,
    response: ok,
  },
  {
    method: "GET",
    path: "/tokens",
    summary: "The API tokens. Their secret part is never shown again.",
    auth: "owner",
    response: z.object({ tokens: z.array(tokenSchema) }),
  },
  {
    method: "POST",
    path: "/tokens",
    summary: "Make an API token. The answer is the only time it is shown.",
    auth: "session",
    proof: true,
    request: createTokenRequestSchema,
    response: tokenSchema.extend({ token: z.string() }),
    status: 201,
  },
  {
    method: "DELETE",
    path: "/tokens/{id}",
    summary: "Stop an API token. Its open streams end at once.",
    auth: "session",
    proof: true,
    response: ok,
  },
  {
    method: "GET",
    path: "/export",
    summary: "Everything the owner did, as one JSON file.",
    auth: "owner",
    response: exportSchema,
  },
  {
    method: "POST",
    path: "/import",
    summary: "Bring an export back. Nothing finished is undone by it.",
    auth: "owner",
    request: exportSchema,
    response: importResponse,
  },
  {
    method: "GET",
    path: "/storage",
    summary: "What the server holds in its data folder.",
    auth: "owner",
    response: storageSchema,
  },
  {
    method: "DELETE",
    path: "/storage",
    summary: "Delete the episodes the server holds.",
    auth: "owner",
    response: ok,
  },
];

export function openApiDocument(version: string): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  const json = (schema: z.ZodType) => ({
    "application/json": { schema: z.toJSONSchema(schema, { io: "input" }) },
  });
  const failure = {
    description: "A failure, in the envelope every route uses.",
    content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
  };
  // What an API token is told.
  const PROOF_FAILURES = {
    403: {
      ...failure,
      description:
        "`needs_proof`: send the passcode with it. `wrong_passcode`: it was not that one.",
    },
    429: {
      ...failure,
      description:
        "`wait`: too many wrong passcodes, everybody's together. `Retry-After` says how long.",
    },
  };
  for (const route of ROUTES) {
    const asked = route.query
      ? (z.toJSONSchema(route.query, { io: "input" }) as {
          properties?: Record<string, unknown>;
          required?: string[];
        })
      : undefined;
    const parameters = [
      ...[...route.path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
        name,
        in: "path",
        required: true,
        schema:
          name === "number"
            ? { type: "integer" }
            : { type: "string", ...(name === "id" ? { format: "uuid" } : {}) },
      })),
      ...Object.entries(asked?.properties ?? {}).map(([name, schema]) => ({
        name,
        in: "query",
        required: asked?.required?.includes(name) ?? false,
        schema,
      })),
    ];
    const content = route.type
      ? { [route.type]: { schema: { type: "string", format: "binary" } } }
      : route.response && json(route.response);
    const takes = [route.described ?? route.request, route.proof && proofSchema]
      .filter((schema) => schema instanceof z.ZodType)
      .map((schema) => z.toJSONSchema(schema, { io: "input" }));
    const sent = takes.length
      ? { "application/json": { schema: takes.length > 1 ? { allOf: takes } : takes[0] } }
      : undefined;
    (paths[route.path] ??= {})[route.method.toLowerCase()] = {
      operationId: `${route.method.toLowerCase()}${route.path
        .replace(/[{}]/g, "")
        .replace(/\.json$/, "")
        .replace(/[/-](\w)/g, (_, c: string) => c.toUpperCase())}`,
      summary: route.summary,
      ...(parameters.length ? { parameters } : {}),
      ...(route.auth === "owner" ? { security: [{ bearer: [] }] } : {}),
      ...(route.auth === "session"
        ? { security: [{ session: [] }, ...(route.proof ? [{ bearer: [] }] : [])] }
        : {}),
      // (Open to anybody until there is a passcode.)
      ...(route.auth === "setup" && route.proof
        ? { security: [{ session: [] }, { bearer: [] }, {}] }
        : {}),
      ...(route.auth === "browser" ? { security: [{ cookie: [] }] } : {}),
      ...(route.auth === "cookie" ? { security: [{ bearer: [] }, { cookie: [] }] } : {}),
      ...(route.proof ? { "x-proof": "passcode" } : {}),
      ...(sent ? { requestBody: { required: Boolean(route.request), content: sent } } : {}),
      responses: {
        [route.status ?? 200]: { description: "Done.", ...(content ? { content } : {}) },
        ...(route.proof ? PROOF_FAILURES : {}),
        default: failure,
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Cascade",
      version,
      description:
        "The API of one Cascade. A client signs in with `POST /auth/passcode` and device kind `client`, or sends an API token made in Settings. Both go in `Authorization: Bearer <token>`. What has `x-proof` refuses a token alone, and takes one with the passcode in the body of that very request: `{ proof: { passcode } }`. A request over a limit is answered 429 with `Retry-After`.",
    },
    servers: [{ url: "/api/v1" }],
    paths,
    components: {
      schemas: { Error: z.toJSONSchema(errorSchema) },
      securitySchemes: {
        bearer: {
          type: "http",
          scheme: "bearer",
          description: "An API token made in Settings, or a session's access token.",
        },
        session: {
          type: "http",
          scheme: "bearer",
          description:
            "A session's access token only. An API token is answered 403, but where `x-proof` says that it may bring the passcode.",
        },
        cookie: { type: "apiKey", in: "cookie", name: "cr-auth" },
      },
    },
  };
}
