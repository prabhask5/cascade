// Every environment variable the server reads. This list is the one source: `.env.example`,
// the compose file and docs/configuration.md are checked against it.

export interface ConfigVariable {
  name: string;
  description: string;
  whenUnset: string;
}

export const CONFIG_VARIABLES: readonly ConfigVariable[] = [
  {
    name: "APP_SECRET",
    description:
      "Key that encrypts the saved configuration in `/data/config.json`. Use 32 or more random characters. Changing it later makes the saved configuration unreadable, and setup must be run again.",
    whenUnset: "One is generated on first run and kept in `/data/secret`.",
  },
  {
    name: "PUBLIC_APP_URL",
    description: "The public address of the app, for example `https://cascade.example.com`.",
    whenUnset: "Detected from the request and the proxy's forwarding headers.",
  },
  {
    name: "SUPABASE_URL",
    description: "Base URL of your Supabase, without `/rest/v1` or `/auth/v1`.",
    whenUnset: "The setup wizard asks for it.",
  },
  {
    name: "SUPABASE_ANON_KEY",
    description:
      "The Supabase publishable key (`sb_publishable_…`), or the anon key of an older or self-hosted one.",
    whenUnset: "The setup wizard asks for it.",
  },
  {
    name: "SUPABASE_SERVICE_ROLE_KEY",
    description:
      "The Supabase secret key (`sb_secret_…`), or the service role key of an older or self-hosted one. It is used only on the server.",
    whenUnset: "The setup wizard asks for it.",
  },
  {
    name: "DATABASE_URL",
    description:
      "Direct Postgres connection string, reachable from the container. Lets the app make and update its own tables.",
    whenUnset: "The setup wizard asks for it; it is optional there too.",
  },
  {
    name: "RESET_PASSCODE",
    description:
      "Start the container once with `1` (or `true`) to choose a new passcode in the app, then take it away and restart. Nothing else is touched.",
    whenUnset: "The passcode stays as it is.",
  },
  {
    name: "CASCADE_DATA_DIR",
    description:
      "Where the encrypted configuration, pictures, the SCP library and fetched episodes are kept. Only for running Cascade outside its container.",
    whenUnset:
      "`/data`, the container's volume; when that cannot be written, `.data` beside the app.",
  },
  {
    name: "CASCADE_CONTACT",
    description:
      "A web address or email that Cascade gives in its user agent when it asks Wikipedia, the SCP data, feeds and This American Life for something. Wikipedia asks for one.",
    whenUnset: "The repository's address.",
  },
  {
    name: "CASCADE_ALLOW_PRIVATE",
    description: "Set to `true` to let feeds be fetched from addresses inside your home network.",
    whenUnset: "Such addresses are refused.",
  },
];

/** The text of docs/configuration.md. */
export function renderConfigurationDoc(): string {
  return [
    "# Configuration",
    "",
    "Cascade needs no environment variables: open it and the setup wizard asks for everything, then keeps it encrypted in the `/data` volume. Every variable below is optional. When one is set it wins over the value the wizard saved.",
    "",
    "| Variable | What it does | When it is not set |",
    "| --- | --- | --- |",
    ...CONFIG_VARIABLES.map((v) => `| \`${v.name}\` | ${v.description} | ${v.whenUnset} |`),
    "",
  ].join("\n");
}
