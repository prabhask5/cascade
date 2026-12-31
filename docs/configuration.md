# Configuration

Cascade needs no environment variables: open it and the setup wizard asks for everything, then keeps it encrypted in the `/data` volume. Every variable below is optional. When one is set it wins over the value the wizard saved.

| Variable | What it does | When it is not set |
| --- | --- | --- |
| `APP_SECRET` | Key that encrypts the saved configuration in `/data/config.json`. Use 32 or more random characters. Changing it later makes the saved configuration unreadable, and setup must be run again. | One is generated on first run and kept in `/data/secret`. |
| `PUBLIC_APP_URL` | The public address of the app, for example `https://cascade.example.com`. | Detected from the request and the proxy's forwarding headers. |
| `SUPABASE_URL` | Base URL of your Supabase, without `/rest/v1` or `/auth/v1`. | The setup wizard asks for it. |
| `SUPABASE_ANON_KEY` | The Supabase publishable key (`sb_publishable_…`), or the anon key of an older or self-hosted one. | The setup wizard asks for it. |
| `SUPABASE_SERVICE_ROLE_KEY` | The Supabase secret key (`sb_secret_…`), or the service role key of an older or self-hosted one. It is used only on the server. | The setup wizard asks for it. |
| `DATABASE_URL` | Direct Postgres connection string, reachable from the container. Lets the app make and update its own tables. | The setup wizard asks for it; it is optional there too. |
| `RESET_PASSCODE` | Start the container once with `1` (or `true`) to choose a new passcode in the app, then take it away and restart. Nothing else is touched. | The passcode stays as it is. |
| `CASCADE_DATA_DIR` | Where the encrypted configuration, pictures, the SCP library and fetched episodes are kept. Only for running Cascade outside its container. | `/data`, the container's volume; when that cannot be written, `.data` beside the app. |
| `CASCADE_CONTACT` | A web address or email that Cascade gives in its user agent when it asks Wikipedia, the SCP data, feeds and This American Life for something. Wikipedia asks for one. | The repository's address. |
| `CASCADE_ALLOW_PRIVATE` | Set to `true` to let feeds be fetched from addresses inside your home network. | Such addresses are refused. |
