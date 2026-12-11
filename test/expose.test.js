import { test } from "node:test";
import assert from "node:assert/strict";
import { exposeForm, autoExpose, RESULTS, KINDS, getModelContext, fillForm, planForm, checkFormSafety } from "../src/webmcp-kit.js";
import { setup, FakeModelContext } from "./fake-dom.js";
import { searchForm, contactForm, bookingForm } from "./fixtures.js";

// ---------- declarative mode ----------

test("declarative search (GET): toolname, tooldescription, toolparamdescription and toolautosubmit", async () => {
  const { doc, h } = setup();
  const form = searchForm(h);
  doc.body.append(form);
  const r = await exposeForm(form);
  assert.deepEqual([r.ok, r.name, r.mode, r.readOnly], [true, "searchSite", "declarative", true]);
  assert.equal(form.getAttribute("toolname"), "searchSite");
  assert.equal(form.getAttribute("tooldescription"), KINDS.search.description);
  assert.equal(form.hasAttribute("toolautosubmit"), true);
  assert.equal(form.querySelector("#q").getAttribute("toolparamdescription"), "Search the site");
  assert.equal(doc.modelContext.tools.size, 0, "declarative mode registers nothing imperatively");
});

test("declarative search with POST is treated as consequential: no toolautosubmit", async () => {
  const { doc, h } = setup();
  const form = searchForm(h, { method: "post" });
  doc.body.append(form);
  const r = await exposeForm(form);
  assert.equal(r.readOnly, false);
  assert.equal(form.hasAttribute("toolautosubmit"), false);
});

test("declarative contact and booking never auto-submit, even if the page set toolautosubmit", async () => {
  const { doc, h } = setup();
  const contact = contactForm(h, { toolautosubmit: "" });
  const booking = bookingForm(h);
  doc.body.append(contact, booking);
  for (const f of [contact, booking]) {
    const r = await exposeForm(f);
    assert.equal(r.ok, true);
    assert.equal(f.hasAttribute("toolautosubmit"), false);
  }
  assert.equal(contact.getAttribute("toolname"), "sendContactMessage");
  assert.equal(booking.getAttribute("toolname"), "requestBooking");
  const radios = booking.querySelectorAll('input[type="radio"]');
  assert.ok(radios.every((r) => r.getAttribute("toolparamdescription") === "Service"));
});

test("declarative guard: an agent-invoked submit with a re-added toolautosubmit is blocked", async () => {
  const { doc, h } = setup();
  const form = contactForm(h);
  doc.body.append(form);
  await exposeForm(form);
  fillForm(planForm(form), { name: "A", email: "a@example.com", message: "m" });
  form.setAttribute("toolautosubmit", "");
  form.requestSubmit({ agentInvoked: true });
  assert.equal(form.submitted, 0);
  assert.equal(form.hasAttribute("toolautosubmit"), false);
  form.requestSubmit({ agentInvoked: false });
  assert.equal(form.submitted, 1, "a normal user submit still works");
});

test("declarative: auto-excluded fields get a do-not-fill description; explicit exclusion is refused", async () => {
  const { doc, h } = setup();
  const a = h("form", { "data-webmcp": "contact" }, h("input", { name: "msg" }), h("input", { name: "captcha_answer" }));
  const b = h("form", { "data-webmcp": "contact", "data-webmcp-name": "other" }, h("input", { name: "msg" }), h("input", { name: "x", "data-webmcp-exclude": "" }));
  doc.body.append(a, b);
  assert.equal((await exposeForm(a)).ok, true);
  assert.match(a.querySelector('[name="captcha_answer"]').getAttribute("toolparamdescription"), /Do not fill in/);
  const rb = await exposeForm(b);
  assert.equal(rb.ok, false);
  assert.match(rb.reason, /needs mode "imperative"/);
});

test("remove() restores the original attributes", async () => {
  const { doc, h } = setup();
  const form = contactForm(h, { toolautosubmit: "" });
  form.querySelector("#email").setAttribute("toolparamdescription", "Original");
  doc.body.append(form);
  const r = await exposeForm(form);
  r.remove();
  assert.equal(form.hasAttribute("toolname"), false);
  assert.equal(form.hasAttribute("toolautosubmit"), true);
  assert.equal(form.querySelector("#email").getAttribute("toolparamdescription"), "Original");
  assert.equal(form.querySelector("#name").hasAttribute("toolparamdescription"), false);
  assert.equal((await exposeForm(form)).ok, true, "can be exposed again after remove()");
});

test("names, descriptions and kinds from options and attributes are validated and cleaned", async () => {
  const { doc, h } = setup();
  const mk = (attrs) => {
    const f = h("form", attrs, h("input", { name: "x" }));
    doc.body.append(f);
    return f;
  };
  assert.match((await exposeForm(mk({ "data-webmcp": "shop" }))).reason, /unknown kind/);
  assert.match((await exposeForm(mk({ "data-webmcp": "custom", "data-webmcp-name": "ok" }))).reason, /needs a description/);
  assert.match((await exposeForm(mk({ "data-webmcp": "custom" }))).reason, /invalid tool name/);
  assert.match((await exposeForm(mk({ "data-webmcp": "contact", "data-webmcp-name": "bad name\"><x>" }))).reason, /invalid tool name/);
  assert.match((await exposeForm(mk({ "data-webmcp": "contact", "data-webmcp-mode": "magic" }))).reason, /unknown mode/);
  const f = mk({ "data-webmcp": "custom", "data-webmcp-name": "quote", "data-webmcp-description": "Ask for a\n\u202Equote " + "y".repeat(600) });
  const r = await exposeForm(f);
  assert.equal(r.ok, true);
  const d = f.getAttribute("tooldescription");
  assert.ok(!d.includes("\n") && !d.includes("\u202E") && Array.from(d).length === 500);
});

test("the same form or the same tool name cannot be exposed twice", async () => {
  const { doc, h } = setup();
  const a = searchForm(h);
  const b = searchForm(h);
  doc.body.append(a, b);
  assert.equal((await exposeForm(a)).ok, true);
  assert.match((await exposeForm(a)).reason, /already exposed/);
  assert.match((await exposeForm(b)).reason, /already uses the tool name "searchSite"/);
  assert.equal((await exposeForm(b, { name: "searchProducts" })).ok, true);
});

test("a form with no fillable fields is refused", async () => {
  const { doc, h } = setup();
  const f = h("form", { "data-webmcp": "contact" }, h("input", { type: "hidden", name: "a" }), h("button", {}, "Go"));
  doc.body.append(f);
  assert.match((await exposeForm(f)).reason, /no fields/);
});

// ---------- imperative mode ----------

async function imperative(build, opts = {}) {
  const { doc, h } = setup(opts.setup);
  const form = build(h);
  doc.body.append(form);
  const r = await exposeForm(form, { mode: "imperative", ...opts.expose });
  return { doc, h, form, r, tool: doc.modelContext?.tools.get(r.name) };
}

test("imperative search: readOnlyHint, fills the form, submits, returns a fixed message", async () => {
  const { form, r, tool } = await imperative(searchForm);
  assert.equal(r.ok, true);
  assert.deepEqual(tool.annotations, { readOnlyHint: true, untrustedContentHint: true });
  assert.deepEqual(tool.inputSchema.required, ["q"]);
  const out = await tool.execute({ q: "opening hours" }, { signal: new AbortController().signal });
  assert.equal(out, RESULTS.searched);
  assert.equal(form.querySelector("#q").value, "opening hours");
  assert.equal(form.submitted, 1);
  assert.equal(form.hasAttribute("toolname"), false, "imperative mode writes no declarative attributes");
});

test("imperative contact: consequentialHint and nothing is sent until the user presses Send", async () => {
  const { doc, form, tool } = await imperative(contactForm);
  assert.deepEqual(tool.annotations, { consequentialHint: true, untrustedContentHint: true });
  const pending = tool.execute({ name: "Lina", email: "lina@example.com", topic: "support", message: "Hello\nthere", copy: true }, {});
  await Promise.resolve();
  const dialog = doc.querySelector("dialog[data-webmcp-confirm]");
  assert.ok(dialog && dialog.open, "the confirmation dialog is open");
  assert.equal(form.submitted, 0, "not sent before confirmation");
  const text = dialog.textContent;
  for (const s of ["Your name", "Lina", "lina@example.com", "Support", "Hello\nthere", "Yes"]) assert.ok(text.includes(s), s);
  dialog.querySelector('button[value="send"]').userClick();
  assert.equal(await pending, RESULTS.submitted);
  assert.equal(form.submitted, 1);
  assert.equal(doc.querySelector("dialog[data-webmcp-confirm]"), null, "dialog removed");
  assert.equal(form.querySelector("#message").value, "Hello\nthere");
  assert.equal(form.querySelector('[name="copy"]').checked, true);
});

test("imperative contact: Cancel, Escape and abort all send nothing", async () => {
  for (const how of ["cancel", "escape", "abort", "close"]) {
    const { doc, form, tool } = await imperative(contactForm);
    const controller = new AbortController();
    const pending = tool.execute({ name: "A", email: "a@example.com", message: "m" }, { signal: controller.signal });
    await Promise.resolve();
    const dialog = doc.querySelector("dialog[data-webmcp-confirm]");
    if (how === "cancel") dialog.querySelector('button[value="cancel"]').click();
    if (how === "escape") dialog.dispatchEvent(new Event("cancel"));
    if (how === "abort") controller.abort();
    if (how === "close") dialog.close();
    assert.equal(await pending, how === "abort" ? RESULTS.aborted : RESULTS.cancelled, how);
    assert.equal(form.submitted, 0, how);
  }
});

test("imperative: an already aborted signal never opens the dialog", async () => {
  const { doc, form, tool } = await imperative(contactForm);
  const c = new AbortController();
  c.abort();
  assert.equal(await tool.execute({ name: "A", email: "a@example.com", message: "m" }, { signal: c.signal }), RESULTS.aborted);
  assert.equal(doc.querySelector("dialog"), null);
  assert.equal(form.submitted, 0);
});

test("imperative: a second call while a confirmation is open is refused", async () => {
  const { doc, tool } = await imperative(contactForm);
  const first = tool.execute({ name: "A", email: "a@example.com", message: "m" });
  await Promise.resolve();
  await assert.rejects(tool.execute({ name: "B", email: "b@example.com", message: "m" }), /already open/);
  doc.querySelector('dialog button[value="cancel"]').click();
  await first;
});

test("imperative: the tool output never echoes field values", async () => {
  const { tool } = await imperative(contactForm, { expose: { confirm: async () => true } });
  const out = await tool.execute({ name: "Private Person", email: "private@example.com", message: "secret text" });
  assert.equal(out, RESULTS.submitted);
  assert.ok(!out.includes("private"));
});

test("imperative: invalid input throws and leaves the form untouched", async () => {
  const { form, tool } = await imperative(contactForm, { expose: { confirm: async () => true } });
  await assert.rejects(tool.execute({ name: "A", email: "not-an-email", message: "m" }), /Invalid input: "email" is not an email address/);
  await assert.rejects(tool.execute({ name: "A", email: "a@example.com", message: "m", admin: true }), /unknown field "admin"/);
  await assert.rejects(tool.execute({ email: "a@example.com", message: "m" }), /"name" is required/);
  assert.equal(form.querySelector("#email").value, "");
  assert.equal(form.submitted, 0);
});

test("imperative: data-webmcp-exclude fields are left out of the schema and not filled", async () => {
  const { form, tool } = await imperative(
    (h) => h("form", { "data-webmcp": "contact" }, h("input", { name: "msg" }), h("input", { name: "internal", "data-webmcp-exclude": "", value: "keep" })),
    { expose: { confirm: async () => true } },
  );
  assert.deepEqual(Object.keys(tool.inputSchema.properties), ["msg"]);
  await assert.rejects(tool.execute({ msg: "x", internal: "changed" }), /unknown field/);
  assert.equal(form.querySelector('[name="internal"]').value, "keep");
});

test("imperative booking with the Arabic dialog", async () => {
  const { doc, form, tool } = await imperative(bookingForm, { setup: { lang: "ar" } });
  const pending = tool.execute({ name: "سارة", phone: "+962 79 123 4567", date: "2026-12-20", time: "10:30", people: 2, service: "cut" });
  await Promise.resolve();
  const dialog = doc.querySelector("dialog[data-webmcp-confirm]");
  assert.equal(dialog.getAttribute("dir"), "rtl");
  assert.ok(dialog.textContent.includes("راجِعه قبل الإرسال"));
  assert.ok(dialog.textContent.includes("Haircut"));
  dialog.querySelector('button[value="send"]').userClick();
  assert.equal(await pending, RESULTS.submitted);
  assert.equal(form.querySelector('input[value="cut"]').checked, true);
  assert.equal(form.querySelector('input[value="color"]').checked, false);
});

test("imperative: dialog text from page labels and agent input is never parsed as HTML", async () => {
  const { doc, tool } = await imperative((h) =>
    h("form", { "data-webmcp": "contact" }, h("label", { for: "m" }, "<img src=x onerror=alert(1)>"), h("input", { id: "m", name: "m" })),
  );
  const pending = tool.execute({ m: "<script>alert(1)</script>" });
  await Promise.resolve();
  const dialog = doc.querySelector("dialog[data-webmcp-confirm]");
  assert.ok(dialog.textContent.includes("<script>alert(1)</script>"), "shown as text");
  assert.equal(dialog.querySelectorAll("script").length + dialog.querySelectorAll("img").length, 0);
  dialog.querySelector('button[value="cancel"]').click();
  await pending;
});

test("imperative: refused when WebMCP is missing; falls back to navigator.modelContext", async () => {
  const none = setup({ webmcp: false });
  const f = searchForm(none.h);
  none.doc.body.append(f);
  assert.match((await exposeForm(f, { mode: "imperative" })).reason, /not available/);

  const old = setup({ webmcp: false });
  old.doc.defaultView.navigator.modelContext = new FakeModelContext();
  assert.equal(getModelContext(old.doc), old.doc.defaultView.navigator.modelContext);
  const g = searchForm(old.h);
  old.doc.body.append(g);
  assert.equal((await exposeForm(g, { mode: "imperative" })).ok, true);
  assert.equal(old.doc.defaultView.navigator.modelContext.tools.size, 1);
});

test("imperative remove() unregisters through the abort signal", async () => {
  const { doc, r } = await imperative(searchForm);
  assert.equal(doc.modelContext.tools.size, 1);
  r.remove();
  assert.equal(doc.modelContext.tools.size, 0);
});

// ---------- autoExpose ----------

test("autoExpose: only marked forms and configured selectors; unmarked forms are untouched", async () => {
  const { doc, h } = setup();
  const marked = searchForm(h);
  const plain = h("form", { class: "newsletter" }, h("input", { name: "email", type: "email" }));
  const viaSelector = h("form", { id: "quote", method: "post" }, h("input", { name: "details" }));
  doc.body.append(marked, plain, viaSelector);
  const results = await autoExpose(doc, {
    forms: [{ selector: "#quote", kind: "custom", name: "requestQuote", description: "Ask for a price quote." }],
    log: false,
  });
  assert.deepEqual(
    results.map((r) => [r.ok, r.name]),
    [
      [true, "requestQuote"],
      [true, "searchSite"],
    ],
  );
  assert.equal(plain.hasAttribute("toolname"), false);
  assert.equal(viaSelector.hasAttribute("toolautosubmit"), false);
});

test("autoExpose: invalid selectors, non-form matches and refusals are reported and logged", async () => {
  const { doc, h } = setup();
  doc.body.append(h("div", { id: "notform" }), h("form", { "data-webmcp": "contact", action: "/wp-login.php" }, h("input", { name: "x" })));
  const warnings = [];
  const original = console.warn;
  console.warn = (m) => warnings.push(m);
  try {
    const results = await autoExpose(doc, { forms: [{ selector: "a[[" }, { selector: "#notform", kind: "contact" }] });
    assert.equal(results.length, 2);
    assert.match(results[0].reason, /invalid selector/);
    assert.match(results[1].reason, /admin, login/);
    assert.equal(warnings.length, 2);
  } finally {
    console.warn = original;
  }
});

test("autoExpose: mode option applies to marked forms unless the form sets its own", async () => {
  const { doc, h } = setup();
  doc.body.append(searchForm(h), contactForm(h, { "data-webmcp-mode": "declarative" }));
  const results = await autoExpose(doc, { mode: "imperative", log: false });
  assert.deepEqual(results.map((r) => r.mode), ["imperative", "declarative"]);
  assert.equal(doc.modelContext.tools.size, 1);
});

test("autoExpose: marked:false uses only the configured selectors", async () => {
  const { doc, h } = setup();
  const marked = searchForm(h);
  const listed = h("form", { id: "c", method: "post" }, h("input", { name: "msg" }));
  doc.body.append(marked, listed);
  const results = await autoExpose(doc, { forms: [{ selector: "#c", kind: "contact" }], marked: false, log: false });
  assert.deepEqual(results.map((r) => r.name), ["sendContactMessage"]);
  assert.equal(marked.hasAttribute("toolname"), false);
});

test("autoExpose: selector rows use the entry mode, then the form's data-webmcp-mode, then the global mode", async () => {
  const { doc, h } = setup();
  doc.body.append(
    h("form", { id: "a", "data-webmcp-mode": "imperative" }, h("input", { name: "q" })),
    h("form", { id: "b" }, h("input", { name: "q" })),
    h("form", { id: "c", "data-webmcp-mode": "imperative" }, h("input", { name: "q" })),
  );
  const results = await autoExpose(doc, {
    forms: [
      { selector: "#a", kind: "custom", name: "a1", description: "A" },
      { selector: "#b", kind: "custom", name: "b1", description: "B" },
      { selector: "#c", kind: "custom", name: "c1", description: "C", mode: "declarative" },
    ],
    mode: "declarative",
    log: false,
  });
  assert.deepEqual(results.map((r) => r.mode), ["imperative", "declarative", "declarative"]);
});

test("each result says who stopped the call: the browser, the user or the agent", async () => {
  assert.doesNotMatch(RESULTS.rejected, /confirmed/);
  assert.doesNotMatch(RESULTS.aborted, /user/);
  const { doc, h } = setup();
  const f = h("form", { action: "/search", role: "search", "data-webmcp": "search" }, h("input", { name: "q", type: "search", required: true }), h("input", { name: "lang", required: true, readonly: true }));
  doc.body.append(f);
  const r = await exposeForm(f, { mode: "imperative" });
  assert.equal(await r.tool.execute({ q: "hours" }), RESULTS.rejected);
  assert.equal(f.submitted, 0);
});

test("two overlapping calls cannot register the same tool name", async () => {
  const { doc, h } = setup();
  const a = searchForm(h);
  const b = searchForm(h);
  doc.body.append(a, b);
  const results = await Promise.all([exposeForm(a, { mode: "imperative" }), exposeForm(b, { mode: "imperative" })]);
  assert.deepEqual(results.map((x) => x.ok), [true, false]);
  assert.match(results[1].reason, /already uses the tool name "searchSite"/);
  results[0].remove();
  assert.equal((await exposeForm(b, { mode: "imperative" })).ok, true, "the name is free again after remove()");
});

test("a failed registration frees the tool name", async () => {
  const { doc, h } = setup();
  const a = searchForm(h);
  doc.body.append(a);
  const register = doc.modelContext.registerTool;
  doc.modelContext.registerTool = async () => {
    throw new Error("no");
  };
  assert.match((await exposeForm(a, { mode: "imperative" })).reason, /browser refused/);
  doc.modelContext.registerTool = register;
  assert.equal((await exposeForm(a, { mode: "imperative" })).ok, true);
});

test("options in a disabled optgroup are not offered", () => {
  const { doc, h } = setup();
  const f = h("form", { action: "/book", method: "post", "data-webmcp": "booking" },
    h("select", { name: "room" }, h("option", { value: "a" }, "A"), h("optgroup", { label: "Closed", disabled: true }, h("option", { value: "b" }, "B")), h("optgroup", { label: "Open" }, h("option", { value: "c" }, "C"))));
  doc.body.append(f);
  assert.deepEqual(planForm(f).inputSchema.properties.room.anyOf.map((o) => o.const), ["a", "c"]);
});
