// A pretend internet: the shapes of what Wikipedia, scp-data, This American Life and a few
// feeds answer, with invented words in them. The server under test is told to send every
// request here (CASCADE_TEST_INTERNET), as `/{host}{path}`.
import http from "node:http";

const para = (about: string, n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `<p>${about} is described here in sentence ${i + 1}, which goes on long enough to be a paragraph that somebody would sit and read on a train between two stations.</p>`,
  ).join("");

export const UNUSUAL = [
  "Blood Falls",
  "Emu War",
  "Toynbee tiles",
  "Dancing plague of 1518",
  ...Array.from({ length: 140 }, (_, i) => `Odd thing ${i + 1}`),
];
export const FEATURED = Array.from({ length: 60 }, (_, i) => `Fine article ${i + 1}`);
export const GOOD = Array.from({ length: 60 }, (_, i) => `Good article ${i + 1}`);

function wikiPage(title: string): string {
  return `<div class="mw-content-ltr mw-parser-output"><div class="shortdescription">A thing</div><table class="infobox"><tbody><tr><th>Kind</th><td>Odd</td></tr></tbody></table>
<p class="mw-empty-elt"></p><p><b>${title}</b> (<i>also known as something</i>) is a remarkable subject<sup class="reference"><a href="#cite">[1]</a></sup> with a history that people still talk about.</p>${para(title, 8)}
<div class="mw-heading mw-heading2"><h2 id="History">History</h2><span class="mw-editsection">[edit]</span></div><p>It began a long time ago, in a town whose name is spelled three ways, and was written down by a clerk.</p><figure><img src="//upload.wikimedia.org/${encodeURIComponent(title)}.png" width="300" height="200" alt="A picture"></figure>${para(`The history of ${title}`, 6)}
<div class="mw-heading mw-heading2"><h2 id="References">References</h2></div><div class="reflist">A list of sources</div></div>`;
}

export const SCP_ITEMS = Array.from({ length: 48 }, (_, i) => ({
  link: `scp-${String(i + 1000)}`,
  scp: `SCP-${i + 1000}`,
  creator: ["Drewbear", "Clef", "qntm"][i % 3],
  tags: [["safe", "euclid", "keter", "neutralized"][i % 4] as string, "scp"],
}));
export const SCP_TALES = Array.from({ length: 40 }, (_, i) => ({
  link: `a-tale-${i + 1}`,
  title: i === 0 ? "Introductory Antimemetics" : `A Tale of ${i + 1} Doors`,
  creator: ["qntm", "Dmatix"][i % 2],
  tags: ["tale"],
}));

const scpText = (
  name: string,
) => `<div id="page-content"><div class="page-rate-widget-box">rating: +12</div><p><strong>Item #:</strong> ${name}</p><p><strong>Object Class:</strong> Safe</p>
<p><strong>Special Containment Procedures:</strong> ${name} is kept in a locked drawer in a room that is swept once a week by somebody who does not look at it.</p><p>The key is kept in another drawer.</p>
<p><strong>Description:</strong> ${name} is an ordinary object with one property that nobody has been able to explain in a way that satisfies anybody else who has read the file.</p>${para(name, 5)}
<div class="collapsible-block"><div class="collapsible-block-folded"><a class="collapsible-block-link" href="javascript:;">+ Interview log</a></div><div class="collapsible-block-unfolded"><div class="collapsible-block-unfolded-link">- close</div><div class="collapsible-block-content"><p>Nobody said anything that helped, though the transcript runs to forty pages.</p></div></div></div></div>`;
const taleText = (title: string) =>
  `<div id="page-content"><p>It was raining when the door opened, and it was still raining when it closed.</p>${para(title, 30)}</div>`;
const listing = (
  list: { link: string; title?: string; scp?: string; creator?: string; tags: string[] }[],
  per: number,
) =>
  Object.fromEntries(
    list.map((a, i) => [
      a.link,
      {
        ...a,
        // As the real one has it: the title of the web page.
        ...(a.title ? { title: `${a.title} - SCP Foundation` } : {}),
        url: `https://scp-wiki.wikidot.com/${a.link}`,
        content_file: `content_${Math.floor(i / per)}.json`,
        rating: 100 - i,
      },
    ]),
  );
// Keyed by title, as the real files are.
const contents = (
  list: { link: string; title?: string; scp?: string }[],
  file: number,
  per: number,
  text: (s: string) => string,
) =>
  Object.fromEntries(
    list
      .slice(file * per, (file + 1) * per)
      .map((a) => [
        (a.scp ?? a.title) as string,
        { link: a.link, raw_content: text((a.scp ?? a.title) as string) },
      ]),
  );

export const EPISODES = [
  [904, "There’s a Word for That", "Dec. 4, 2026"],
  [902, "The Missing Minutes", "Nov. 13, 2026"],
  [550, "Three Miles", "Mar. 13, 2015"],
  [513, "129 Cars", "Dec. 13, 2013"],
  [487, "Harper High School, Part One", "Feb. 15, 2013"],
  [355, "The Giant Pool of Money", "May 9, 2008"],
  [241, "20 Acts in 60 Minutes", "July 11, 2003"],
  [218, "Act V", "Aug. 9, 2002"],
  [109, "Notes on Camp", "Aug. 28, 1998"],
] as const;
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-");
function archive(year: string | null): string {
  const list = EPISODES.filter(([, , date]) => date.endsWith(year ?? "2026"));
  return `<!doctype html><html><body><main><ul><li><a href="/archive">All</a></li></ul>${list
    .map(
      ([n, t, d]) =>
        `<article class="node"><a href="/${n}/${slug(t)}"><figure></figure></a><div><a href="/${n}/${slug(t)}">${n}</a><a href="/${n}/${slug(t)}">${d}</a><h2><a href="/${n}/${slug(t)}">${t}</a></h2></div><p>What happens in ${t}, in one sentence.</p></article>`,
    )
    .join(
      "",
    )}<article><a href="/extras/x">Extra</a><h2><a href="/extras/x">An extra</a></h2><p>Not an episode.</p></article></main></body></html>`;
}
const ACTS = [
  ["Prologue", "", 6],
  ["Act One", "Grandmother Tongue", 24],
  ["Act Two", "Homo se Dice?", 12],
  ["Act Three", "The Details Are Left Up to the Reader", 11],
] as const;
function episode(n: number, title: string): string {
  return `<!doctype html><html><head><meta name="description" content="About ${title}."></head><body><main><article class="node-episode"><h1>${title}</h1><a href="/sites/default/files/audio/upload/clean/${n}.mp3">BEEPED VERSION.</a><a href="/sites/default/files/audio/${n}/x/${n}.mp3">Download</a><div>${ACTS.map(([a, t, m]) => `<article class="node-act"><div class="act-label">${a}</div><h2><a href="/${n}/${slug(title)}/x">${t || a}</a></h2><div><p>By somebody. (${m} minutes)</p></div></article>`).join("")}</div></article></main></body></html>`;
}

/** Five minutes of a low hum, as a plain WAV: any browser plays it, and it is long enough to be stopped and carried on. */
export const AUDIO = (() => {
  const [rate, seconds] = [8000, 300];
  const b = Buffer.alloc(44 + rate * seconds, 128);
  b.write("RIFF", 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(rate * seconds, 40);
  for (let i = 44; i < b.length; i++)
    b[i] = 128 + Math.round(12 * Math.sin((i / rate) * 2 * Math.PI * 110));
  return b;
})();
let audio: Buffer = AUDIO;
/** Real sound, for tests that play it. */
export const setAudio = (bytes: Buffer) => (audio = bytes);

const post = (site: string, n: number) =>
  `<item><title>${site === "slow" ? "Slow post" : "Field note"} ${n}</title><link>https://${site}.example/posts/${n}?utm_source=rss</link><pubDate>${new Date(Date.UTC(2026, 11, 1 + n)).toUTCString()}</pubDate><dc:creator>Ada</dc:creator><description>${site === "slow" ? "Only a short summary." : para(`Note ${n}`, 10).replace(/</g, "&lt;")}</description></item>`;
const rss = (site: string, title: string, count: number) =>
  `<?xml version="1.0"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${title}</title><link>https://${site}.example/</link>${Array.from({ length: count }, (_, i) => post(site, i + 1)).join("")}</channel></rss>`;

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/**
 * How a site can go wrong: `down` answers 503, `busy` 429, `gone` 404, `refused` hangs up before it says
 * anything, `half` in the middle of its answer, and `slow` says nothing for longer than anybody waits.
 */
export const FAILURES = ["down", "busy", "gone", "refused", "half", "slow"] as const;
export type Failure = (typeof FAILURES)[number];

export interface Internet {
  url: string;
  /** The sites that go wrong now, and how. */
  wrong: Map<string, Failure>;
  /** What was asked for, newest last. */
  asked: string[];
  close: () => Promise<void>;
}

export async function startInternet(port = 0): Promise<Internet> {
  const wrong = new Map<string, Failure>();
  const asked: string[] = [];
  const server = http.createServer((req, res) => {
    const full = new URL(req.url ?? "/", "http://x");
    const [, host = "", ...rest] = full.pathname.split("/");
    const path = `/${rest.join("/")}`;
    const q = full.searchParams;
    asked.push(`${host}${path}${full.search}`);
    const how = wrong.get(host);
    const send = (type: string, body: string | Buffer, more: Record<string, string> = {}) => {
      res.writeHead(200, { "content-type": type, ...more });
      if (how !== "half") return void res.end(body);
      res.write(body.slice(0, Math.floor(body.length / 2)), () => res.destroy());
    };
    const json = (value: unknown) => send("application/json", JSON.stringify(value));
    // Told over the network too: `/control?host=slow.example&how=busy`, and `how=well` for as before.
    if (host === "control") {
      const [site, now] = [q.get("host") ?? "", FAILURES.find((each) => each === q.get("how"))];
      if (now) wrong.set(site, now);
      else wrong.delete(site);
      return json(Object.fromEntries(wrong));
    }
    if (how === "slow") return;
    if (how === "refused") return void req.socket.destroy();
    const status = { down: 503, busy: 429, gone: 404 }[how as string];
    if (status) {
      res.writeHead(status, status === 429 ? { "retry-after": "60" } : {});
      return void res.end();
    }
    if (host === "en.wikipedia.org") {
      if (q.get("list") === "allpages")
        return json({
          query: {
            allpages: [
              { title: "Wikipedia:Unusual articles" },
              { title: "Wikipedia:Unusual articles/Places" },
            ],
          },
        });
      if (q.get("prop") === "links")
        return json({ query: { pages: [{ links: UNUSUAL.map((title) => ({ ns: 0, title })) }] } });
      if (q.get("list") === "categorymembers")
        return json({
          query: {
            categorymembers: (/Featured/.test(q.get("cmtitle") ?? "") ? FEATURED : GOOD).map(
              (title) => ({ title }),
            ),
          },
        });
      if (q.get("action") === "parse")
        return json({
          parse: {
            title: q.get("page"),
            text: wikiPage(q.get("page") ?? ""),
            properties: { "wikibase-shortdesc": "A thing" },
          },
        });
    }
    if (host === "upload.wikimedia.org") return send("image/png", PNG);
    if (host === "scp-data.tedivm.com") {
      const m = /\/data\/scp\/(items|tales|goi)\/(index|content_(\d+))\.json$/.exec(path);
      const [list, per, text] =
        m?.[1] === "items"
          ? ([SCP_ITEMS, 24, scpText] as const)
          : ([m?.[1] === "tales" ? SCP_TALES : [], 20, taleText] as const);
      if (m?.[2] === "index") return json(listing([...list], per));
      if (m) return json(contents([...list], Number(m[3]), per, text));
    }
    if (host === "www.thisamericanlife.org") {
      if (path === "/archive") return send("text/html", archive(q.get("year")));
      if (/\.mp3$/.test(path))
        return send("audio/wav", audio, { "content-length": String(audio.length) });
      const n = Number(path.split("/")[1]);
      const found = EPISODES.find(([number]) => number === n);
      if (found) return send("text/html", episode(n, found[1]));
    }
    if (host === "slow.example") {
      if (path === "/")
        return send(
          "text/html",
          '<html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head><body>Slow Signals</body></html>',
        );
      if (path === "/feed.xml") {
        if (req.headers["if-none-match"] === '"one"') {
          res.writeHead(304);
          return res.end();
        }
        return send("application/rss+xml", rss("slow", "Slow Signals", 6), { etag: '"one"' });
      }
      if (path.startsWith("/posts/"))
        return send(
          "text/html",
          `<html><head><title>Slow post</title></head><body><nav>Menu</nav><article><h1>Slow post</h1>${para("The slow post", 14)}</article></body></html>`,
        );
    }
    // Its page does not name its feed: that is found where websites usually have it.
    if (host === "notes.example" && path === "/")
      return send("text/html", "<html><body>Field Notes</body></html>");
    if (host === "notes.example" && path === "/rss")
      return send("application/xml", rss("notes", "Field Notes", 8));
    res.writeHead(404);
    res.end("nothing here");
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const at = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${at.port}`,
    wrong,
    asked,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        // One that is slow still has somebody waiting.
        server.closeAllConnections();
      }),
  };
}

// Run by itself, it stays up for the browser tests.
if (process.argv[1]?.endsWith("internet.ts")) {
  if (process.env.TEST_AUDIO)
    setAudio((await import("node:fs")).readFileSync(process.env.TEST_AUDIO));
  const net = await startInternet(Number(process.argv[2] ?? 3190));
  console.info(`[internet] ${net.url}`);
}
