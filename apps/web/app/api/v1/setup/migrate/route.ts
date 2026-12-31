import { LATEST_SCHEMA_VERSION, MIGRATIONS } from "@cascade/db";
import type { MigrateEvent, MigrateResponse } from "@cascade/shared/api";
import { NextResponse } from "next/server";
import { guardSetup } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { migrate, type MigrateOutcome, setupState } from "@/lib/server/setup";

const answer = (result: MigrateOutcome): MigrateResponse => ({
  ok: result.ok,
  method: result.method,
  applied: result.applied,
  schema_version: result.schemaVersion,
  latest_version: LATEST_SCHEMA_VERSION,
  message: result.message,
  state: setupState(),
});

/** One answer when it is done; or, asked for as lines, each step as it happens and then the answer. */
export const POST = api(async (req) => {
  await guardSetup(req, { proof: true });
  if (!req.headers.get("accept")?.includes("application/x-ndjson"))
    return json(answer(await migrate()));
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: MigrateEvent) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      send({ type: "plan", steps: MIGRATIONS.map(({ version, name }) => ({ version, name })) });
      try {
        const result = await migrate(({ version, status }) =>
          send({ type: "step", version, status }),
        );
        send({ type: "result", ...answer(result) });
      } catch (err) {
        send({
          type: "result",
          ...answer({
            ok: false,
            method: "connection",
            applied: [],
            schemaVersion: 0,
            message: err instanceof Error ? err.message : String(err),
          }),
        });
      }
      controller.close();
    },
  });
  return new NextResponse(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // A proxy that gathers an answer before it passes it on would hold the steps back.
      "X-Accel-Buffering": "no",
    },
  });
});
