// Listens for changes on the server: Supabase Realtime, a Phoenix channel over a WebSocket.
// What changed is not read from the message: the device pulls, so that there is one way in for
// data. The channel is a hint, not a promise: whoever listens also asks every so often.
export interface Access {
  url: string;
  anonKey: string;
  token: string;
  /** Epoch seconds. */
  expiresAt: number;
}

type Row = Record<string, unknown>;

export function listen(
  access: () => Promise<Access | null>,
  onChange: () => void,
  /** Whether it is connected, and each change as it is told: for whoever watches the connection. */
  watch: { on?: (connected: boolean) => void; heard?: (table: string, row: Row) => void } = {},
  Socket: typeof WebSocket = WebSocket,
): () => void {
  let socket: WebSocket | undefined;
  let beat: ReturnType<typeof setInterval> | undefined;
  let again: ReturnType<typeof setTimeout> | undefined;
  let renew: ReturnType<typeof setTimeout> | undefined;
  let wanted = true;
  let failures = 0;
  let ref = 0;

  const retry = () => {
    clearInterval(beat);
    if (wanted) again = setTimeout(() => void connect(), Math.min(1000 * 2 ** failures++, 30_000));
  };
  async function connect() {
    const now = await access().catch(() => null);
    if (!wanted) return;
    if (!now) return retry();
    const ws = new Socket(
      `${now.url.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(now.anonKey)}&vsn=1.0.0`,
    );
    socket = ws;
    const send = (topic: string, event: string, payload: unknown) =>
      ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) }));
    ws.onopen = () => {
      send("realtime:cascade", "phx_join", {
        config: {
          postgres_changes: ["cr_states", "cr_listens", "cr_sources", "cr_settings"].map(
            (table) => ({ event: "*", schema: "public", table }),
          ),
        },
        access_token: now.token,
      });
      beat = setInterval(() => send("phoenix", "heartbeat", {}), 25_000);
    };
    ws.onmessage = (message) => {
      const { event, payload } = JSON.parse(String(message.data)) as {
        event: string;
        payload?: { status?: string; data?: { table?: string; record?: Row } };
      };
      if (event === "postgres_changes")
        watch.heard?.(payload?.data?.table ?? "", payload?.data?.record ?? {});
      if (event === "system") watch.on?.(payload?.status === "ok");
      // A change; or the subscription is in place, which takes a few seconds in which one may have gone by.
      if (event === "postgres_changes") onChange();
      else if (event === "system" && payload?.status === "ok") {
        // Only now. The join is answered with "ok" also where the subscription then fails, and with
        // that alone it would be tried every second for as long as it fails.
        failures = 0;
        onChange();
      } else if (
        (event === "system" && payload?.status === "error") ||
        event === "phx_close" ||
        event === "phx_error"
      )
        ws.close();
    };
    ws.onclose = () => {
      watch.on?.(false);
      retry();
    };
    ws.onerror = () => ws.close();
    // A token lasts an hour; the channel is joined again with a new one before that.
    clearTimeout(renew);
    renew = setTimeout(
      () => ws.close(),
      Math.max(60_000, (now.expiresAt - 120) * 1000 - Date.now()),
    );
  }
  void connect();
  return () => {
    wanted = false;
    clearInterval(beat);
    clearTimeout(again);
    clearTimeout(renew);
    const ws = socket;
    if (!ws) return;
    ws.onclose = null;
    ws.onmessage = null;
    // Closing a socket before it is open is, to a browser, an error worth writing down.
    if (ws.readyState === ws.CONNECTING) ws.onopen = () => ws.close();
    else ws.close();
  };
}
