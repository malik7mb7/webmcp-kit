import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { build, buildClassic, SOURCE, TARGETS } from "../scripts/build.mjs";
import { VERSION } from "../src/webmcp-kit.js";
import { setup } from "./fake-dom.js";
import { searchForm, contactForm } from "./fixtures.js";

const classic = readFileSync(TARGETS[0], "utf8");

test("the classic-script copies are current (run node scripts/build.mjs after editing src)", () => {
  assert.deepEqual(build({ check: true }), []);
  for (const t of TARGETS) assert.equal(readFileSync(t, "utf8"), classic, t);
});

test("buildClassic strips exports and refuses leftover imports", () => {
  const out = buildClassic(readFileSync(SOURCE, "utf8"));
  assert.ok(!/^export /m.test(out));
  assert.throws(() => buildClassic('import x from "y";\nexport const VERSION = "1";'), /unexpected import/);
});

test("the source never uses innerHTML, outerHTML, insertAdjacentHTML, eval or new Function", () => {
  const src = readFileSync(SOURCE, "utf8");
  for (const bad of ["innerHTML", "outerHTML", "insertAdjacentHTML", "eval(", "new Function", "document.write"]) {
    assert.ok(!src.includes(bad), bad);
  }
});

function runClassic({ config, readyState = "complete" } = {}) {
  const { doc, h } = setup();
  doc.readyState = readyState;
  const context = { document: doc, console: { warn() {} }, URL, AbortController, Event, EventTarget, WeakMap, WeakSet };
  if (config !== undefined) context.WebMCPKitConfig = config;
  vm.createContext(context);
  return { doc, h, context, run: () => vm.runInContext(classic, context) };
}

test("classic script: defines WebMCPKit and exposes marked forms when the page is ready", async () => {
  const { doc, h, context, run } = runClassic();
  const form = searchForm(h);
  doc.body.append(form);
  run();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(typeof context.WebMCPKit.exposeForm, "function");
  assert.ok(Object.isFrozen(context.WebMCPKit));
  assert.equal(form.getAttribute("toolname"), "searchSite");
});

test("classic script: waits for DOMContentLoaded while the page is loading", async () => {
  const { doc, h, run } = runClassic({ readyState: "loading" });
  const form = searchForm(h);
  doc.body.append(form);
  run();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(form.hasAttribute("toolname"), false);
  doc.dispatchEvent(new Event("DOMContentLoaded"));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(form.getAttribute("toolname"), "searchSite");
});

test("classic script: WebMCPKitConfig adds selector forms; auto:false turns auto-run off", async () => {
  const a = runClassic({ config: { forms: [{ selector: "#c", kind: "contact" }] } });
  const form = contactForm(a.h, { id: "c", "data-webmcp": null });
  form.removeAttribute("data-webmcp");
  a.doc.body.append(form);
  a.run();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(form.getAttribute("toolname"), "sendContactMessage");

  const b = runClassic({ config: { auto: false } });
  const f2 = searchForm(b.h);
  b.doc.body.append(f2);
  b.run();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(f2.hasAttribute("toolname"), false);
});

test("every copy of the version number matches package.json", () => {
  const root = new URL("../", import.meta.url);
  const read = (path) => readFileSync(new URL(path, root), "utf8");
  const { version } = JSON.parse(read("package.json"));
  assert.equal(VERSION, version, "src/webmcp-kit.js");
  assert.match(read("wordpress/webmcp-kit/includes/class-webmcp-kit.php"), new RegExp(`const VERSION\\s+= '${version}';`));
  assert.match(read("wordpress/webmcp-kit/webmcp-kit.php"), new RegExp(`\\* Version:\\s+${version}\\n`));
  assert.match(read("wordpress/webmcp-kit/readme.txt"), new RegExp(`Stable tag: ${version}\\n`));
  assert.match(read("CHANGELOG.md"), new RegExp(`## \\[${version}\\] - \\d{4}-\\d{2}-\\d{2}`));
});
