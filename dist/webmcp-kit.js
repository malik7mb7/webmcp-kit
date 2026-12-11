/*! webmcp-kit 0.1.0 | MIT License | malik7mb7 | https://malik7mb7.com/en/ */
// Built from src/webmcp-kit.js by scripts/build.mjs. Do not edit this copy.
(function () {
"use strict";
// webmcp-kit: expose existing HTML forms as WebMCP tools for browser AI agents.
// Zero dependencies. Runs in the browser; tested in Node.js with a small fake DOM.
//
// WebMCP is a Draft Community Group Report and a Chrome origin trial. Every call
// into the browser API is in this file, so following spec changes means editing one place.

const VERSION = "0.1.0";

/** Length budgets. Chrome's secure-tools guide recommends these sizes. */
const LIMITS = Object.freeze({ name: 30, description: 500, paramDescription: 150, value: 2000 });

const KINDS = Object.freeze({
  search: {
    name: "searchSite",
    description: "Search this website. Fills in the site search form and opens the results page.",
  },
  contact: {
    name: "sendContactMessage",
    description: "Fill in the contact form so the user can review the message and send it to the site owner.",
  },
  booking: {
    name: "requestBooking",
    description: "Fill in the booking request form so the user can review the request and send it to the site owner.",
  },
  custom: { name: "", description: "" },
});

const MESSAGES = {
  en: {
    title: "An AI agent filled in this form for you. Check it before sending.",
    send: "Send",
    cancel: "Cancel",
    yes: "Yes",
    no: "No",
    empty: "(empty)",
  },
  ar: {
    title: "ملأ وكيل ذكاء اصطناعي هذا النموذج نيابةً عنك. راجِعه قبل الإرسال.",
    send: "إرسال",
    cancel: "إلغاء",
    yes: "نعم",
    no: "لا",
    empty: "(فارغ)",
  },
};

const RESULTS = Object.freeze({
  searched: "The search form was submitted. The results page is loading.",
  submitted: "The user confirmed and the form was submitted. The page shows the result.",
  handled: "The user confirmed. The page handles the form itself and shows whether it was sent.",
  invalid: "The user confirmed, but the browser found values it does not accept. Nothing was sent; the user can correct the form.",
  rejected: "The browser found values it does not accept. Nothing was sent; the user can correct the form.",
  cancelled: "The user cancelled. Nothing was sent, and the form was put back as it was.",
  aborted: "The call was cancelled. Nothing was sent, and the form was put back as it was.",
});

const NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,29}$/;
// C0/C1 controls except tab and newline, plus bidi embedding, override and isolate characters.
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;
const SKIP_TYPES = new Set(["submit", "button", "reset", "image", "hidden"]);
const FIELD_TAGS = new Set(["input", "select", "textarea"]);
const RTL_LANG_RE = /^(ar|fa|he|iw|ur|ps|sd|ckb|yi|dv)(-|$)/;

// URL words of admin, login, account, cart, checkout and payment pages. A path segment or query
// part is cut into words at ".", "_" and "-" (so "admin.php", "admin_login" and "sign-in.php" are
// read too). It is blocked when one word, or a run of up to three joined words, equals one of
// BLOCKED_WORDS or BLOCKED_PREFIXES. Form addresses are stricter: a whole segment that starts with
// one of BLOCKED_PREFIXES ("accounts", "login2") is blocked too.
const BLOCKED_WORDS = new Set([
  "wp-admin", "wp-login.php", "admin", "administrator", "auth", "oauth", "sso", "logout", "log-out", "register", "signup",
  "sign-up", "sign_up", "registration", "cart", "basket", "payment", "pay", "billing", "lostpassword", "resetpass", "rp",
  "profile-edit", "edit-profile", "edit-account",
  "حسابي", "الحساب", "الدفع", "السلة", "سلة-المشتريات", "تسجيل-الدخول", "تسجيل-الخروج", "إتمام-الطلب", "اتمام-الطلب", "الطلب",
]);
const BLOCKED_PREFIXES = ["account", "my-account", "login", "log-in", "log_in", "signin", "sign-in", "sign_in", "checkout", "password", "lost-password", "reset-password", "session"];
// Form classes of login, account, cart and checkout forms (WordPress, WooCommerce and common themes).
const BLOCKED_FORM_CLASS_RE =
  /^(loginform|login|login-form|register|registerform|lost_reset_password|checkout|woocommerce-checkout|woocommerce-cart-form|woocommerce-form-login|woocommerce-form-register|woocommerce-editaccountform|woocommerce-resetpassword|woocommerce-form-coupon|edd_form)$/i;
const PAYMENT_NAME_RE = /(card.?(number|num|no)|cc.?(num|number|exp|csc)|cvv|cvc|iban|routing|account.?number)/i;
const SECRET_NAME_RE = /password|passwd|(^|[^a-z])(pass|passcode|passphrase|pwd|pin|otp|totp|2fa|mfa)([^a-z]|$)|(verif[a-z]*|auth|security|sms|login|access|one.?time)[_-]?code/i;
// Visible fields the agent must not fill (the user completes them).
const AUTO_EXCLUDE_RE = /(captcha|honeypot|nonce|token|_wpnonce|g-recaptcha|h-captcha|turnstile)/i;
const DO_NOT_FILL = "Do not fill in. The user completes this field.";

const exposedForms = new WeakSet();
const namesByDoc = new WeakMap();
let dialogCount = 0;

/** Cut a string to at most `max` UTF-16 units (as HTML maxlength counts) without splitting a surrogate pair. */
function cutUnits(text, max) {
  if (text.length <= max) return text;
  let out = text.slice(0, max);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

/**
 * Clean text that becomes a tool name, description or dialog line.
 * Removes control and bidi-override characters, collapses white space and cuts to `max` code points.
 */
function cleanText(value, max = LIMITS.description) {
  const text = String(value ?? "").replace(CONTROL_RE, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join("").trimEnd() : text;
}

/** Clean a value an agent sends. Keeps new lines only when `multiline` is true. `max` counts UTF-16 units, like HTML maxlength. */
function cleanInput(value, { multiline = false, max = LIMITS.value } = {}) {
  let text = String(value ?? "").replace(/\r\n?/g, "\n").replace(CONTROL_RE, "");
  if (!multiline) text = text.replace(/[\n\t]+/g, " ");
  return cutUnits(text, max);
}

/** True when `name` is a valid tool name for this kit (letter first, then letters, digits, _ or -, at most 30). */
function isValidToolName(name) {
  return typeof name === "string" && NAME_RE.test(name);
}

/** The WebMCP object of a document, or null. Prefers `document.modelContext`, falls back to the older `navigator.modelContext`. */
function getModelContext(doc = globalThis.document) {
  if (!doc) return null;
  const view = doc.defaultView ?? globalThis;
  return doc.modelContext ?? view?.navigator?.modelContext ?? null;
}

function lower(v) {
  return String(v ?? "").toLowerCase();
}

function fieldType(el) {
  const tag = lower(el.tagName);
  if (tag === "select") return el.multiple ? "select-multiple" : "select";
  if (tag === "textarea") return "textarea";
  return lower(el.getAttribute("type") || "text");
}

function attr(el, name) {
  const v = el.getAttribute(name);
  return v === null || v === undefined ? "" : String(v);
}

function decode(part) {
  let text = part;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(text);
      if (next === text) break;
      text = next;
    } catch {
      break;
    }
  }
  return text.normalize("NFC").toLowerCase();
}

const BLOCKED_WHOLE = new Set([...BLOCKED_WORDS, ...BLOCKED_PREFIXES]);

function blockedToken(token, { prefixes }) {
  if (!token) return false;
  const bare = token.replace(/\.[a-z0-9]{1,5}$/, "");
  if (BLOCKED_WHOLE.has(token) || BLOCKED_WHOLE.has(bare)) return true;
  if (prefixes && BLOCKED_PREFIXES.some((p) => token.startsWith(p))) return true;
  const words = token.split(/[._-]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 3 && i + n <= words.length; n++) {
      const run = words.slice(i, i + n);
      if (["-", "_", ""].some((joint) => BLOCKED_WHOLE.has(run.join(joint)))) return true;
    }
  }
  return false;
}

function pageUrl(doc) {
  const href = doc?.location?.href || doc?.baseURI || "http://localhost/";
  try {
    return new URL(href);
  } catch {
    return new URL("http://localhost/");
  }
}

/**
 * True when the path (and, with `query`, the query string) of `url` belongs to an admin, login,
 * account, cart or payment page. `prefixes` also blocks segments that start with a blocked word.
 */
function blockedUrl(url, { query = true, prefixes = true } = {}) {
  const parts = url.pathname.split("/").map(decode);
  if (query) for (const [k, v] of url.searchParams) parts.push(...`${k}/${v}`.split(/[/=&]/).map(decode));
  return parts.some((part) => blockedToken(part, { prefixes }));
}

function targetUrl(value, doc) {
  try {
    return new URL(value || "", doc?.baseURI || pageUrl(doc).href);
  } catch {
    return null;
  }
}

/**
 * Buttons that can change where or how the form is sent. form.elements leaves out
 * <input type="image">, so the form's own descendants are searched too, and so are buttons
 * elsewhere in the document that name the form with form="id".
 */
function submitButtons(form, doc) {
  const found = new Set();
  const add = (el) => {
    const tag = lower(el?.tagName);
    if ((tag === "button" || tag === "input") && (el.hasAttribute?.("formaction") || el.hasAttribute?.("formmethod"))) found.add(el);
  };
  for (const el of Array.from(form.elements ?? [])) add(el);
  for (const el of Array.from(form.querySelectorAll?.("[formaction],[formmethod]") ?? [])) add(el);
  const id = attr(form, "id");
  if (id) for (const el of Array.from(doc?.querySelectorAll?.("[form]") ?? [])) if (el.getAttribute("form") === id) add(el);
  return [...found];
}

function formFields(form) {
  return Array.from(form.elements ?? []).filter((el) => FIELD_TAGS.has(lower(el.tagName)));
}

function checkTarget(value, doc, allowCrossOrigin) {
  const url = targetUrl(value, doc);
  if (!url) return "the form address is not valid";
  if (!["http:", "https:", "file:"].includes(url.protocol)) return "the form address is not a web address";
  if (blockedUrl(url)) return "the form sends to an admin, login, account or payment address";
  if (!allowCrossOrigin && url.origin !== pageUrl(doc).origin) return "the form sends to another site";
  return null;
}

/**
 * Check whether a form may become a tool. Returns null when it may, or a short reason when it may not.
 * Refuses login, admin, account, cart, checkout and payment forms, file uploads, password and code fields,
 * and forms that send to another site (unless `allowCrossOrigin` is true).
 */
function checkFormSafety(form, doc = form?.ownerDocument, { allowCrossOrigin = false } = {}) {
  if (!form || lower(form.tagName) !== "form") return "not a form element";
  const method = lower(form.getAttribute("method") || "get").trim() || "get";
  if (method !== "get" && method !== "post") return `unsupported method "${cleanText(method, 20)}"`;
  // A page opened from disk has a folder path, not a site address, so it is not checked.
  const page = pageUrl(doc);
  if (page.protocol !== "file:" && blockedUrl(page, { query: false, prefixes: false })) return "the page is an admin, login, account or payment page";
  const classes = attr(form, "class").split(/\s+/).filter(Boolean);
  if (classes.some((c) => BLOCKED_FORM_CLASS_RE.test(c))) return "the form is a login, account, cart or checkout form";
  const target = checkTarget(form.getAttribute("action"), doc, allowCrossOrigin);
  if (target) return target;
  for (const el of submitButtons(form, doc)) {
    if (el.hasAttribute("formaction")) {
      const other = checkTarget(el.getAttribute("formaction"), doc, allowCrossOrigin);
      if (other) return `a submit button: ${other}`;
    }
    if (el.hasAttribute("formmethod") && (lower(el.getAttribute("formmethod")).trim() || "get") !== method) {
      return "a submit button sends the form with another method";
    }
  }
  for (const el of formFields(form)) {
    const type = fieldType(el);
    const auto = lower(el.getAttribute("autocomplete"));
    const id = `${attr(el, "name")} ${attr(el, "id")}`;
    if (type === "password" || auto.includes("password")) return "the form has a password field";
    if (type === "file") return "the form uploads files";
    if (/(^|\s)cc-/.test(auto) || (type !== "hidden" && PAYMENT_NAME_RE.test(id))) return "the form has a payment field";
    if (auto.includes("one-time-code")) return "the form asks for a one-time code";
    if (SECRET_NAME_RE.test(id)) return "the form has a password or security code field";
  }
  return null;
}

function labelText(el) {
  const labels = el.labels ? Array.from(el.labels) : [];
  for (const label of labels) {
    const t = cleanText(label.textContent, LIMITS.paramDescription);
    if (t) return t;
  }
  return "";
}

/** Description of one field: data-webmcp-description, toolparamdescription, label, aria-description, aria-label, placeholder. */
function fieldDescription(el) {
  for (const source of [attr(el, "data-webmcp-description"), attr(el, "toolparamdescription")]) {
    const t = cleanText(source, LIMITS.paramDescription);
    if (t) return t;
  }
  const fromLabel = labelText(el);
  if (fromLabel) return fromLabel;
  for (const name of ["aria-description", "aria-label", "placeholder", "title"]) {
    const t = cleanText(attr(el, name), LIMITS.paramDescription);
    if (t) return t;
  }
  return "";
}

function legendText(el) {
  const legend = el.closest?.("fieldset")?.querySelector?.("legend");
  return legend ? cleanText(legend.textContent, LIMITS.paramDescription) : "";
}

function groupDescription(els) {
  const own = cleanText(attr(els[0], "data-webmcp-description"), LIMITS.paramDescription);
  return own || legendText(els[0]);
}

/** The text the visitor sees for a field: its label, its group's legend, aria-label or placeholder. Used in the confirmation dialog. */
function visibleLabel(field, description) {
  const el = field.els[0];
  if (field.type === "radio-group" || field.type === "checkbox-group") {
    const t = legendText(el);
    if (t) return t;
  } else {
    const t = labelText(el);
    if (t) return t;
  }
  for (const name of ["aria-label", "placeholder", "title"]) {
    const t = cleanText(attr(el, name), LIMITS.paramDescription);
    if (t) return t;
  }
  return cleanText(description || field.name, 80);
}

function optionChoices(select) {
  return Array.from(select.options ?? [])
    .filter((o) => !o.disabled && !o.closest?.("optgroup")?.disabled && String(o.value) !== "")
    .map((o) => ({ const: String(o.value), title: cleanText(o.textContent || o.value, LIMITS.paramDescription) }));
}

function numAttr(el, name) {
  const raw = el.getAttribute(name);
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

const TEXT_RANGE_TYPES = new Set(["date", "time", "datetime-local", "month"]);
const RANGE_FORMATS = {
  date: /^\d{4}-\d{2}-\d{2}$/,
  time: /^\d{2}:\d{2}(:\d{2})?$/,
  "datetime-local": /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/,
  month: /^\d{4}-\d{2}$/,
};

/** min and max of date and time fields. They compare correctly as strings because the formats are fixed-width. */
function textRange(el, type) {
  const read = (name) => {
    const v = attr(el, name);
    return RANGE_FORMATS[type].test(v) ? v : "";
  };
  const min = read("min");
  const max = read("max");
  return min || max ? { min, max } : null;
}

function stringSchema(el, type) {
  const s = { type: "string" };
  const maxAttr = numAttr(el, "maxlength");
  s.maxLength = maxAttr !== undefined && maxAttr >= 0 ? Math.min(maxAttr, LIMITS.value) : LIMITS.value;
  const minAttr = numAttr(el, "minlength");
  if (minAttr !== undefined && minAttr > 0) s.minLength = minAttr;
  if (type === "email" && !el.multiple) s.format = "email";
  else if (type === "url") s.format = "uri";
  else if (type === "date") s.format = "date";
  else if (type === "time") s.pattern = "^([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d)?$";
  else if (type === "datetime-local") s.pattern = "^\\d{4}-\\d{2}-\\d{2}T([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d)?$";
  else if (type === "month") s.pattern = "^\\d{4}-(0[1-9]|1[0-2])$";
  const pattern = el.getAttribute("pattern");
  if (pattern && !s.pattern && type !== "date" && type !== "email") s.pattern = `^(?:${pattern})$`;
  return s;
}

/** Fields an agent must not change: disabled (also inside a disabled fieldset) or read-only. */
function isInert(el) {
  return Boolean(el.disabled || el.readOnly || el.hasAttribute?.("readonly") || el.closest?.("fieldset[disabled]"));
}

/**
 * Read a form and plan the tool: JSON Schema for the input, and the fields behind each property.
 * Hidden, button, password, file, disabled and read-only fields are never part of the schema. Field values are never read.
 * In declarative mode the browser builds its own schema from the form; this plan is what imperative mode registers.
 */
function planForm(form) {
  const properties = new Map();
  const required = [];
  const fields = new Map();
  const excluded = [];
  const groups = new Map();

  for (const el of formFields(form)) {
    const name = attr(el, "name");
    const type = fieldType(el);
    if (!name || SKIP_TYPES.has(type)) continue;
    if (type === "password" || type === "file") continue;
    if (isInert(el)) {
      if (type !== "radio" && type !== "checkbox") excluded.push({ name, reason: "disabled or read-only", explicit: false, auto: true, el });
      continue;
    }
    if (el.hasAttribute("data-webmcp-exclude")) {
      excluded.push({ name, reason: "excluded by data-webmcp-exclude", explicit: true, el });
      continue;
    }
    if (AUTO_EXCLUDE_RE.test(name)) {
      excluded.push({ name, reason: "the user completes this field", explicit: false, auto: true, el });
      continue;
    }
    if (type === "radio" || type === "checkbox") {
      const key = `${type}:${name}`;
      if (!groups.has(key)) groups.set(key, { name, type, els: [] });
      groups.get(key).els.push(el);
      continue;
    }
    if (fields.has(name)) {
      excluded.push({ name, reason: "duplicate field name", explicit: false, el });
      continue;
    }
    let schema;
    if (type === "select" || type === "select-multiple") {
      const choices = optionChoices(el);
      schema = type === "select" ? { type: "string", anyOf: choices } : { type: "array", items: { type: "string", anyOf: choices }, uniqueItems: true };
    } else if (type === "number" || type === "range") {
      schema = { type: "number" };
      const min = numAttr(el, "min");
      const max = numAttr(el, "max");
      if (min !== undefined) schema.minimum = min;
      if (max !== undefined) schema.maximum = max;
    } else {
      schema = stringSchema(el, type);
    }
    let description = fieldDescription(el);
    const range = TEXT_RANGE_TYPES.has(type) ? textRange(el, type) : null;
    if (range) {
      const note = range.min && range.max ? `Allowed: ${range.min} to ${range.max}.` : range.min ? `Earliest: ${range.min}.` : `Latest: ${range.max}.`;
      description = cleanText(description ? `${description} ${note}` : note, LIMITS.paramDescription);
    }
    if (type === "email" && el.multiple) {
      description = cleanText(`${description ? `${description} ` : ""}One or more email addresses, separated by commas.`, LIMITS.paramDescription);
    }
    if (description) schema.description = description;
    properties.set(name, schema);
    fields.set(name, { name, type, els: [el], multiline: type === "textarea", range, multipleEmail: type === "email" && el.multiple });
    if (el.required) required.push(name);
  }

  for (const g of groups.values()) {
    if (fields.has(g.name)) {
      excluded.push({ name: g.name, reason: "duplicate field name", explicit: false, el: g.els[0] });
      continue;
    }
    let schema;
    if (g.type === "radio") {
      schema = { type: "string", anyOf: g.els.map((r) => ({ const: String(r.value), title: labelText(r) || String(r.value) })) };
    } else if (g.els.length === 1) {
      schema = { type: "boolean" };
    } else {
      schema = {
        type: "array",
        items: { type: "string", anyOf: g.els.map((c) => ({ const: String(c.value), title: labelText(c) || String(c.value) })) },
        uniqueItems: true,
      };
    }
    const description = g.type === "checkbox" && g.els.length === 1 ? fieldDescription(g.els[0]) : groupDescription(g.els);
    if (description) schema.description = description;
    properties.set(g.name, schema);
    fields.set(g.name, { name: g.name, type: g.els.length === 1 && g.type === "checkbox" ? "checkbox" : `${g.type}-group`, els: g.els });
    if (g.els.some((e) => e.required)) required.push(g.name);
  }

  // Object.fromEntries defines own properties, so a field named "__proto__" stays an ordinary key.
  const inputSchema = { type: "object", properties: Object.fromEntries(properties), additionalProperties: false };
  if (required.length) inputSchema.required = required;
  return { inputSchema, fields, excluded };
}

const EMAIL_RE = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function fail(message) {
  throw new TypeError(`Invalid input: ${message}`);
}

function isRealDate(text) {
  const m = DATE_RE.exec(text);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function checkString(name, value, schema, field) {
  if (typeof value !== "string" && typeof value !== "number") fail(`"${name}" must be a string`);
  const raw = String(value);
  if (schema.maxLength !== undefined && raw.length > schema.maxLength) fail(`"${name}" is longer than ${schema.maxLength} characters`);
  const text = cleanInput(raw, { multiline: field?.multiline, max: schema.maxLength ?? LIMITS.value });
  if (text.trim() === "") return "";
  if (schema.minLength && text.length < schema.minLength) fail(`"${name}" is shorter than ${schema.minLength} characters`);
  if (schema.format === "email" && !EMAIL_RE.test(text.trim())) fail(`"${name}" is not an email address`);
  if (field?.multipleEmail && !text.split(",").every((part) => EMAIL_RE.test(part.trim()))) fail(`"${name}" must be email addresses separated by commas`);
  if (schema.format === "date" && !isRealDate(text)) fail(`"${name}" must be a real date like 2026-12-31`);
  if (schema.format === "uri") {
    let url = null;
    try {
      url = new URL(text);
    } catch {
      fail(`"${name}" is not a valid address`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") fail(`"${name}" must be an http or https address`);
  }
  if (schema.pattern) {
    let re = null;
    try {
      re = new RegExp(schema.pattern, "u");
    } catch {
      re = null; // An invalid page pattern is ignored, as browsers do.
    }
    if (re && !re.test(text)) fail(`"${name}" does not have the expected format`);
  }
  if (schema.anyOf && !schema.anyOf.some((c) => c.const === text)) fail(`"${name}" must be one of: ${schema.anyOf.map((c) => c.const).join(", ")}`);
  const range = field?.range;
  if (range?.min && text < range.min) fail(`"${name}" must not be before ${range.min}`);
  if (range?.max && text > range.max) fail(`"${name}" must not be after ${range.max}`);
  return text;
}

/**
 * Validate agent input against a plan from planForm(). Returns clean values.
 * Unknown properties, wrong types, missing required fields and values outside the choices are refused.
 * Older Chrome builds passed the input as a JSON string; that is accepted too.
 */
function validateInput(plan, input) {
  let data = input ?? {};
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      fail("not valid JSON");
    }
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) fail("expected an object");
  const { properties, required = [] } = plan.inputSchema;
  for (const key of Object.keys(data)) {
    if (!Object.hasOwn(properties, key)) fail(`unknown field "${cleanText(key, 60)}"`);
  }
  const values = new Map();
  for (const [name, schema] of Object.entries(properties)) {
    const field = plan.fields.get(name);
    if (!Object.hasOwn(data, name) || data[name] === null || data[name] === undefined) continue;
    const value = data[name];
    if (schema.type === "boolean") {
      if (typeof value !== "boolean") fail(`"${name}" must be true or false`);
      values.set(name, value);
    } else if (schema.type === "number") {
      const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
      if (typeof n !== "number" || !Number.isFinite(n)) fail(`"${name}" must be a number`);
      if (schema.minimum !== undefined && n < schema.minimum) fail(`"${name}" must be at least ${schema.minimum}`);
      if (schema.maximum !== undefined && n > schema.maximum) fail(`"${name}" must be at most ${schema.maximum}`);
      values.set(name, n);
    } else if (schema.type === "array") {
      if (!Array.isArray(value)) fail(`"${name}" must be a list`);
      const allowed = new Set(schema.items.anyOf.map((c) => c.const));
      const list = [...new Set(value.map((v) => String(v)))];
      for (const v of list) if (!allowed.has(v)) fail(`"${name}" has a value that is not a choice`);
      values.set(name, list);
    } else {
      values.set(name, checkString(name, value, schema, field));
    }
  }
  for (const name of required) {
    const v = values.get(name);
    if (v === undefined || v === "" || v === false || (Array.isArray(v) && v.length === 0)) fail(`"${name}" is required`);
  }
  return Object.fromEntries(values);
}

function fire(el, type) {
  const view = el.ownerDocument?.defaultView;
  const EventClass = view?.Event ?? globalThis.Event;
  el.dispatchEvent(new EventClass(type, { bubbles: true }));
}

/** Put values into the form fields and fire input and change events. Fields not in `values` are left as they are. */
function fillForm(plan, values) {
  for (const [name, value] of Object.entries(values)) {
    const field = plan.fields.get(name);
    if (!field) continue;
    if (field.type === "checkbox") {
      field.els[0].checked = value === true;
      fire(field.els[0], "change");
    } else if (field.type === "radio-group") {
      for (const r of field.els) r.checked = String(r.value) === value;
      fire(field.els.find((r) => r.checked) ?? field.els[0], "change");
    } else if (field.type === "checkbox-group") {
      for (const c of field.els) c.checked = value.includes(String(c.value));
      fire(field.els[0], "change");
    } else if (field.type === "select-multiple") {
      for (const o of Array.from(field.els[0].options ?? [])) o.selected = value.includes(String(o.value));
      fire(field.els[0], "change");
    } else {
      field.els[0].value = String(value);
      fire(field.els[0], "input");
      fire(field.els[0], "change");
    }
  }
}

/** The current value of every planned field, in the same shapes fillForm() takes. */
function readForm(plan) {
  const out = new Map();
  for (const [name, field] of plan.fields) {
    const el = field.els[0];
    if (field.type === "checkbox") out.set(name, Boolean(el.checked));
    else if (field.type === "radio-group") out.set(name, String(field.els.find((r) => r.checked)?.value ?? ""));
    else if (field.type === "checkbox-group") out.set(name, field.els.filter((c) => c.checked).map((c) => String(c.value)));
    else if (field.type === "select-multiple") out.set(name, Array.from(el.options ?? []).filter((o) => o.selected).map((o) => String(o.value)));
    else out.set(name, String(el.value ?? ""));
  }
  return Object.fromEntries(out);
}

function langOf(doc, lang) {
  return lower(lang || doc?.documentElement?.getAttribute?.("lang") || doc?.documentElement?.lang || "en");
}

function messagesFor(doc, lang) {
  return langOf(doc, lang).startsWith("ar") ? MESSAGES.ar : MESSAGES.en;
}

function titleFor(schema, value) {
  return schema?.anyOf?.find((c) => c.const === value)?.title || String(value);
}

/** One [label, value] row per planned field, from the values now in the form. */
function summaryRows(plan, msg) {
  const rows = [];
  const current = readForm(plan);
  for (const [name, field] of plan.fields) {
    const schema = plan.inputSchema.properties[name];
    const v = current[name];
    let shown;
    if (typeof v === "boolean") shown = v ? msg.yes : msg.no;
    else if (Array.isArray(v)) shown = v.map((x) => titleFor(schema.items, x)).join(", ");
    else if (schema.anyOf && v !== "") shown = titleFor(schema, v);
    else shown = String(v);
    rows.push([visibleLabel(field, schema.description), cleanInput(shown, { multiline: field.multiline }) || msg.empty]);
  }
  return rows;
}

/**
 * Ask the user, in the page, to confirm what an agent filled in. Resolves true only when the user presses Send.
 * Builds the dialog with textContent only, so page text and agent input are never parsed as HTML.
 * Clicks made by scripts (event.isTrusted false) are ignored.
 */
function confirmWithUser({ doc = globalThis.document, rows = [], lang, signal } = {}) {
  const msg = messagesFor(doc, lang);
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    const id = `webmcp-confirm-title-${++dialogCount}`;
    const dialog = doc.createElement("dialog");
    dialog.setAttribute("data-webmcp-confirm", "");
    dialog.setAttribute("aria-labelledby", id);
    if (RTL_LANG_RE.test(langOf(doc, lang))) dialog.setAttribute("dir", "rtl");
    const title = doc.createElement("p");
    title.setAttribute("id", id);
    title.textContent = msg.title;
    dialog.append(title);
    const list = doc.createElement("dl");
    for (const [label, value] of rows) {
      const dt = doc.createElement("dt");
      dt.setAttribute("dir", "auto");
      dt.textContent = label;
      const dd = doc.createElement("dd");
      dd.setAttribute("dir", "auto");
      dd.textContent = value;
      list.append(dt, dd);
    }
    dialog.append(list);
    const send = doc.createElement("button");
    send.setAttribute("type", "button");
    send.setAttribute("value", "send");
    send.textContent = msg.send;
    const cancel = doc.createElement("button");
    cancel.setAttribute("type", "button");
    cancel.setAttribute("value", "cancel");
    cancel.textContent = msg.cancel;
    dialog.append(cancel, send);

    let done = false;
    const finish = (answer) => {
      if (done) return;
      done = true;
      signal?.removeEventListener?.("abort", onAbort);
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(answer);
    };
    const onAbort = () => finish(false);
    send.addEventListener("click", (event) => {
      if (event?.isTrusted === false) return; // Only a real click by the user counts.
      finish(true);
    });
    cancel.addEventListener("click", () => finish(false));
    dialog.addEventListener("cancel", () => finish(false));
    dialog.addEventListener("close", () => finish(false));
    signal?.addEventListener?.("abort", onAbort);
    doc.body.append(dialog);
    dialog.showModal();
    cancel.focus?.();
  });
}

/** Submit the form and report what really happened. */
function submitAndReport(form, okResult, invalidResult = RESULTS.invalid) {
  if (typeof form.checkValidity === "function" && !form.checkValidity()) {
    form.reportValidity?.();
    return invalidResult;
  }
  if (typeof form.requestSubmit !== "function") {
    form.submit();
    return okResult;
  }
  let seen = null;
  const spy = (event) => {
    seen = event;
  };
  form.addEventListener("submit", spy);
  try {
    form.requestSubmit();
  } finally {
    form.removeEventListener("submit", spy);
  }
  if (!seen) return invalidResult;
  return seen.defaultPrevented ? RESULTS.handled : okResult;
}

function usedNames(doc) {
  if (!namesByDoc.has(doc)) namesByDoc.set(doc, new Set());
  return namesByDoc.get(doc);
}

function refuse(reason) {
  return { ok: false, reason };
}

function warn(message) {
  globalThis.console?.warn?.(`webmcp-kit: ${message}`);
}

/** Watch the form and call `onUnsafe(reason)` once if it stops passing checkFormSafety(). Returns a stop function. */
function watchForm(form, doc, safetyOptions, onUnsafe) {
  const Observer = doc?.defaultView?.MutationObserver ?? globalThis.MutationObserver;
  if (typeof Observer !== "function") return () => {};
  const observer = new Observer(() => {
    const reason = checkFormSafety(form, doc, safetyOptions);
    if (reason) {
      observer.disconnect();
      onUnsafe(reason);
    }
  });
  observer.observe(form, { attributes: true, childList: true, subtree: true });
  return () => observer.disconnect();
}

/**
 * Turn one form into a WebMCP tool.
 *
 * Options (each of the first four falls back to a data-webmcp-* attribute on the form):
 * - kind: "search" | "contact" | "booking" | "custom" (data-webmcp)
 * - name, description (data-webmcp-name, data-webmcp-description)
 * - mode: "declarative" (default) or "imperative" (data-webmcp-mode)
 * - lang: language of the confirmation dialog ("en" or "ar"; default: the page language)
 * - confirm: custom async (rows, { signal }) => boolean, replacing the built-in dialog
 * - allowCrossOrigin: allow a form that sends to another site (code only; there is no attribute for it)
 *
 * Resolves to { ok: true, name, mode, readOnly, remove() } or { ok: false, reason }.
 */
async function exposeForm(form, options = {}) {
  const doc = options.doc ?? form?.ownerDocument ?? globalThis.document;
  const safetyOptions = { allowCrossOrigin: options.allowCrossOrigin === true };
  const unsafe = checkFormSafety(form, doc, safetyOptions);
  if (unsafe) return refuse(unsafe);
  if (exposedForms.has(form)) return refuse("the form is already exposed");

  const kind = lower(options.kind ?? form.getAttribute("data-webmcp"));
  if (!Object.hasOwn(KINDS, kind)) return refuse(`unknown kind "${cleanText(kind, 30)}"; use search, contact, booking or custom`);
  const name = String(options.name ?? (form.getAttribute("data-webmcp-name") || KINDS[kind].name));
  if (!isValidToolName(name)) return refuse(`invalid tool name "${cleanText(name, 40)}"`);
  const description = cleanText(options.description ?? (form.getAttribute("data-webmcp-description") || KINDS[kind].description));
  if (!description) return refuse("a custom tool needs a description");
  const mode = lower(options.mode ?? (form.getAttribute("data-webmcp-mode") || "declarative"));
  if (mode !== "declarative" && mode !== "imperative") return refuse(`unknown mode "${cleanText(mode, 30)}"`);
  const names = usedNames(doc);
  if (names.has(name)) return refuse(`another form already uses the tool name "${name}"`);

  const method = lower(form.getAttribute("method") || "get").trim() || "get";
  const readOnly = kind === "search" && method === "get";
  const plan = planForm(form);
  if (Object.keys(plan.inputSchema.properties).length === 0) return refuse("the form has no fields an agent can fill in");

  if (mode === "declarative") {
    const explicit = plan.excluded.find((x) => x.explicit);
    if (explicit) return refuse(`field "${explicit.name}" is excluded; excluding fields needs mode "imperative"`);
    const written = [];
    const set = (el, key, value) => {
      written.push([el, key, el.getAttribute(key)]);
      el.setAttribute(key, value);
    };
    set(form, "toolname", name);
    set(form, "tooldescription", description);
    if (readOnly) set(form, "toolautosubmit", "");
    else if (form.hasAttribute("toolautosubmit")) {
      written.push([form, "toolautosubmit", form.getAttribute("toolautosubmit")]);
      form.removeAttribute("toolautosubmit");
    }
    for (const [prop, field] of plan.fields) {
      const d = plan.inputSchema.properties[prop].description;
      if (d) for (const el of field.els) set(el, "toolparamdescription", d);
    }
    for (const x of plan.excluded) if (x.auto) set(x.el, "toolparamdescription", DO_NOT_FILL);
    // Guard: an agent-started submit is stopped if the form became unsafe, or if something re-added toolautosubmit.
    const guard = (event) => {
      if (!event.agentInvoked) return;
      if (checkFormSafety(form, doc, safetyOptions) || (!readOnly && form.hasAttribute("toolautosubmit"))) {
        event.preventDefault();
        if (!readOnly) form.removeAttribute("toolautosubmit");
      }
    };
    form.addEventListener("submit", guard);
    exposedForms.add(form);
    names.add(name);
    let stopWatching = () => {};
    let removed = false;
    const remove = () => {
      if (removed) return;
      removed = true;
      stopWatching();
      form.removeEventListener("submit", guard);
      for (const [el, key, old] of written.reverse()) {
        if (old === null || old === undefined) el.removeAttribute(key);
        else el.setAttribute(key, old);
      }
      exposedForms.delete(form);
      names.delete(name);
    };
    stopWatching = watchForm(form, doc, safetyOptions, (reason) => {
      warn(`tool "${name}" removed: ${reason}`);
      remove();
    });
    return { ok: true, name, mode, readOnly, remove };
  }

  const modelContext = getModelContext(doc);
  if (!modelContext || typeof modelContext.registerTool !== "function") return refuse("WebMCP is not available in this browser");

  let pending = false;
  const confirm = options.confirm ?? ((rows, { signal }) => confirmWithUser({ doc, rows, lang: options.lang, signal }));
  const annotations = readOnly ? { readOnlyHint: true } : { consequentialHint: true };
  // Labels, options and descriptions are page text that the site may not fully control (for example user posts).
  annotations.untrustedContentHint = true;
  const tool = {
    name,
    description,
    inputSchema: plan.inputSchema,
    annotations,
    async execute(input, executeOptions = {}) {
      const signal = executeOptions?.signal;
      const unsafeNow = checkFormSafety(form, doc, safetyOptions);
      if (unsafeNow) throw new Error(`The form can no longer be used as a tool: ${unsafeNow}.`);
      const values = validateInput(plan, input);
      if (readOnly) {
        fillForm(plan, values);
        // Nobody was asked to confirm a search, so the result must not say that someone did.
        return submitAndReport(form, RESULTS.searched, RESULTS.rejected);
      }
      if (pending) throw new Error("A confirmation for this form is already open.");
      pending = true;
      const before = readForm(plan);
      let sent = false;
      try {
        fillForm(plan, values);
        const ok = await confirm(summaryRows(plan, messagesFor(doc, options.lang)), { signal });
        if (signal?.aborted) return RESULTS.aborted;
        if (ok !== true) return RESULTS.cancelled;
        const again = checkFormSafety(form, doc, safetyOptions);
        if (again) throw new Error(`The form can no longer be used as a tool: ${again}.`);
        sent = true;
        return submitAndReport(form, RESULTS.submitted);
      } finally {
        pending = false;
        if (!sent) fillForm(plan, before); // Cancelled or failed: put the form back as it was.
      }
    },
  };
  const controller = new AbortController();
  // Reserve the form and the name before waiting, so that an overlapping call sees them as taken.
  exposedForms.add(form);
  names.add(name);
  let handle;
  try {
    handle = await modelContext.registerTool(tool, { signal: controller.signal });
  } catch (error) {
    exposedForms.delete(form);
    names.delete(name);
    return refuse(`the browser refused the tool: ${cleanText(error?.message || error, 120)}`);
  }
  let stopWatching = () => {};
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    stopWatching();
    controller.abort();
    if (handle && typeof handle.unregister === "function") handle.unregister();
    exposedForms.delete(form);
    names.delete(name);
  };
  stopWatching = watchForm(form, doc, safetyOptions, (reason) => {
    warn(`tool "${name}" removed: ${reason}`);
    remove();
  });
  return { ok: true, name, mode, readOnly, tool, remove };
}

/**
 * Expose every form marked with data-webmcp under `root`, plus forms matched by `forms`
 * (a list of { selector, kind, name, description, mode } entries, for example from the WordPress plugin).
 * Set marked: false to skip the data-webmcp forms and use only `forms`.
 * Resolves to one result per form: { form, ok, name?, reason? }. It never rejects; refusals are logged with console.warn unless log is false.
 */
async function autoExpose(root = globalThis.document, { forms = [], mode, lang, log = true, marked = true } = {}) {
  const results = [];
  const seen = new Set();
  const handle = async (form, opts) => {
    if (seen.has(form)) return;
    seen.add(form);
    let r;
    try {
      r = await exposeForm(form, { ...opts, lang });
    } catch (error) {
      r = refuse(`unexpected error: ${cleanText(error?.message || error, 120)}`);
    }
    results.push({ form, ...r });
    if (!r.ok && log) warn(`form not exposed: ${r.reason}`);
  };
  for (const entry of Array.isArray(forms) ? forms : []) {
    let matched = [];
    try {
      matched = Array.from(root.querySelectorAll(String(entry?.selector ?? ""))).filter((el) => lower(el.tagName) === "form");
    } catch {
      results.push({ form: null, ok: false, reason: `invalid selector "${cleanText(entry?.selector, 80)}"` });
      if (log) warn(`invalid selector "${cleanText(entry?.selector, 80)}"`);
      continue;
    }
    for (const form of matched) {
      // Same order as marked forms: the entry, then the form's own data-webmcp-mode, then the global mode.
      const opts = { kind: entry.kind, mode: entry.mode ?? (form.getAttribute("data-webmcp-mode") || mode) };
      if (entry.name) opts.name = entry.name;
      if (entry.description) opts.description = entry.description;
      await handle(form, opts);
    }
  }
  if (marked === false) return results;
  let markedForms = [];
  try {
    markedForms = Array.from(root.querySelectorAll("form[data-webmcp]"));
  } catch {
    markedForms = [];
  }
  for (const form of markedForms) {
    await handle(form, mode ? { mode: form.getAttribute("data-webmcp-mode") || mode } : {});
  }
  return results;
}

const WebMCPKit = Object.freeze({ VERSION, LIMITS, KINDS, RESULTS, cleanText, cleanInput, isValidToolName, getModelContext, checkFormSafety, fieldDescription, planForm, validateInput, fillForm, readForm, confirmWithUser, exposeForm, autoExpose });
globalThis.WebMCPKit = WebMCPKit;
// Optional settings: set globalThis.WebMCPKitConfig before this script ({ forms, mode, lang, log, marked, auto }).
const config = globalThis.WebMCPKitConfig && typeof globalThis.WebMCPKitConfig === "object" ? globalThis.WebMCPKitConfig : {};
const doc = globalThis.document;
if (doc && config.auto !== false) {
  const run = () => { autoExpose(doc, config); };
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", run, { once: true });
  else run();
}
})();
