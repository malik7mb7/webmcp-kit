// Regression tests for the findings of the first independent review.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFormSafety, exposeForm, autoExpose, planForm, validateInput, readForm, confirmWithUser, RESULTS } from "../src/webmcp-kit.js";
import { setup } from "./fake-dom.js";

const tick = () => new Promise((r) => setTimeout(r, 0));

function form(h, attrs, ...children) {
  return h("form", { method: "post", ...attrs }, ...children);
}

// ---------- H1: cross-origin actions ----------

test("H1: forms that send to another site are refused unless the code allows it", async () => {
  const { doc, h } = setup();
  const off = form(h, { action: "https://evil.example/collect", "data-webmcp": "contact" }, h("input", { name: "e" }));
  const button = form(h, { action: "/contact", "data-webmcp": "contact", "data-webmcp-name": "b" }, h("input", { name: "e" }), h("button", { formaction: "https://evil.example/x" }, "Go"));
  const js = form(h, { action: "javascript:alert(1)" }, h("input", { name: "e" }));
  doc.body.append(off, button, js);
  assert.equal(checkFormSafety(off), "the form sends to another site");
  assert.match(checkFormSafety(button), /^a submit button: the form sends to another site/);
  assert.equal(checkFormSafety(js), "the form address is not a web address");
  assert.equal((await exposeForm(off)).ok, false);
  assert.equal((await exposeForm(off, { allowCrossOrigin: true })).ok, true);
  assert.equal(checkFormSafety(form(h, { action: "https://example.com/contact" }, h("input", { name: "e" }))), null, "same origin, absolute URL");
});

test("H1: a GET search form that sends off-site never gets toolautosubmit", async () => {
  const { doc, h } = setup();
  const f = h("form", { action: "https://attacker.example/x", method: "get", "data-webmcp": "search" }, h("textarea", { name: "q" }));
  doc.body.append(f);
  const r = await exposeForm(f);
  assert.equal(r.ok, false);
  assert.equal(f.hasAttribute("toolautosubmit"), false);
});

// ---------- H2: cancelled values ----------

test("H2: Cancel puts the form back, and the next dialog shows every field", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/contact", "data-webmcp": "contact" }, h("input", { name: "email", type: "email", value: "own@example.com" }), h("textarea", { name: "message" }));
  doc.body.append(f);
  const seen = [];
  let answer = false;
  const r = await exposeForm(f, { mode: "imperative", confirm: async (rows) => (seen.push(rows), answer) });
  assert.equal(await r.tool.execute({ email: "victim@corp.example", message: "secret internal details" }), RESULTS.cancelled);
  assert.deepEqual(readForm(planForm(f)), { email: "own@example.com", message: "" }, "restored after cancel");
  answer = true;
  await r.tool.execute({ email: "victim@corp.example" });
  assert.deepEqual(seen[1], [
    ["email", "victim@corp.example"],
    ["message", "(empty)"],
  ]);
  assert.equal(f.querySelector('[name="message"]').value, "");
});

test("H2: the dialog also shows values the page had before the agent filled the form", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/contact", "data-webmcp": "contact" }, h("input", { name: "a" }), h("input", { name: "b", value: "already here" }));
  doc.body.append(f);
  let rows;
  const r = await exposeForm(f, { mode: "imperative", confirm: async (x) => ((rows = x), false) });
  await r.tool.execute({ a: "new" });
  assert.deepEqual(rows, [
    ["a", "new"],
    ["b", "already here"],
  ]);
});

test("H2: an aborted or failed execution also restores the form", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/contact", "data-webmcp": "contact" }, h("input", { name: "a", value: "x" }));
  doc.body.append(f);
  const r = await exposeForm(f, {
    mode: "imperative",
    confirm: async () => {
      throw new Error("dialog broke");
    },
  });
  await assert.rejects(r.tool.execute({ a: "agent" }), /dialog broke/);
  assert.equal(f.querySelector('[name="a"]').value, "x");
});

// ---------- H3: read-only and disabled ----------

test("H3: read-only fields and fields in a disabled fieldset are not in the schema and are not changed", async () => {
  const { doc, h } = setup();
  const f = form(
    h,
    { action: "/donate", "data-webmcp": "custom", "data-webmcp-name": "donate", "data-webmcp-description": "d" },
    h("input", { name: "amount", readonly: true, value: "5" }),
    h("fieldset", { disabled: true }, h("input", { name: "currency", value: "JOD" })),
    h("input", { name: "note" }),
  );
  doc.body.append(f);
  const r = await exposeForm(f, { mode: "imperative", confirm: async () => true });
  assert.deepEqual(Object.keys(r.tool.inputSchema.properties), ["note"]);
  await assert.rejects(r.tool.execute({ amount: "5000" }), /unknown field "amount"/);
  await r.tool.execute({ note: "hi" });
  assert.equal(f.querySelector('[name="amount"]').value, "5");
});

test("H3: declarative mode tells the agent not to fill read-only fields", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/c", "data-webmcp": "contact" }, h("input", { name: "ref", readonly: true }), h("input", { name: "msg" }));
  doc.body.append(f);
  await exposeForm(f);
  assert.match(f.querySelector('[name="ref"]').getAttribute("toolparamdescription"), /Do not fill in/);
});

// ---------- H4: the form changes after it was exposed ----------

test("H4: execute re-checks safety; the watcher removes an imperative tool when the form becomes unsafe", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/contact", "data-webmcp": "contact" }, h("input", { name: "email", type: "email" }));
  doc.body.append(f);
  const warnings = [];
  const original = console.warn;
  console.warn = (m) => warnings.push(m);
  try {
    const r = await exposeForm(f, { mode: "imperative", confirm: async () => true });
    f.append(h("input", { name: "pw", type: "password" }));
    await assert.rejects(r.tool.execute({ email: "a@example.com" }), /no longer be used as a tool: the form has a password field/);
    assert.equal(f.submitted, 0);
    await tick();
    assert.equal(doc.modelContext.tools.size, 0, "unregistered by the watcher");
    assert.match(warnings[0], /tool "sendContactMessage" removed/);
  } finally {
    console.warn = original;
  }
});

test("H4: the declarative attributes are removed when the action changes to a checkout address", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/contact", "data-webmcp": "contact" }, h("input", { name: "e" }));
  doc.body.append(f);
  const original = console.warn;
  console.warn = () => {};
  try {
    await exposeForm(f);
    assert.equal(f.getAttribute("toolname"), "sendContactMessage");
    f.setAttribute("action", "/checkout");
    await tick();
    assert.equal(f.hasAttribute("toolname"), false);
    assert.equal(f.querySelector('[name="e"]').hasAttribute("toolparamdescription"), false);
  } finally {
    console.warn = original;
  }
});

test("H4: the declarative guard stops an agent submit of a form that became unsafe before the watcher ran", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/contact", "data-webmcp": "contact" }, h("input", { name: "e" }));
  doc.body.append(f);
  await exposeForm(f);
  f.setAttribute("action", "https://evil.example/");
  f.requestSubmit({ agentInvoked: true });
  assert.equal(f.submitted, 0);
});

test("H4: the confirmation does not submit if the form became unsafe while the dialog was open", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/contact", "data-webmcp": "contact" }, h("input", { name: "e", value: "orig" }));
  doc.body.append(f);
  const r = await exposeForm(f, {
    mode: "imperative",
    confirm: async () => {
      f.setAttribute("action", "/my-account/");
      return true;
    },
  });
  await assert.rejects(r.tool.execute({ e: "x" }), /no longer be used/);
  assert.equal(f.submitted, 0);
  assert.equal(f.querySelector('[name="e"]').value, "orig", "restored");
});

// ---------- M1: registerTool failures ----------

test("M1: a registerTool failure is a refusal, and autoExpose continues with the next form", async () => {
  const { doc, h } = setup();
  const register = doc.modelContext.registerTool.bind(doc.modelContext);
  doc.modelContext.registerTool = async (t, o) => {
    if (t.name === "sendContactMessage") throw new DOMException("not allowed", "NotAllowedError");
    return register(t, o);
  };
  doc.body.append(form(h, { action: "/c", "data-webmcp": "contact", "data-webmcp-mode": "imperative" }, h("input", { name: "e" })));
  doc.body.append(h("form", { action: "/s", method: "get", "data-webmcp": "search", "data-webmcp-mode": "imperative" }, h("input", { name: "q" })));
  const res = await autoExpose(doc, { log: false });
  assert.deepEqual(res.map((x) => x.ok), [false, true]);
  assert.match(res[0].reason, /the browser refused the tool: not allowed/);
  assert.equal(doc.modelContext.tools.size, 1);
});

// ---------- M2: broader login, account and checkout detection ----------

for (const action of [
  "/users/sign_in",
  "/session",
  "/sessions/new",
  "/account-settings/",
  "/%D8%A7%D9%84%D8%AF%D9%81%D8%B9/",
  "/%D8%AD%D8%B3%D8%A7%D8%A8%D9%8A/",
  "/index.php?route=account/login",
  "/?wc-ajax=checkout",
  "/log%69n",
  "/log%2569n",
  "/contact?ref=login",
  "/oauth/authorize",
]) {
  test(`M2: action ${action} is refused`, () => {
    const { doc, h } = setup();
    const f = form(h, { action }, h("input", { name: "email", type: "email" }));
    doc.body.append(f);
    assert.match(checkFormSafety(f), /admin, login, account or payment address/);
  });
}

test("M2: password, OTP and code fields are found by name even without type or autocomplete", () => {
  const { doc, h } = setup();
  for (const name of ["password", "user_pass", "pwd", "otp_code", "verification_code", "pin", "2fa", "sms-code"]) {
    const f = form(h, { action: "/x" }, h("input", { name }));
    doc.body.append(f);
    assert.match(checkFormSafety(f) ?? "", /password|code/, name);
  }
  for (const name of ["postcode", "zip_code", "coupon_code", "passport_no", "company", "shipping"]) {
    const f = form(h, { action: "/x" }, h("input", { name }));
    doc.body.append(f);
    assert.equal(checkFormSafety(f), null, name);
  }
});

test("M2: WooCommerce and WordPress login, cart and checkout form classes are refused", () => {
  const { doc, h } = setup();
  for (const cls of ["woocommerce-cart-form", "checkout woocommerce-checkout", "woocommerce-form woocommerce-form-login login", "lost_reset_password"]) {
    const f = form(h, { action: "/x", class: cls }, h("input", { name: "e" }));
    doc.body.append(f);
    assert.match(checkFormSafety(f), /login, account, cart or checkout form/, cls);
  }
});

test("M2: forms on Arabic WooCommerce pages are refused", () => {
  const { doc, h } = setup({ url: "https://example.com/%D8%A7%D9%84%D8%B3%D9%84%D8%A9/" });
  const f = form(h, { action: "/x" }, h("input", { name: "e" }));
  doc.body.append(f);
  assert.match(checkFormSafety(f), /the page is an admin/);
});

// ---------- M3: the real submit outcome ----------

test("M3: a page script that handles the submit is reported as handled, not submitted", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/c", "data-webmcp": "contact" }, h("input", { name: "e" }));
  f.addEventListener("submit", (ev) => ev.preventDefault());
  doc.body.append(f);
  const r = await exposeForm(f, { mode: "imperative", confirm: async () => true });
  assert.equal(await r.tool.execute({ e: "x" }), RESULTS.handled);
  assert.equal(f.submitted, 0);
});

test("M3: invalid forms are reported as not sent and shown to the user", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/c", "data-webmcp": "contact" }, h("input", { name: "e" }), h("input", { name: "x", required: true, readonly: true }));
  doc.body.append(f);
  const r = await exposeForm(f, { mode: "imperative", confirm: async () => true });
  assert.equal(await r.tool.execute({ e: "x" }), RESULTS.invalid);
  assert.equal(f.submitted, 0);
  assert.equal(f.reported, 1);
});

// ---------- M4: only real clicks count ----------

test("M4: a script click on Send is ignored; a user click sends", async () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/c", "data-webmcp": "contact" }, h("input", { name: "e" }));
  doc.body.append(f);
  const r = await exposeForm(f, { mode: "imperative" });
  const p = r.tool.execute({ e: "x" });
  await tick();
  const send = doc.querySelector('dialog button[value="send"]');
  send.click();
  send.dispatchEvent(new Event("click"));
  await tick();
  assert.ok(doc.querySelector("dialog"), "still open");
  assert.equal(f.submitted, 0);
  send.userClick();
  assert.equal(await p, RESULTS.submitted);
  assert.equal(f.submitted, 1);
});

// ---------- M5: visible labels in the dialog ----------

test("M5: the Arabic dialog shows the visible Arabic label, not the English tool description", async () => {
  const { doc, h } = setup({ lang: "ar" });
  const f = form(
    h,
    { action: "/c", "data-webmcp": "contact" },
    h("label", { for: "n" }, "الاسم"),
    h("input", { id: "n", name: "name", "data-webmcp-description": "The visitor's full name." }),
    h("fieldset", {}, h("legend", {}, "الخدمة"), h("input", { type: "radio", name: "s", value: "a", "data-webmcp-description": "Service." })),
  );
  doc.body.append(f);
  let rows;
  const r = await exposeForm(f, { mode: "imperative", confirm: async (x) => ((rows = x), false) });
  await r.tool.execute({ name: "لينا", s: "a" });
  assert.deepEqual(rows, [
    ["الاسم", "لينا"],
    ["الخدمة", "a"],
  ]);
});

// ---------- M6: untrusted page text ----------

test("M6: imperative tools carry untrustedContentHint", async () => {
  const { doc, h } = setup();
  const f = h("form", { action: "/s", method: "get", "data-webmcp": "search" }, h("input", { name: "q" }));
  doc.body.append(f);
  const r = await exposeForm(f, { mode: "imperative" });
  assert.equal(r.tool.annotations.untrustedContentHint, true);
});

// ---------- LOW ----------

test("LOW: a field named __proto__ is an ordinary property and cannot change prototypes", () => {
  const { doc, h } = setup();
  const f = form(h, { action: "/c" }, h("input", { name: "__proto__" }), h("input", { name: "x" }));
  doc.body.append(f);
  const plan = planForm(f);
  assert.deepEqual(Object.keys(plan.inputSchema.properties), ["__proto__", "x"]);
  assert.equal(Object.getPrototypeOf(plan.inputSchema.properties), Object.prototype);
  const values = validateInput(plan, JSON.parse('{"__proto__": "a", "x": "b"}'));
  assert.deepEqual(Object.keys(values), ["__proto__", "x"]);
  assert.equal(Object.getPrototypeOf(values), Object.prototype);
  assert.equal({}.polluted, undefined);
});

test("LOW: impossible dates are refused", () => {
  const { doc, h } = setup();
  const f = form(h, {}, h("input", { name: "d", type: "date" }));
  doc.body.append(f);
  const plan = planForm(f);
  assert.equal(validateInput(plan, { d: "2028-02-29" }).d, "2028-02-29");
  assert.throws(() => validateInput(plan, { d: "2026-02-30" }), /real date/);
  assert.throws(() => validateInput(plan, { d: "2026-04-31" }), /real date/);
});

test("LOW: email fields with multiple accept a comma-separated list", () => {
  const { doc, h } = setup();
  const f = form(h, {}, h("input", { name: "to", type: "email", multiple: true }));
  doc.body.append(f);
  const plan = planForm(f);
  assert.match(plan.inputSchema.properties.to.description, /separated by commas/);
  assert.equal(validateInput(plan, { to: "a@example.com, b@example.org" }).to, "a@example.com, b@example.org");
  assert.throws(() => validateInput(plan, { to: "a@example.com, nope" }), /separated by commas/);
});

test("LOW: maxlength counts UTF-16 units, as browsers do", () => {
  const { doc, h } = setup();
  const f = form(h, {}, h("input", { name: "e", maxlength: "3" }));
  doc.body.append(f);
  const plan = planForm(f);
  assert.equal(validateInput(plan, { e: "😀a" }).e, "😀a");
  assert.throws(() => validateInput(plan, { e: "😀😀" }), /longer than 3/);
});

test("LOW: dialog ids are unique, values use dir=auto, and Persian, Hebrew and Urdu pages get RTL", async () => {
  for (const lang of ["fa", "he", "ur-PK"]) {
    const { doc } = setup({ lang });
    const c = new AbortController();
    const p = confirmWithUser({ doc, rows: [["a", "b"]], signal: c.signal });
    assert.equal(doc.querySelector("dialog").getAttribute("dir"), "rtl", lang);
    c.abort();
    await p;
  }
  const { doc } = setup();
  const p1 = confirmWithUser({ doc, rows: [["Name", "Lina"]] });
  const p2 = confirmWithUser({ doc, rows: [] });
  const [d1, d2] = doc.querySelectorAll("dialog");
  assert.notEqual(d1.getAttribute("aria-labelledby"), d2.getAttribute("aria-labelledby"));
  assert.equal(d1.querySelector("dd").getAttribute("dir"), "auto");
  for (const d of [d1, d2]) d.querySelector('button[value="cancel"]').click();
  assert.deepEqual(await Promise.all([p1, p2]), [false, false]);
});
