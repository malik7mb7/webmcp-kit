import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { autoExpose, planForm, validateInput } from "../src/webmcp-kit.js";
import { parseHtml } from "./html-parse.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGES = [
  { file: "template/index.html", lang: "en", dir: "ltr" },
  { file: "template/ar/index.html", lang: "ar", dir: "rtl" },
];

for (const page of PAGES) {
  const html = readFileSync(join(ROOT, page.file), "utf8");

  test(`${page.file}: language, direction and script path`, () => {
    const { doc } = parseHtml(html);
    assert.equal(doc.documentElement.getAttribute("lang"), page.lang);
    assert.equal(doc.documentElement.getAttribute("dir"), page.dir);
    const scripts = doc.querySelectorAll("script");
    assert.equal(scripts.length, 1, "one external script, no inline script");
    const src = scripts[0].getAttribute("src");
    assert.ok(existsSync(resolve(ROOT, dirname(page.file), src)), src);
    assert.ok(scripts[0].hasAttribute("defer"));
    const css = doc.querySelector("link[rel=\"stylesheet\"]").getAttribute("href");
    assert.ok(existsSync(resolve(ROOT, dirname(page.file), css)), css);
  });

  test(`${page.file}: the page title is the one h1, before every other heading`, () => {
    const { doc } = parseHtml(html);
    const headings = doc.querySelectorAll("h1, h2, h3, h4, h5, h6");
    assert.equal(doc.querySelectorAll("h1").length, 1);
    assert.equal(headings[0].tagName, "H1");
    assert.equal(headings[0].textContent.trim(), doc.querySelector("title").textContent.trim());
  });

  test(`${page.file}: text is formal (no colloquial loanwords)`, () => {
    assert.doesNotMatch(html, /موبايل/);
  });

  test(`${page.file}: every field has a label`, () => {
    const { doc } = parseHtml(html);
    for (const form of doc.querySelectorAll("form")) {
      for (const el of form.elements) {
        if (!["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) continue;
        assert.ok(el.labels.length > 0, `${page.file}: ${el.name} has no label`);
      }
    }
  });

  test(`${page.file}: declarative tools; only search auto-submits`, async () => {
    const { doc } = parseHtml(html);
    const results = await autoExpose(doc, { log: false });
    assert.deepEqual(
      results.map((r) => [r.ok, r.name, r.readOnly]),
      [
        [true, "searchSite", true],
        [true, "sendContactMessage", false],
        [true, "requestBooking", false],
      ],
    );
    const forms = doc.querySelectorAll("form");
    assert.deepEqual(forms.map((f) => f.hasAttribute("toolautosubmit")), [true, false, false]);
    for (const f of forms) {
      for (const el of f.elements) {
        if (el.name && el.tagName !== "BUTTON") assert.ok(el.getAttribute("toolparamdescription"), `${el.name} has a tool description`);
      }
    }
  });

  test(`${page.file}: schemas and required fields`, () => {
    const { doc } = parseHtml(html);
    const [search, contact, booking] = doc.querySelectorAll("form").map((f) => planForm(f).inputSchema);
    assert.deepEqual(search.required, ["q"]);
    assert.deepEqual(Object.keys(contact.properties), ["name", "email", "topic", "message"]);
    assert.deepEqual(contact.required, ["name", "email", "message"]);
    assert.deepEqual(Object.keys(booking.properties), ["name", "phone", "date", "time", "notes", "service"]);
    assert.deepEqual(booking.required, ["name", "phone", "date", "time", "service"]);
    assert.deepEqual(booking.properties.service.anyOf.map((c) => c.const), ["consultation", "follow-up"]);
    assert.ok(booking.properties.time.description.endsWith("Allowed: 09:00 to 17:00."), booking.properties.time.description);
  });

  test(`${page.file}: the phone field accepts Western, Arabic-Indic and Persian digits`, () => {
    const { doc } = parseHtml(html);
    const plan = planForm(doc.querySelectorAll("form")[2]);
    const base = { name: "A", date: "2027-01-10", time: "10:00", service: "consultation" };
    const arabicIndic = String.fromCharCode(0x0660 + 7, 0x0660 + 9, 0x20, 0x0661, 0x0662, 0x0663, 0x0664, 0x0665, 0x0666, 0x0667);
    const persian = String.fromCharCode(0x06f0 + 9, 0x06f1, 0x06f2, 0x06f3, 0x06f4, 0x06f5, 0x06f6, 0x06f7);
    for (const phone of ["+962 79 123 4567", arabicIndic, persian]) {
      assert.equal(validateInput(plan, { ...base, phone }).phone, phone);
    }
    assert.throws(() => validateInput(plan, { ...base, phone: "call me" }), /expected format/);
  });

  test(`${page.file}: the footer does not claim that nothing is ever sent by an agent`, () => {
    assert.match(html, /site search|بحثًا في الموقع/);
  });

  test(`${page.file}: imperative mode works on the same page`, async () => {
    const { doc } = parseHtml(html);
    const results = await autoExpose(doc, { mode: "imperative", log: false });
    assert.ok(results.every((r) => r.ok));
    assert.deepEqual([...doc.modelContext.tools.keys()], ["searchSite", "sendContactMessage", "requestBooking"]);
    assert.deepEqual(doc.modelContext.tools.get("requestBooking").annotations, { consequentialHint: true, untrustedContentHint: true });
  });
}

test("Arabic page: tool descriptions written for agents stay in English", () => {
  const { doc } = parseHtml(readFileSync(join(ROOT, "template/ar/index.html"), "utf8"));
  const p = planForm(doc.querySelectorAll("form")[2]).inputSchema.properties;
  assert.equal(p.phone.description, "Mobile number with country code, for example +962 79 123 4567.");
  assert.equal(p.service.description, "The service to book.");
});
