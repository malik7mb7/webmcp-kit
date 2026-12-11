import { test } from "node:test";
import assert from "node:assert/strict";
import { planForm, fieldDescription, cleanText, cleanInput, isValidToolName, LIMITS } from "../src/webmcp-kit.js";
import { setup } from "./fake-dom.js";
import { searchForm, contactForm, bookingForm } from "./fixtures.js";

test("search form: one required string property with label description and maxLength", () => {
  const { doc, h } = setup();
  const form = searchForm(h);
  doc.body.append(form);
  const { inputSchema } = planForm(form);
  assert.deepEqual(inputSchema, {
    type: "object",
    properties: { q: { type: "string", maxLength: 120, description: "Search the site" } },
    additionalProperties: false,
    required: ["q"],
  });
});

test("contact form: hidden nonce and buttons are left out; select uses anyOf without placeholder or disabled options", () => {
  const { doc, h } = setup();
  const form = contactForm(h);
  doc.body.append(form);
  const { inputSchema } = planForm(form);
  assert.deepEqual(Object.keys(inputSchema.properties), ["name", "email", "topic", "message", "copy"]);
  assert.equal(inputSchema.properties.email.format, "email");
  assert.deepEqual(inputSchema.properties.topic.anyOf, [
    { const: "sales", title: "Sales" },
    { const: "support", title: "Support" },
  ]);
  assert.equal(inputSchema.properties.message.maxLength, 1000);
  assert.deepEqual(inputSchema.properties.copy, { type: "boolean", description: "Send me a copy" });
  assert.deepEqual(inputSchema.required, ["name", "email", "message"]);
});

test("field values (defaults) never appear in the schema", () => {
  const { doc, h } = setup();
  const form = contactForm(h);
  doc.body.append(form);
  const text = JSON.stringify(planForm(form).inputSchema);
  assert.ok(!text.includes("prefilled secret"));
  assert.ok(!text.includes("abc123"));
});

test("booking form: date, time, number range, pattern and radio group", () => {
  const { doc, h } = setup();
  const form = bookingForm(h);
  doc.body.append(form);
  const p = planForm(form).inputSchema.properties;
  assert.equal(p.date.format, "date");
  assert.match("09:30", new RegExp(p.time.pattern));
  assert.doesNotMatch("24:00", new RegExp(p.time.pattern));
  assert.deepEqual(p.people, { type: "number", minimum: 1, maximum: 8, description: "People" });
  assert.equal(p.phone.pattern, "^(?:\\+?[0-9 ]{7,15})$");
  assert.deepEqual(p.service, {
    type: "string",
    anyOf: [
      { const: "cut", title: "Haircut" },
      { const: "color", title: "Colour" },
    ],
    description: "Service",
  });
  assert.ok(planForm(form).inputSchema.required.includes("service"));
});

test("checkbox group with one name becomes an array of choices", () => {
  const { doc, h } = setup();
  const form = h(
    "form",
    {},
    h("label", {}, h("input", { type: "checkbox", name: "days", value: "sat" }), "Saturday"),
    h("label", {}, h("input", { type: "checkbox", name: "days", value: "sun" }), "Sunday"),
  );
  doc.body.append(form);
  const p = planForm(form).inputSchema.properties.days;
  assert.equal(p.type, "array");
  assert.deepEqual(p.items.anyOf.map((c) => c.const), ["sat", "sun"]);
});

test("multiple select becomes an array", () => {
  const { doc, h } = setup();
  const form = h("form", {}, h("select", { name: "tags", multiple: true }, h("option", { value: "a" }, "A"), h("option", { value: "b" }, "B")));
  doc.body.append(form);
  const p = planForm(form).inputSchema.properties.tags;
  assert.equal(p.type, "array");
  assert.equal(p.uniqueItems, true);
});

test("password, file, disabled, unnamed and submit fields are never in the schema", () => {
  const { doc, h } = setup();
  const form = h(
    "form",
    {},
    h("input", { name: "p", type: "password" }),
    h("input", { name: "f", type: "file" }),
    h("input", { name: "d", disabled: true }),
    h("input", { type: "text" }),
    h("input", { name: "go", type: "submit" }),
    h("input", { name: "ok" }),
  );
  doc.body.append(form);
  assert.deepEqual(Object.keys(planForm(form).inputSchema.properties), ["ok"]);
});

test("captcha, honeypot and token fields are excluded automatically; data-webmcp-exclude explicitly", () => {
  const { doc, h } = setup();
  const form = h(
    "form",
    {},
    h("input", { name: "g-recaptcha-response" }),
    h("input", { name: "website_honeypot" }),
    h("input", { name: "internal", "data-webmcp-exclude": true }),
    h("input", { name: "ok" }),
  );
  doc.body.append(form);
  const plan = planForm(form);
  assert.deepEqual(Object.keys(plan.inputSchema.properties), ["ok"]);
  assert.deepEqual(
    plan.excluded.map((x) => [x.name, x.explicit, Boolean(x.auto)]),
    [
      ["g-recaptcha-response", false, true],
      ["website_honeypot", false, true],
      ["internal", true, false],
    ],
  );
});

test("duplicate field names keep the first and report the rest", () => {
  const { doc, h } = setup();
  const form = h("form", {}, h("input", { name: "x" }), h("input", { name: "x" }));
  doc.body.append(form);
  const plan = planForm(form);
  assert.deepEqual(Object.keys(plan.inputSchema.properties), ["x"]);
  assert.equal(plan.excluded[0].reason, "duplicate field name");
});

test("fieldDescription order: data-webmcp-description, toolparamdescription, label, aria-description, aria-label, placeholder", () => {
  const { doc, h } = setup();
  const a = h("input", { id: "a", name: "a", "data-webmcp-description": "Own", toolparamdescription: "Tool", placeholder: "P" });
  const b = h("input", { id: "b", name: "b", toolparamdescription: "Tool" });
  const c = h("input", { id: "c", name: "c", "aria-description": "Aria desc", placeholder: "P" });
  const d = h("input", { id: "d", name: "d", placeholder: "Placeholder" });
  doc.body.append(h("form", {}, h("label", { for: "a" }, "Label A"), a, b, h("label", { for: "c" }, "  "), c, d));
  assert.equal(fieldDescription(a), "Own");
  assert.equal(fieldDescription(b), "Tool");
  assert.equal(fieldDescription(c), "Aria desc");
  assert.equal(fieldDescription(d), "Placeholder");
});

test("descriptions are cleaned and capped at the parameter budget", () => {
  const { doc, h } = setup();
  const el = h("input", { name: "x", "data-webmcp-description": `Line one\nline\u202Etwo ${"x".repeat(300)}` });
  doc.body.append(h("form", {}, el));
  const d = fieldDescription(el);
  assert.ok(!d.includes("\n") && !d.includes("\u202E"));
  assert.equal(Array.from(d).length, LIMITS.paramDescription);
});

test("cleanText removes controls and bidi overrides, keeps Arabic, cuts by code point", () => {
  assert.equal(cleanText("  مرحبا\u0000 \u2066بكم\u2069  "), "مرحبا بكم");
  assert.equal(cleanText("😀😀😀", 2), "😀😀");
  assert.equal(cleanText(null), "");
});

test("cleanInput keeps new lines only for multiline", () => {
  assert.equal(cleanInput("a\r\nb\tc"), "a b c");
  assert.equal(cleanInput("a\r\nb", { multiline: true }), "a\nb");
  assert.equal(cleanInput("x\u0007y\u202Dz"), "xyz");
  assert.equal(cleanInput("abcdef", { max: 3 }), "abc");
});

test("isValidToolName", () => {
  for (const ok of ["searchSite", "a", "book_table-2", "x".repeat(30)]) assert.equal(isValidToolName(ok), true, ok);
  for (const bad of ["", "1abc", "has space", "x".repeat(31), "<script>", "dot.name", null, 5]) assert.equal(isValidToolName(bad), false, String(bad));
});
