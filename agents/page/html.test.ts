import assert from "node:assert/strict";
import { test } from "node:test";
import { html } from "./html.js";

test("whatever fills a hole is text, whoever wrote it", () => {
  assert.equal(String(html`<p title="${`"'`}">${"<img onerror=x> & co"}</p>`), `<p title="&quot;&#39;">&lt;img onerror=x&gt; &amp; co</p>`);
  assert.equal(String(html`${["<b>", 1, html`<i>${"<"}</i>`]}`), "&lt;b&gt;1<i>&lt;</i>");
});

test("a part that is not there leaves nothing behind, and a zero stays", () => {
  assert.equal(String(html`<p>${false}${null}${undefined}${true}${""}${0}${[]}</p>`), "<p>0</p>");
});
