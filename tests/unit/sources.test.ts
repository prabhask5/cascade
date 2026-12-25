import { clean, parse } from "@web/lib/server/clean";
import { isPrivate } from "@web/lib/server/net";
import { dateOf, parseArchive, parseEpisode } from "@web/lib/server/sources/episodes";
import { parseFeed, parseOpml, renderOpml, story } from "@web/lib/server/sources/feed";
import { className, cleanScp, rowsOf } from "@web/lib/server/sources/scp";
import { cleanWiki } from "@web/lib/server/sources/wiki";
import { describe, expect, it } from "vitest";

const cleaned = (html: string) => clean(parse(html).body, "https://site.example/a/b");

describe("cleaning any page", () => {
  it("lets nothing run", () => {
    const { html } = cleaned(
      `<p onclick="x()">Hello <script>alert(1)</script><a href="javascript:alert(1)">there</a></p><img src="x.png" onerror="alert(1)"><iframe src="https://evil.example/"></iframe><style>p{}</style><svg onload="x()"></svg><form action="/x"><input></form>`,
    );
    expect(html).not.toMatch(/script|onclick|onerror|onload|<iframe|<style|<svg|<form|<input/i);
    expect(html).toContain("Hello");
    expect(html).toContain('href="https://evil.example/"');
  });
  it("brings pictures through this server, and leaves trackers out", () => {
    const { html, pictures } = cleaned(
      '<p>Look</p><img src="/pic.jpg" alt="A pic" width="600" height="400"><img src="https://t.example/p.gif" width="1" height="1">',
    );
    expect(pictures).toHaveLength(1);
    expect(pictures[0]?.url).toBe("https://site.example/pic.jpg");
    expect(html).toContain(`/api/v1/pictures/${pictures[0]?.hash}`);
    expect(html).not.toContain("t.example");
  });
  it("keeps links whole and the page's own ids out of the way", () => {
    const { html } = cleaned(
      '<h2 id="top">T</h2><p><a href="../c">c</a> <a href="#top">up</a></p>',
    );
    expect(html).toContain('href="https://site.example/c"');
    expect(html).toContain('id="a-top"');
    expect(html).toContain('href="#a-top"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
  it("puts a wide table in a box of its own", () =>
    expect(cleaned("<table><tr><td>1</td></tr></table>").html).toContain(
      '<div class="table"><table>',
    ));
});

describe("the SCP library", () => {
  const page = `<div id="page-content"><div class="page-rate-widget-box">+9</div><p><strong>Item #:</strong> SCP-1772</p><p><strong>Object Class:</strong> Safe</p>
    <p><strong>Special Containment Procedures:</strong> Kept in a box in the archive, which is locked at night and opened by nobody.</p><p>And never opened.</p>
    <p><strong>Description:</strong> SCP-1772 is a pocket dictionary with flaws that no other printing of the same edition has.</p>
    <div class="collapsible-block"><div class="collapsible-block-folded"><a>+ Log</a></div><div class="collapsible-block-unfolded"><div class="collapsible-block-unfolded-link">- hide</div><div class="collapsible-block-content"><p>It said nothing.</p></div></div></div></div>`;
  it("puts containment in an open box, and folds what the wiki folds", () => {
    const { html, blurb } = cleanScp(page, "https://scp-wiki.wikidot.com/scp-1772");
    expect(html).toMatch(
      /<details open(="")?><summary>Special containment procedures<\/summary><p>Kept in a box/,
    );
    expect(html.indexOf("And never opened")).toBeLessThan(html.indexOf("</details>"));
    expect(html).toContain("<summary>Log</summary>");
    expect(html).not.toMatch(/Object Class|rating|\+9/);
    expect(blurb).toMatch(/^SCP-1772 is a pocket dictionary/);
  });
  it("reads an index: classes, authors, and the series of a tale", () => {
    const [scp] = rowsOf("scp", {
      a: {
        link: "scp-055",
        scp: "SCP-055",
        title: "x",
        creator: "qntm",
        tags: ["keter", "scp"],
        content_file: "c.json",
        series: "series-1",
      },
    });
    expect(scp).toMatchObject({
      key: "scp:scp-055",
      title: "SCP-055",
      class: "Keter",
      author: "qntm",
      list: "series-1",
      file: "items/c.json",
    });
    const [tale] = rowsOf("tale", {
      b: {
        link: "unforgettable",
        title: "Unforgettable - SCP Foundation",
        creator: "qntm",
        tags: ["tale"],
        content_file: "c.json",
        hubs: ["qntm-s-author-page", "antimemetics-division-hub"],
        created_at: "2015-04-11T10:00:00",
      },
    });
    expect(tale).toMatchObject({
      title: "Unforgettable",
      list: "Antimemetics Division",
      class: null,
    });
    expect(tale?.written_at).toMatch(/^2015-04-1/);
    expect(className(["esoteric-class", "apollyon"])).toBe("Apollyon");
    expect(rowsOf("tale", { c: { title: "No link" } })).toEqual([]);
  });
});

describe("Wikipedia", () => {
  it("keeps the article and drops its furniture", () => {
    const { html, blurb } = cleanWiki(
      `<div class="mw-parser-output"><div class="hatnote">For the film, see elsewhere.</div><p><b>Blood Falls</b> is an outflow of an iron oxide–tainted plume of saltwater in Antarctica.<sup class="reference"><a href="#cite_note-1">[1]</a></sup></p><h2>History</h2><p>Found in 1911 by the Australian geologist Griffith Taylor.</p><h2 id="References">References</h2><ol class="references"><li>A book</li></ol><div class="navbox">More glaciers</div></div>`,
      "https://en.wikipedia.org/wiki/Blood_Falls",
    );
    expect(html).toContain("Found in 1911");
    expect(html).not.toMatch(/\[1\]|More glaciers|For the film|A book/);
    expect(blurb).toMatch(/^Blood Falls is an outflow/);
  });
});

describe("feeds", () => {
  const rss =
    '<?xml version="1.0"?><rss version="2.0"><channel><title>Slow &amp; Signals</title><link>https://slow.example/</link><item><title>One</title><link>https://slow.example/1?utm_source=rss</link><pubDate>Tue, 22 Dec 2026 08:00:00 GMT</pubDate><description>&lt;p&gt;Hi&lt;/p&gt;</description></item><item><title>No address</title></item></channel></rss>';
  const atom =
    '<feed xmlns="http://www.w3.org/2005/Atom"><title>Field Notes</title><link href="https://notes.example/"/><entry><title type="html">Two</title><link rel="alternate" href="/2"/><updated>2026-12-20T08:00:00Z</updated><content type="html">&lt;p&gt;Yes&lt;/p&gt;</content></entry></feed>';
  it("are read, whether RSS or Atom", () => {
    const a = parseFeed(rss, "https://slow.example/feed");
    expect(a.title).toBe("Slow & Signals");
    expect(a.posts).toHaveLength(1);
    const b = parseFeed(atom, "https://notes.example/feed");
    expect(b.posts[0]).toMatchObject({ title: "Two" });
  });
  it("say so when they are not a feed", () =>
    expect(() => parseFeed("<html><body>Hi</body></html>", "https://x.example/")).toThrow());
  it("know one post by one address, however it was linked", () =>
    expect(story("https://slow.example/1?utm_source=rss&utm_medium=x#top")).toBe(
      story("https://slow.example/1"),
    ));
  it("go out as OPML and come back", () => {
    const feeds = [
      { title: 'A "quoted" & <odd> name', address: "https://a.example/feed?x=1&y=2" },
      { title: "B", address: "https://b.example/rss" },
    ];
    expect(parseOpml(renderOpml(feeds))).toEqual(feeds);
  });
});

describe("This American Life", () => {
  it("lists a year of its archive, once each", () => {
    const list =
      parseArchive(`<article><a href="/904/x">904</a><h2><a href="/904/theres-a-word-for-that">There’s a Word for That</a></h2><a href="/904/x">Sept. 25, 2026</a><p>Words that only exist in one language.</p></article>
      <article><h2><a href="/extras/x">An extra</a></h2></article><article><a href="/904/x">904</a><h2><a href="/904/again">Again</a></h2></article>`);
    expect(list).toEqual([
      expect.objectContaining({
        number: 904,
        title: "There’s a Word for That",
        aired: "2026-09-25",
        url: "https://www.thisamericanlife.org/904/theres-a-word-for-that",
      }),
    ]);
    expect(dateOf("June 5, 1998")).toBe("1998-06-05");
    expect(dateOf("no date")).toBeNull();
  });
  it("reads an episode: its acts, their lengths, and the plain download first", () => {
    const got = parseEpisode(
      `<main><article><h1>Three Miles</h1><a href="/audio/clean/550.mp3">Beeped version</a><a href="/audio/550.mp3">Download</a>
      <article><div>Prologue</div><h2>Prologue</h2><p>By Ira. (6 minutes)</p></article><article><div>Act One</div><h2>The Bus</h2><p>By Chana. (24 minutes)</p></article></article></main>`,
      "https://www.thisamericanlife.org/550/three-miles",
    );
    expect(got.acts).toEqual([
      { title: "Prologue", minutes: 6 },
      { title: "Act One: The Bus", minutes: 24 },
    ]);
    expect(got.minutes).toBe(30);
    expect(got.audio[0]).toBe("https://www.thisamericanlife.org/audio/550.mp3");
  });
});

it("addresses inside a home network are known for what they are", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "192.168.1.9",
    "172.16.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:192.168.1.1",
  ])
    expect(isPrivate(ip), ip).toBe(true);
  for (const ip of ["1.1.1.1", "208.80.154.224", "2620:0:861:ed1a::1"])
    expect(isPrivate(ip), ip).toBe(false);
});
