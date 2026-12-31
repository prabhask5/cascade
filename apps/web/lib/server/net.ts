// One HTTP client for everything remote. Feeds, articles and pictures come from addresses that
// strangers wrote, so it refuses to connect to private ones (the home network), checking the
// address it is about to connect to, not only the name. One request at a time for each site,
// with a pause between them.
import { createWriteStream } from "node:fs";
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import { pipeline } from "node:stream/promises";
import zlib from "node:zlib";
import { VERSION } from "./version";

const blocked = new net.BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [
  ["::", 127],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(address, bits, "ipv6");

const allowPrivate = () => /^(1|true|yes)$/i.test(process.env.CASCADE_ALLOW_PRIVATE ?? "");

export function isPrivate(ip: string): boolean {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  return blocked.check(v4 ?? ip, net.isIPv6(v4 ?? ip) ? "ipv6" : "ipv4");
}

const lookup: net.LookupFunction = (host, options, done) => {
  dns.lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "", 0);
    const list = found as unknown as dns.LookupAddress[];
    const usable = allowPrivate() ? list : list.filter((a) => !isPrivate(a.address));
    const [first] = usable;
    if (!first) return done(new Error(`${host} is an address inside a private network.`), "", 0);
    if ((options as dns.LookupAllOptions).all)
      (done as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, usable);
    else done(null, first.address, first.family);
  });
};

export class RemoteError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = "RemoteError";
    this.status = status;
  }
}

const userAgent = () =>
  `CascadeReader/${VERSION} (personal reader; ${process.env.CASCADE_CONTACT?.trim() || "https://github.com/prabhask5/cascade"})`;

export interface Options {
  headers?: Record<string, string>;
  /** The largest answer taken, after it is unpacked. */
  most?: number;
  timeout?: number;
  /** Milliseconds between two requests to the same site. */
  pause?: number;
}
export interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  /** The address it came from, after any redirects. */
  url: string;
  body: Buffer;
  text: () => string;
}

/** The end of the line of requests for each site. */
const lines = new Map<string, Promise<unknown>>();

/** Runs `work` when every earlier request to the site is done, and holds the next back a little. */
function inLine<T>(host: string, pause: number, work: () => Promise<T>): Promise<T> {
  const before = lines.get(host) ?? Promise.resolve();
  const mine = before.then(work, work);
  const rest = mine.then(
    () => new Promise((resolve) => setTimeout(resolve, pause)),
    () => new Promise((resolve) => setTimeout(resolve, pause)),
  );
  lines.set(host, rest);
  void rest.then(() => {
    if (lines.get(host) === rest) lines.delete(host);
  });
  return mine;
}

/**
 * Tests only: every request goes to this server instead, as `/{host}{path}`. Never set outside
 * the test suites.
 */
const pretend = () => process.env.CASCADE_TEST_INTERNET ?? "";
const through = (url: URL): URL => new URL(`${pretend()}/${url.host}${url.pathname}${url.search}`);

function open(
  url: string,
  options: Options,
  redirects = 5,
): Promise<{ response: http.IncomingMessage; url: string }> {
  return new Promise((resolve, reject) => {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return reject(new RemoteError(`${url} is not an address.`));
    }
    if (!/^https?:$/.test(target.protocol))
      return reject(new RemoteError(`${url} is not a web address.`));
    const literal = target.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(literal) && isPrivate(literal) && !allowPrivate())
      return reject(new RemoteError(`${literal} is an address inside a private network.`));
    const goes = pretend() ? through(target) : target;
    const request = (goes.protocol === "https:" ? https : http).request(
      goes,
      {
        ...(pretend() ? {} : { lookup }),
        signal: AbortSignal.timeout(options.timeout ?? 30_000),
        headers: { "user-agent": userAgent(), "accept-encoding": "gzip, br", ...options.headers },
      },
      (response) => {
        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && statusCode !== 304 && headers.location) {
          response.resume();
          if (!redirects)
            return reject(new RemoteError(`${target.hostname} redirects too many times.`));
          return resolve(open(new URL(headers.location, target).href, options, redirects - 1));
        }
        resolve({ response, url: target.href });
      },
    );
    request.on("error", (error) => {
      const code = (error as NodeJS.ErrnoException).code;
      reject(
        error.name === "TimeoutError" || error.name === "AbortError"
          ? new RemoteError(`${target.hostname} took too long to answer.`)
          : code === "ENOTFOUND"
            ? new RemoteError(`There is no site at ${target.hostname}.`)
            : new RemoteError(
                /private network/.test(error.message)
                  ? error.message
                  : `${target.hostname} could not be reached.`,
              ),
      );
    });
    request.end();
  });
}

/** What went wrong while an answer came in, in words. */
function brokeOff(error: unknown, url: string): Error {
  if (error instanceof RemoteError) return error;
  const late = /Timeout|Abort/.test((error as Error).name);
  return new RemoteError(
    `${new URL(url).hostname} ${late ? "took too long to answer" : "stopped in the middle of its answer"}.`,
  );
}

/** Asks for a page or a file. Any status but 200 (and 304, when asked for) is an error. */
export function get(url: string, options: Options = {}): Promise<Answer> {
  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    // `open` says what is wrong with it.
  }
  return inLine(host, pretend() ? 0 : (options.pause ?? 250), async () => {
    const { response, url: from } = await open(url, options);
    const status = response.statusCode ?? 0;
    if (status !== 200 && status !== 304) {
      response.resume();
      throw new RemoteError(`${new URL(from).hostname} answered ${status}.`, status);
    }
    const encoding = response.headers["content-encoding"];
    const stream =
      encoding === "gzip"
        ? response.pipe(zlib.createGunzip())
        : encoding === "br"
          ? response.pipe(zlib.createBrotliDecompress())
          : response;
    response.on("error", (error) => stream.destroy(error));
    const most = options.most ?? 15_000_000;
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > most)
          throw new RemoteError(
            `${new URL(from).hostname} sent more than ${Math.round(most / 1e6)} MB.`,
          );
        chunks.push(chunk);
      }
    } catch (error) {
      response.destroy();
      throw brokeOff(error, from);
    }
    const body = Buffer.concat(chunks);
    return {
      status,
      headers: response.headers,
      url: from,
      body,
      text: () => decode(body, response.headers["content-type"]),
    };
  });
}

/** Text in whatever alphabet the page says it is in. */
function decode(body: Buffer, type = ""): string {
  const said =
    /charset=["']?([\w-]+)/i.exec(type)?.[1] ??
    /<(?:meta[^>]+charset|\?xml[^>]+encoding)=["']?([\w-]+)/i.exec(
      body.subarray(0, 2048).toString("latin1"),
    )?.[1];
  try {
    return new TextDecoder(said ?? "utf-8").decode(body);
  } catch {
    return body.toString("utf8");
  }
}

export const getJson = async <T>(url: string, options?: Options): Promise<T> =>
  JSON.parse((await get(url, options)).body.toString("utf8")) as T;

/** Saves a large file, telling how far it is. Gives its size and type. */
export function download(
  url: string,
  file: string,
  options: Options & { onProgress?: (have: number, size: number | null) => void } = {},
): Promise<{ size: number; type: string }> {
  return inLine(new URL(url).host, pretend() ? 0 : (options.pause ?? 1000), async () => {
    const { response, url: from } = await open(url, {
      timeout: 1_200_000,
      ...options,
      headers: { "accept-encoding": "identity", ...options.headers },
    });
    if (response.statusCode !== 200) {
      response.resume();
      throw new RemoteError(
        `${new URL(from).hostname} answered ${response.statusCode}.`,
        response.statusCode,
      );
    }
    const size = Number(response.headers["content-length"]) || null;
    const most = options.most ?? 400_000_000;
    let have = 0;
    response.on("data", (chunk: Buffer) => {
      have += chunk.length;
      if (have > most) response.destroy(new RemoteError("The file is too large."));
      options.onProgress?.(have, size);
    });
    await pipeline(response, createWriteStream(file)).catch((error: unknown) => {
      // The disk's own trouble (it is full) is not the site's.
      throw (error as NodeJS.ErrnoException).syscall === "write" ? error : brokeOff(error, from);
    });
    if (size !== null && have !== size) throw new RemoteError("The download was cut off.");
    return { size: have, type: String(response.headers["content-type"] ?? "").split(";")[0] ?? "" };
  });
}

/** Runs `work` over a list, a few at a time. */
export async function pool<T>(
  list: readonly T[],
  size: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  const queue = [...list];
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
}
