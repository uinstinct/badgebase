import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();

beforeAll(start);
afterAll(() => server.close());

interface Added {
  badges: Array<{ id: string; link: Record<string, string>; image: Record<string, string> }>;
  added: Added["badges"];
  unchanged: Added["badges"];
  rejected: Array<{ snippet: string; reason: string }>;
  canUndo: boolean;
}

const newSite = async () => {
  const site = await createSite();
  const add = async (snippets: string) => {
    const response = await send(site.writeKey, "POST", `/sites/${site.id}/badges`, { snippets });
    return (await response.json()) as Added;
  };
  // The Preset's CSS comes first and is not what these tests are about.
  const fragment = async () =>
    (await (await server.fetch(`/f/${site.id}`)).text()).replace(/^<style>.*?<\/style>/s, "");
  return { ...site, add, fragment };
};

const href = "https://platform.example/p/me";
const src = "https://platform.example/badge.svg";
const good = `<a href="${href}"><img src="${src}"></a>`;

describe("a real Snippet", () => {
  it("keeps addresses, rel, target, loading, markers and image variants as given, and drops the rest", async () => {
    const { add } = await newSite();
    const { added, rejected } = await add(`
      <!-- Launch badge -->
      <div style="text-align:center">
        <a href="HTTPS://Platform.example:443/p/me?utm=a%20b&ref=x#top" target="_blank" rel="noopener dofollow" title="Me on Platform"
           class="x" style="color:red" onclick="steal()" data-id="ab_1.2-c" data-featured>
          <img src="https://cdn.example/w_250,h_54/badge.svg?theme=light&amp;id=1" alt="Featured &quot;here&quot;" width="250" height="54"
               srcset="https://cdn.example/w_250,h_54/a.png 1x, https://cdn.example/w_500,h_108/a.png 2x"
               style="width:250px" onerror="steal()" loading="lazy" data-theme="light">
        </a>
      </div>`);
    expect(rejected).toEqual([]);
    expect(added).toEqual([
      {
        id: expect.any(String),
        link: {
          href: "HTTPS://Platform.example:443/p/me?utm=a%20b&ref=x#top",
          target: "_blank",
          rel: "noopener dofollow",
          title: "Me on Platform",
          "data-id": "ab_1.2-c",
          "data-featured": "",
        },
        image: {
          src: "https://cdn.example/w_250,h_54/badge.svg?theme=light&id=1",
          alt: 'Featured "here"',
          width: "250",
          height: "54",
          srcset: "https://cdn.example/w_250,h_54/a.png 1x, https://cdn.example/w_500,h_108/a.png 2x",
          loading: "lazy",
          "data-theme": "light",
        },
      },
    ]);
  });

  it("opens in a new tab and loads lazily on the website when it asked to", async () => {
    const { add, fragment } = await newSite();
    await add(`<a href="${href}" target="_blank"><img src="${src}" loading="lazy"></a>`);
    expect(await fragment()).toContain(
      `<a href="${href}" target="_blank"><img src="${src}" loading="lazy"></a>`,
    );
  });

  it.each(["_top", "_parent", "_self", "frame", ""])("drops the target %j", async (target) => {
    const { add } = await newSite();
    const { added } = await add(`<a href="${href}" target="${target}"><img src="${src}" loading="x"></a>`);
    expect(added.map(({ link, image }) => ({ link, image }))).toEqual([{ link: { href }, image: { src } }]);
  });

  it("never gains a rel", async () => {
    const { add, fragment } = await newSite();
    await add(good);
    expect(await fragment()).not.toContain("rel=");
  });

  it("drops data-* attributes that are not simple tokens or that libraries treat as code", async () => {
    const { add } = await newSite();
    const dropped = [
      'data-url="https://evil.example/"',
      'data-call="alert(1)"',
      'data-words="two words"',
      'data-hx-get="x"',
      'data-on="x"',
      'data-on-click="x"',
      'data-onload="x"',
      'data-bind="x"',
      'data-ng-click="x"',
      'data-wp-on--click="x"',
      'data-bs-toggle="modal"',
      'data-method="delete"',
      'data-badgebase="x"',
      'data-badgebase-id="x"',
      'data-a"<b="x"',
    ].join(" ");
    const { added } = await add(`<a href="${href}" ${dropped}><img src="${src}" ${dropped}></a>`);
    expect(added.map(({ link, image }) => ({ link, image }))).toEqual([{ link: { href }, image: { src } }]);
  });

  it("accepts the fallback link inside <noscript>", async () => {
    const { add } = await newSite();
    const { added } = await add(`<noscript>${good}</noscript>`);
    expect(added).toHaveLength(1);
  });
});

describe("a text link", () => {
  const hotools = '<a href="https://hotools.com/" title="HoTools - Online Tools Directory">HoTools</a>';

  it("is a Badge, shown as it was given", async () => {
    const { add, fragment } = await newSite();
    const { added, rejected } = await add(hotools);
    expect(rejected).toEqual([]);
    expect(added).toEqual([
      {
        id: expect.any(String),
        link: { href: "https://hotools.com/", title: "HoTools - Online Tools Directory" },
        text: "HoTools",
      },
    ]);
    expect(await fragment()).toBe(`<ul class="badgebase"><li class="badgebase-item">${hotools}</li></ul>`);
  });

  it("keeps its place among images, and is unchanged when retried", async () => {
    const { add } = await newSite();
    const { added } = await add(`${hotools}${good}<a href="${href}">Platform</a>`);
    expect(added.map(({ link }) => link["href"])).toEqual(["https://hotools.com/", href, href]);
    expect(await add(hotools)).toMatchObject({ added: [], unchanged: [added[0]] });
  });

  it("keeps only its text, escaped", async () => {
    const { add, fragment } = await newSite();
    await add(
      `<a href="${href}">\n <b onclick="x()">Ho</b>Tools<br>&lt;script&gt; &amp; <script>x()</script><style>x</style></a>`,
    );
    expect(await fragment()).toContain(`<a href="${href}">HoTools &lt;script&gt; &amp;</a>`);
  });

  it.each([
    [
      "text",
      `<p><a href="${href}">Featured <div></p>on Platform</a></div>`,
      { text: "Featured on Platform" },
    ],
    ["an image", `<p><a href="${href}">Featured <div></p><img src="${src}"></a></div>`, { image: { src } }],
  ])("split by misnested tags before %s is one Badge", async (_name, snippet, shown) => {
    const { add } = await newSite();
    const { added, rejected } = await add(snippet);
    expect(rejected).toEqual([]);
    expect(added).toEqual([{ id: expect.any(String), link: { href }, ...shown }]);
  });
});

describe("a bad Snippet", () => {
  it.each([
    ["a relative link", `<a href="/p/me"><img src="${src}"></a>`, "link address"],
    ["no link address", `<a><img src="${src}"></a>`, "link address"],
    ["an HTTP link", `<a href="http://a.example"><img src="${src}"></a>`, "link address"],
    ["a javascript: link", `<a href="javascript:alert(1)"><img src="${src}"></a>`, "link address"],
    [
      "an encoded javascript: link",
      `<a href="java&#x09;script:alert(1)"><img src="${src}"></a>`,
      "link address",
    ],
    ["a scheme-relative link", `<a href="//a.example"><img src="${src}"></a>`, "link address"],
    ["a link relative to https:", `<a href="https:p"><img src="${src}"></a>`, "link address"],
    ["an unparseable link", `<a href="https://[x"><img src="${src}"></a>`, "link address"],
    ["a relative image", `<a href="${href}"><img src="b.svg"></a>`, "image address"],
    ["a data: image", `<a href="${href}"><img src="data:image/png;base64,AA"></a>`, "image address"],
    ["no image address", `<a href="${href}"><img></a>`, "image address"],
    [
      "a bad srcset entry",
      `<a href="${href}"><img src="${src}" srcset="${src} 1x, /b.png 2x"></a>`,
      "image address",
    ],
    [
      "a bad srcset entry after a comma",
      `<a href="${href}"><img src="${src}" srcset="${src} 1x,b.png"></a>`,
      "image address",
    ],
    ["neither image nor text", `<a href="${href}"> <svg><text>x</text></svg></a>`, "empty"],
    ["text and an HTTP link", `<a href="http://a.example">Platform</a>`, "link address"],
    ["text and a javascript: link", `<a href="javascript:alert(1)">Platform</a>`, "link address"],
    ["Markdown inside a link", `<a href="${href}">![Featured](${src})</a>`, "Markdown"],
    ["no link", `<img src="${src}">`, "not inside a link"],
    ["only a script", `<script src="https://a.example/w.js"></script>`, "script"],
    ["only an iframe", `<iframe src="https://a.example/b"></iframe>`, "iframe"],
    ["only text", "Featured on Platform", "No link with an image or text"],
    ["only a comment-like tag", "<div></div>", "No link with an image or text"],
  ])("with %s is rejected with a reason", async (_name, snippet, reason) => {
    const { add, fragment } = await newSite();
    const result = await add(snippet);
    expect(result.added).toEqual([]);
    expect(result.rejected).toEqual([{ snippet, reason: expect.stringContaining(reason) }]);
    expect(result.canUndo).toBe(false);
    expect(await fragment()).toBe('<ul class="badgebase"></ul>');
  });

  it("does not block the others", async () => {
    const { add } = await newSite();
    const script = "<script>alert(1)</script>";
    const { added, rejected } = await add(`${script}\n${good}\n<a href="/x"><img src="${src}"></a>`);
    expect(added).toHaveLength(1);
    expect(rejected.map(({ snippet }) => snippet)).toEqual([script, `<a href="/x"><img src="${src}"></a>`]);
  });

  it("is quoted only in part when it is long", async () => {
    const { add } = await newSite();
    const { rejected } = await add(`<script>${"x".repeat(5000)}</script>`);
    expect(rejected[0]?.snippet.length).toBeLessThan(250);
  });
});

describe("a duplicate", () => {
  it("changes nothing and creates no history version when retried", async () => {
    const { add, id, writeKey } = await newSite();
    const first = await add(good);
    const again = await add(`<a href="${href}" rel="other"><img src="${src}" alt="other"></a>`);
    expect(again).toMatchObject({ added: [], unchanged: first.added, rejected: [], badges: first.badges });
    // One undo goes back past the only version that was made.
    const undone = await send(writeKey, "POST", `/sites/${id}/undo`);
    expect(await undone.json()).toMatchObject({ badges: [], canUndo: false });
  });

  it("within one paste is added once", async () => {
    const { add } = await newSite();
    const { badges, added, unchanged } = await add(good + good);
    expect([badges.length, added.length, unchanged.length]).toEqual([1, 1, 1]);
  });

  it("needs both addresses to match exactly", async () => {
    const { add } = await newSite();
    const { added } = await add(
      `${good}<a href="${href}/"><img src="${src}"></a><a href="${href}"><img src="${src}?dark"></a>`,
    );
    expect(added).toHaveLength(3);
  });
});

describe("hostile input", () => {
  it("cannot run or break out of the Fragment", async () => {
    const { add, fragment } = await newSite();
    await add(
      `<a href='https://a.example/"><script>x</script>' rel='"><script>x</script>' title="</a></li></ul><script>x</script>">
        <script>x</script><svg onload="x()"></svg>
        <img src='https://a.example/b.svg?"onerror="x()' alt="&lt;/ul&gt;<img src=x onerror=x()>" width='1" onload="x()'></a>`,
    );
    expect(await fragment()).toBe(
      '<ul class="badgebase"><li class="badgebase-item"><a href="https://a.example/&quot;&gt;&lt;script&gt;x&lt;/script&gt;" rel="&quot;&gt;&lt;script&gt;x&lt;/script&gt;" title="&lt;/a&gt;&lt;/li&gt;&lt;/ul&gt;&lt;script&gt;x&lt;/script&gt;"><img src="https://a.example/b.svg?&quot;onerror=&quot;x()" alt="&lt;/ul&gt;&lt;img src=x onerror=x()&gt;" width="1&quot; onload=&quot;x()"></a></li></ul>',
    );
  });

  it.each([
    ["unclosed tags", `<a href="${href}"><img src="${src}"`],
    ["an unclosed comment", `<!-- ${good}`],
    ["misnested tags", `<p><a href="${href}"><div></p><img src="${src}"></a><table><a></table>`],
  ])("with %s still gets an answer", async (_name, snippet) => {
    const { add } = await newSite();
    expect(await add(snippet)).toMatchObject({ rejected: expect.any(Array) });
  });

  it.each([
    ["deeply nested", "<span>".repeat(20_000)],
    ["very wide", "<br>".repeat(200_000)],
    [
      "full of srcset commas",
      `<a href="${href}"><img src="${src}" srcset="${src} ${",".repeat(500_000)}"></a>`,
    ],
  ])("that is %s is handled", async (_name, snippet) => {
    const { add } = await newSite();
    expect(await add(snippet)).toMatchObject({ rejected: expect.any(Array) });
  });
});

describe("a paste over 1 MB", () => {
  it("is not looked at without the Write Key", async () => {
    const { id } = await newSite();
    const response = await send("wrong", "POST", `/sites/${id}/badges`, { snippets: "x".repeat(1_048_577) });
    expect(response.status).toBe(401);
  });

  it("is refused with a reason", async () => {
    const { id, writeKey, fragment } = await newSite();
    // Two bytes a character: the limit counts bytes.
    const snippets = good + "é".repeat(524_288);
    const response = await send(writeKey, "POST", `/sites/${id}/badges`, { snippets });
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("1 MB") });
    expect(await fragment()).toBe('<ul class="badgebase"></ul>');
  });

  it("is accepted at exactly 1 MB", async () => {
    const { add } = await newSite();
    const { added } = await add(good + " ".repeat(1_048_576 - good.length));
    expect(added).toHaveLength(1);
  });
});

describe("attributes that libraries act on", () => {
  it("are dropped, and markers stay", async () => {
    const { add } = await newSite();
    const libraries = [
      "ajax",
      "toggle",
      "target",
      "dismiss",
      "ic-get-from",
      "up-target",
      "mdb-toggle",
      "uk-toggle",
      "te-toggle",
      "hs-overlay",
      "src",
      "srcset",
      "lazy-src",
      "original",
    ].map((name) => `data-${name}="x"`);
    const markers = ["id", "featured", "theme", "source", "upvotes", "product-id"].map(
      (name) => `data-${name}`,
    );
    const attributes = [...libraries, ...markers].join(" ");
    const { added } = await add(`<a href="${href}" ${attributes}><img src="${src}" ${attributes}></a>`);
    const names = (kept: Record<string, string> = {}) =>
      Object.keys(kept).filter((name) => name.startsWith("data-"));
    expect(names(added[0]?.link)).toEqual(markers);
    expect(names(added[0]?.image)).toEqual(markers);
  });
});

describe("Markdown pasted beside a Snippet", () => {
  it.each([`[![Featured](${src})](${href})`, `![Featured](${src})`, `[Featured on Platform](${href})`])(
    "is reported: %s",
    async (markdown) => {
      const { add } = await newSite();
      const { added, rejected } = await add(`${good}\n\n${markdown}`);
      expect(added).toHaveLength(1);
      expect(rejected).toEqual([{ snippet: markdown, reason: expect.stringContaining("Markdown") }]);
    },
  );
});

describe("a linked image in a div", () => {
  it.each([
    `<a href="${href}"><div><img src="${src}"></a></div>`,
    `<a href="${href}">\n<div class="x"><img src="${src}"></a>`,
  ])("is added, and not also rejected: %s", async (snippet) => {
    const { add } = await newSite();
    const { added, rejected } = await add(snippet);
    expect(added).toHaveLength(1);
    expect(rejected).toEqual([]);
  });
});
