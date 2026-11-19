import { test } from "node:test";
import assert from "node:assert/strict";
import { guidePath, htmlToText, parseGuides, teaserFrom } from "../lib/guides";

const ORIGIN = "https://sourbuy.com";

test("WordPress HTML becomes plain text (titles and excerpts are never rendered as HTML)", () => {
  assert.equal(htmlToText("Is a Cracked S24 Worth Fixing&#8217;? <em>Maybe</em>"), "Is a Cracked S24 Worth Fixing’? Maybe");
  assert.equal(htmlToText("Fix &amp; sell &#8211; or don&rsquo;t&hellip;"), "Fix & sell – or don’t…");
  assert.equal(htmlToText("<script>alert(1)</script>Hi"), "alert(1) Hi", "tags stripped; text is only ever text");
  assert.equal(htmlToText("bad &#0; &#xD800; char"), "bad char", "control and broken code points dropped");
  assert.equal(htmlToText("&unknown; stays"), "&unknown; stays");
});

test("teasers drop WordPress's [&hellip;] tail and cut at a word", () => {
  assert.equal(teaserFrom("<p>Short and sweet [&hellip;]</p>"), "Short and sweet");
  assert.equal(teaserFrom('<p>Text. <a href="x">Continue reading <span>Title</span></a></p>'), "Text.");
  const long = teaserFrom(`<p>${"word ".repeat(60)}</p>`, 50);
  assert.ok(long.length <= 51 && long.endsWith("…") && !long.includes("wor…"), long);
});

test("only links to our own Guides pages survive, as same-origin paths", () => {
  assert.equal(guidePath("https://sourbuy.com/selling-tech-guides/cracked-s24/", ORIGIN), "/selling-tech-guides/cracked-s24/");
  assert.equal(guidePath("https://www.sourbuy.com/selling-tech-guides/?p=12", ORIGIN), "/selling-tech-guides/?p=12", "plain permalinks work");
  assert.equal(guidePath("http://localhost:3000/selling-tech-guides/x/", "http://localhost:3000"), "/selling-tech-guides/x/");
  assert.equal(guidePath("https://evil.example/selling-tech-guides/x/", ORIGIN), null, "another site");
  assert.equal(guidePath("https://sourbuy.com/sell", ORIGIN), null, "not a guide");
  assert.equal(guidePath("https://sourbuy.com/selling-tech-guides/", ORIGIN), null, "the blog's front page isn't an article");
  assert.equal(guidePath("javascript:alert(1)", ORIGIN), null);
  assert.equal(guidePath(42, ORIGIN), null);
});

test("the feed is parsed defensively: bad rows are skipped, categories named, Uncategorized hidden", () => {
  const posts = [
    { id: 1, link: "https://sourbuy.com/selling-tech-guides/a/", title: { rendered: "Cracked &amp; Fine" }, excerpt: { rendered: "<p>Teaser [&hellip;]</p>" }, categories: [1, 6] },
    { id: 2, link: "https://sourbuy.com/selling-tech-guides/b/", title: { rendered: "Plain" }, excerpt: { rendered: "" }, categories: [1] },
    { id: 3, link: "https://evil.example/selling-tech-guides/c/", title: { rendered: "Off-site" } },
    { id: 4, link: "https://sourbuy.com/selling-tech-guides/d/", title: { rendered: "" } },
    { link: "https://sourbuy.com/selling-tech-guides/e/", title: { rendered: "No id" } },
    null,
    "junk",
  ];
  const cats = [{ id: 1, name: "Uncategorized" }, { id: 6, name: "Cracked &amp; Broken Phones" }, { id: "x", name: 3 }];
  assert.deepEqual(parseGuides(posts, cats, ORIGIN), [
    { id: 1, href: "/selling-tech-guides/a/", title: "Cracked & Fine", teaser: "Teaser", category: "Cracked & Broken Phones" },
    { id: 2, href: "/selling-tech-guides/b/", title: "Plain", teaser: "", category: null },
  ]);
  assert.deepEqual(parseGuides({ code: "rest_no_route" }, null, ORIGIN), [], "an error object is not a feed");
  assert.equal(parseGuides(posts, "not a list", ORIGIN)[0].category, null, "categories are optional");
});
