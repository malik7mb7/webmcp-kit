import { test } from "node:test";
import assert from "node:assert/strict";
import { planForm, validateInput, fillForm, LIMITS } from "../src/webmcp-kit.js";
import { setup } from "./fake-dom.js";
import { contactForm, bookingForm } from "./fixtures.js";

function plans() {
  const { doc, h } = setup();
  const contact = contactForm(h);
  const booking = bookingForm(h);
  doc.body.append(contact, booking);
  return { contact: planForm(contact), booking: planForm(booking), contactForm: contact, bookingForm: booking, h, doc };
}

test("accepts a JSON string (older Chrome builds) and plain objects", () => {
  const { contact } = plans();
  const input = { name: "A", email: "a@example.com", message: "m" };
  assert.deepEqual(validateInput(contact, JSON.stringify(input)), input);
  assert.deepEqual(validateInput(contact, input), input);
});

test("refuses non-objects and bad JSON", () => {
  const { contact } = plans();
  assert.throws(() => validateInput(contact, "{bad"), /not valid JSON/);
  assert.throws(() => validateInput(contact, [1]), /expected an object/);
  assert.throws(() => validateInput(contact, 5), /expected an object/);
});

test("null and undefined values count as missing", () => {
  const { contact } = plans();
  assert.throws(() => validateInput(contact, { name: null, email: "a@example.com", message: "m" }), /"name" is required/);
});

test("an empty string for a required field is refused; for an optional one it is kept", () => {
  const { contact, booking } = plans();
  assert.throws(() => validateInput(contact, { name: " \u202E ", email: "a@example.com", message: "m" }), /"name" is required/);
  assert.throws(() => validateInput(contact, { name: "A", email: "a@example.com", message: "" }), /"message" is required/);
  const v = validateInput(booking, { name: "N", phone: "0791234567", date: "2026-01-02", time: "08:00", service: "cut", people: null });
  assert.equal(v.people, undefined);
  const { doc, h } = setup();
  const f = h("form", {}, h("input", { name: "note" }));
  doc.body.append(f);
  assert.deepEqual(validateInput(planForm(f), { note: "" }), { note: "" });
});

test("select and radio values must be one of the choices", () => {
  const { contact, booking } = plans();
  assert.throws(() => validateInput(contact, { name: "A", email: "a@example.com", message: "m", topic: "old" }), /must be one of: sales, support/);
  assert.throws(() => validateInput(booking, { name: "N", phone: "0791234567", date: "2026-01-02", time: "08:00", service: "massage" }), /"service" must be one of/);
});

test("numbers: strings are converted, bounds checked, NaN refused", () => {
  const { booking } = plans();
  const base = { name: "N", phone: "0791234567", date: "2026-01-02", time: "08:00", service: "cut" };
  assert.equal(validateInput(booking, { ...base, people: "3" }).people, 3);
  assert.throws(() => validateInput(booking, { ...base, people: 0 }), /at least 1/);
  assert.throws(() => validateInput(booking, { ...base, people: 9 }), /at most 8/);
  assert.throws(() => validateInput(booking, { ...base, people: "two" }), /must be a number/);
  assert.throws(() => validateInput(booking, { ...base, people: Infinity }), /must be a number/);
});

test("dates, times and patterns are checked", () => {
  const { booking } = plans();
  const base = { name: "N", phone: "0791234567", date: "2026-01-02", time: "08:00", service: "cut" };
  assert.throws(() => validateInput(booking, { ...base, date: "02/01/2026" }), /must be a real date/);
  assert.throws(() => validateInput(booking, { ...base, time: "8 am" }), /expected format/);
  assert.throws(() => validateInput(booking, { ...base, phone: "call me" }), /expected format/);
});

test("booleans must be real booleans", () => {
  const { contact } = plans();
  assert.throws(() => validateInput(contact, { name: "A", email: "a@example.com", message: "m", copy: "yes" }), /true or false/);
});

test("strings: objects refused, too long refused, controls removed, single-line fields flattened", () => {
  const { contact } = plans();
  const base = { name: "A", email: "a@example.com", message: "m" };
  assert.throws(() => validateInput(contact, { ...base, name: { toString: () => "x" } }), /must be a string/);
  assert.throws(() => validateInput(contact, { ...base, message: "x".repeat(1001) }), /longer than 1000/);
  const v = validateInput(contact, { ...base, name: "Lina\nHaddad\u202E", message: "line 1\r\nline 2\u0000" });
  assert.equal(v.name, "Lina Haddad");
  assert.equal(v.message, "line 1\nline 2");
});

test("URL fields accept only http and https", () => {
  const { doc, h } = setup();
  const f = h("form", {}, h("input", { name: "site", type: "url" }));
  doc.body.append(f);
  const plan = planForm(f);
  assert.equal(validateInput(plan, { site: "https://example.com/a" }).site, "https://example.com/a");
  assert.throws(() => validateInput(plan, { site: "javascript:alert(1)" }), /http or https/);
  assert.throws(() => validateInput(plan, { site: "not a url" }), /not a valid address/);
});

test("lists: must be arrays of choices; duplicates collapse", () => {
  const { doc, h } = setup();
  const f = h(
    "form",
    {},
    h("input", { type: "checkbox", name: "d", value: "sat" }),
    h("input", { type: "checkbox", name: "d", value: "sun" }),
    h("select", { name: "t", multiple: true }, h("option", { value: "a" }, "A"), h("option", { value: "b" }, "B")),
  );
  doc.body.append(f);
  const plan = planForm(f);
  assert.deepEqual(validateInput(plan, { d: ["sun", "sun"], t: ["b"] }), { d: ["sun"], t: ["b"] });
  assert.throws(() => validateInput(plan, { d: "sun" }), /must be a list/);
  assert.throws(() => validateInput(plan, { t: ["c"] }), /not a choice/);
  fillForm(plan, { d: ["sun"], t: ["b"] });
  assert.deepEqual(f.querySelectorAll('input[type="checkbox"]').map((c) => c.checked), [false, true]);
  assert.deepEqual(f.querySelector("select").options.map((o) => o.selected), [false, true]);
});

test("an invalid pattern on the page is ignored instead of breaking the tool", () => {
  const { doc, h } = setup();
  const f = h("form", {}, h("input", { name: "x", pattern: "[" }));
  doc.body.append(f);
  assert.equal(validateInput(planForm(f), { x: "anything" }).x, "anything");
});

test("fillForm fires input and change events", () => {
  const { contact, contactForm: form } = plans();
  const seen = [];
  const email = form.querySelector("#email");
  email.addEventListener("input", () => seen.push("input"));
  email.addEventListener("change", () => seen.push("change"));
  fillForm(contact, { email: "a@example.com" });
  assert.deepEqual(seen, ["input", "change"]);
  assert.equal(email.value, "a@example.com");
});

test("default value cap applies to fields without maxlength", () => {
  const { doc, h } = setup();
  const f = h("form", {}, h("textarea", { name: "x" }));
  doc.body.append(f);
  assert.throws(() => validateInput(planForm(f), { x: "y".repeat(LIMITS.value + 1) }), /longer than 2000/);
});

test("date and time fields: min and max are described and enforced", () => {
  const { doc, h } = setup();
  const f = h(
    "form",
    {},
    h("label", { for: "t" }, "Time"),
    h("input", { id: "t", name: "time", type: "time", min: "09:00", max: "17:00" }),
    h("input", { name: "day", type: "date", min: "2026-12-01", "aria-label": "Day" }),
    h("input", { name: "bad", type: "date", min: "soon", "aria-label": "Bad" }),
  );
  doc.body.append(f);
  const plan = planForm(f);
  assert.equal(plan.inputSchema.properties.time.description, "Time Allowed: 09:00 to 17:00.");
  assert.equal(plan.inputSchema.properties.day.description, "Day Earliest: 2026-12-01.");
  assert.equal(plan.inputSchema.properties.bad.description, "Bad", "an invalid min is ignored");
  assert.equal(validateInput(plan, { time: "09:00", day: "2026-12-01" }).time, "09:00");
  assert.throws(() => validateInput(plan, { time: "08:59" }), /not be before 09:00/);
  assert.throws(() => validateInput(plan, { time: "17:30" }), /not be after 17:00/);
  assert.throws(() => validateInput(plan, { day: "2026-11-30" }), /not be before 2026-12-01/);
});
