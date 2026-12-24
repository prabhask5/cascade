import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { audioFile } from "@/lib/server/audio";
import { authenticateFile } from "@/lib/server/auth";
import { episodeNumber } from "@/lib/server/episodes";
import { api, ApiError } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** The most given at once: a proxy between here and the phone may hold an answer whole. */
const PIECE = 4_194_304;

export const GET = api<{ number: string }>(async (req, params) => {
  await authenticateFile(req);
  const audio = audioFile(episodeNumber(params.number));
  if (!audio)
    throw new ApiError(
      "conflict",
      "The server does not have this episode yet. Ask it to fetch it first.",
    );
  const asked = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "bytes=0-");
  if (!asked) throw new ApiError("bad_request", "Ask for one range of bytes.");
  const start = Number(asked[1]);
  if (start >= audio.size)
    return new NextResponse(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${audio.size}` },
    });
  const end = Math.min(asked[2] ? Number(asked[2]) : Infinity, start + PIECE - 1, audio.size - 1);
  const stream = Readable.toWeb(
    createReadStream(audio.file, { start, end }),
  ) as ReadableStream<Uint8Array>;
  return new NextResponse(stream, {
    status: 206,
    headers: {
      "Content-Type": audio.type,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${audio.size}`,
      "Accept-Ranges": "bytes",
      // An audio file by its bytes: nothing on the way may pack it or keep it.
      "Cache-Control": "no-store, no-transform",
    },
  });
});
