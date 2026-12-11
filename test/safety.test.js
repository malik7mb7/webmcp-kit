import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFormSafety, exposeForm } from "../src/webmcp-kit.js";
import { setup } from "./fake-dom.js";
import { searchForm, contactForm, bookingForm } from "./fixtures.js";

test("ordinary search, contact and booking forms are allowed", () => {
  const { doc, h } = setup();
  for (const f of [searchForm(h), contactForm(h), bookingForm(h)]) {
    doc.body.append(f);
    assert.equal(checkFormSafety(f), null);
  }
});

test("login forms are refused (password field)", () => {
  const { doc, h } = setup();
  const f = h("form", { action: "/members/enter" }, h("input", { name: "user" }), h("input", { name: "pw", type: "password" }));
  doc.body.append(f);
  assert.equal(checkFormSafety(f), "the form has a password field");
});

test("autocomplete password tokens are refused even on text inputs", () => {
  const { doc, h } = setup();
  const f = h("form", {}, h("input", { name: "x", autocomplete: "new-password" }));
  doc.body.append(f);
  assert.equal(checkFormSafety(f), "the form has a password field");
});

for (const action of [
  "/wp-admin/admin-post.php",
  "https://example.com/wp-login.php?action=lostpassword",
  "/admin/users",
  "/my-account/edit",
  "/checkout",
  "/cart/",
  "/login",
  "/Account",
]) {
  test(`forms sending to ${action} are refused`, () => {
    const { doc, h } = setup();
    const f = h("form", { action, method: "post" }, h("input", { name: "x" }));
    doc.body.append(f);
    assert.match(checkFormSafety(f), /admin, login, account or payment address/);
  });
}

test("paths that only contain a blocked word are allowed (/payments-info, /administration-news)", () => {
  const { doc, h } = setup();
  for (const action of ["/payments-info", "/administration-news", "/contact?ref=newsletter", "/author/sara"]) {
    const f = h("form", { action }, h("input", { name: "x" }));
    doc.body.append(f);
    assert.equal(checkFormSafety(f), null, action);
  }
});

test("forms on an admin page are refused even if the action is harmless", () => {
  const { doc, h } = setup({ url: "https://example.com/wp-admin/options-general.php" });
  const f = searchForm(h);
  doc.body.append(f);
  assert.match(checkFormSafety(f), /the page is an admin/);
});

test("payment fields are refused (autocomplete cc-* or card-like names)", () => {
  const { doc, h } = setup();
  const a = h("form", {}, h("input", { name: "n", autocomplete: "cc-number" }));
  const b = h("form", {}, h("input", { name: "card_number" }));
  const c = h("form", {}, h("input", { name: "cvc" }));
  const d = h("form", {}, h("input", { name: "iban" }));
  doc.body.append(a, b, c, d);
  for (const f of [a, b, c, d]) assert.equal(checkFormSafety(f), "the form has a payment field");
});

test("file uploads and one-time codes are refused", () => {
  const { doc, h } = setup();
  const a = h("form", {}, h("input", { name: "cv", type: "file" }));
  const b = h("form", {}, h("input", { name: "code", autocomplete: "one-time-code" }));
  doc.body.append(a, b);
  assert.equal(checkFormSafety(a), "the form uploads files");
  assert.equal(checkFormSafety(b), "the form asks for a one-time code");
});

test("method dialog and non-form elements are refused", () => {
  const { doc, h } = setup();
  const f = h("form", { method: "dialog" }, h("input", { name: "x" }));
  doc.body.append(f);
  assert.match(checkFormSafety(f), /unsupported method/);
  assert.equal(checkFormSafety(h("div")), "not a form element");
  assert.equal(checkFormSafety(null), "not a form element");
});

test("exposeForm refuses unsafe forms and writes no attributes", async () => {
  const { doc, h } = setup();
  const f = h("form", { action: "/wp-login.php", "data-webmcp": "contact" }, h("input", { name: "log" }));
  doc.body.append(f);
  const r = await exposeForm(f);
  assert.equal(r.ok, false);
  assert.equal(f.hasAttribute("toolname"), false);
});
