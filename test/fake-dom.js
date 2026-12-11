// A small stand-in for the browser DOM, enough for webmcp-kit's tests. Not a real browser.
// Build trees with h(tag, attributes, ...children); children are elements or strings.

const FORM_FIELDS = new Set(["input", "select", "textarea", "button", "fieldset", "output", "object"]);

/**
 * Minimal event target. Unlike Node's EventTarget it accepts plain objects, so tests can send
 * a click with isTrusted: true (a real user click), which scripts cannot do in a browser.
 */
export class FakeTarget {
  constructor() {
    this._listeners = new Map();
  }
  addEventListener(type, fn, options) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push({ fn, once: Boolean(options && options.once) });
  }
  removeEventListener(type, fn) {
    const list = this._listeners.get(type);
    if (list) this._listeners.set(type, list.filter((l) => l.fn !== fn));
  }
  dispatchEvent(event) {
    for (const l of [...(this._listeners.get(event.type) ?? [])]) {
      if (l.once) this.removeEventListener(event.type, l.fn);
      l.fn.call(this, event);
    }
    const up = this.parent ?? (this.ownerDocument && this.ownerDocument !== this && this.ownerDocument.documentElement === this ? this.ownerDocument : null);
    if (event.bubbles && up) up.dispatchEvent(event);
    return !event.defaultPrevented;
  }
}

export class FakeElement extends FakeTarget {
  constructor(tag, doc) {
    super();
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
    this.attributes = new Map();
    this.children = [];
    this.parent = null;
    this._value = undefined;
    this._checked = undefined;
    this._selected = undefined;
    this.open = false;
    this.submitted = 0;
    this.focused = false;
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    this.ownerDocument?._mutated(this);
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
    this.ownerDocument?._mutated(this);
  }
  get id() {
    return this.getAttribute("id") ?? "";
  }
  get name() {
    return this.getAttribute("name") ?? "";
  }
  get type() {
    if (this.tagName === "SELECT") return this.multiple ? "select-multiple" : "select-one";
    if (this.tagName === "TEXTAREA") return "textarea";
    return (this.getAttribute("type") ?? "text").toLowerCase();
  }
  get required() {
    return this.hasAttribute("required");
  }
  get disabled() {
    return this.hasAttribute("disabled");
  }
  get readOnly() {
    return this.hasAttribute("readonly");
  }
  get multiple() {
    return this.hasAttribute("multiple");
  }
  get value() {
    if (this._value !== undefined) return this._value;
    if (this.tagName === "TEXTAREA" || (this.tagName === "OPTION" && !this.hasAttribute("value"))) return this.textContent;
    if (this.tagName === "SELECT") return this.options.find((o) => o.selected)?.value ?? "";
    if (this.tagName === "INPUT" && (this.type === "checkbox" || this.type === "radio")) return this.getAttribute("value") ?? "on";
    return this.getAttribute("value") ?? "";
  }
  set value(v) {
    this._value = String(v);
  }
  get checked() {
    return this._checked ?? this.hasAttribute("checked");
  }
  set checked(v) {
    this._checked = Boolean(v);
  }
  get selected() {
    return this._selected ?? this.hasAttribute("selected");
  }
  set selected(v) {
    this._selected = Boolean(v);
  }
  get textContent() {
    return this.children.map((c) => (typeof c === "string" ? c : c.textContent)).join("");
  }
  set textContent(v) {
    for (const c of this.children) if (typeof c !== "string") c.parent = null;
    this.children = [String(v)];
  }
  get innerHTML() {
    throw new Error("innerHTML is not supported by the fake DOM");
  }
  set innerHTML(_) {
    throw new Error("innerHTML must not be used");
  }
  get options() {
    return this.descendants().filter((e) => e.tagName === "OPTION");
  }
  // As in the HTML standard: <input type="image"> is left out, and fields elsewhere in the
  // document that name this form with form="id" are included.
  get elements() {
    const listed = (e) => FORM_FIELDS.has(e.tagName.toLowerCase()) && !(e.tagName === "INPUT" && (e.getAttribute("type") ?? "").toLowerCase() === "image");
    const own = this.descendants().filter((e) => listed(e) && !e.hasAttribute("form"));
    const id = this.id;
    const linked = id && this.ownerDocument ? this.ownerDocument.querySelectorAll("[form]").filter((e) => listed(e) && e.getAttribute("form") === id) : [];
    return [...own, ...linked];
  }
  get labels() {
    const out = [];
    const id = this.id;
    if (id) for (const l of this.ownerDocument.querySelectorAll("label")) if (l.getAttribute("for") === id) out.push(l);
    for (let p = this.parent; p; p = p.parent) if (p.tagName === "LABEL" && !out.includes(p)) out.push(p);
    return out;
  }
  get form() {
    const owner = this.getAttribute("form");
    if (owner !== null && owner !== undefined) return this.ownerDocument?.querySelectorAll("form").find((f) => f.id === owner) ?? null;
    for (let p = this.parent; p; p = p.parent) if (p.tagName === "FORM") return p;
    return null;
  }
  descendants() {
    const out = [];
    const walk = (el) => {
      for (const c of el.children) {
        if (typeof c === "string") continue;
        out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  append(...nodes) {
    for (const n of nodes) {
      if (typeof n !== "string") {
        n.remove();
        n.parent = this;
      }
      this.children.push(n);
    }
    this.ownerDocument?._mutated(this);
  }
  remove() {
    if (!this.parent) return;
    const parent = this.parent;
    parent.children = parent.children.filter((c) => c !== this);
    this.parent = null;
    this.ownerDocument?._mutated(parent);
  }
  matches(selector) {
    return selector.split(",").some((s) => matchComplex(this, s.trim()));
  }
  closest(selector) {
    for (let e = this; e; e = e.parent) if (e.matches(selector)) return e;
    return null;
  }
  querySelectorAll(selector) {
    const parts = selector.split(",").map((s) => s.trim());
    for (const p of parts) parseCompound(p.split(/\s+/).pop()); // throws on unsupported syntax
    return this.descendants().filter((e) => parts.some((p) => matchComplex(e, p)));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  focus() {
    this.focused = true;
  }
  /** A click made by a script: isTrusted is false, as in a browser. */
  click() {
    this.dispatchEvent(new Event("click", { bubbles: true }));
  }
  /** A click made by the user (isTrusted: true). Only tests can do this. */
  userClick() {
    this.dispatchEvent({ type: "click", bubbles: true, isTrusted: true, defaultPrevented: false, preventDefault() {} });
  }
  /** Simple constraint check: required fields must not be empty. */
  checkValidity() {
    for (const el of this.tagName === "FORM" ? this.elements : [this]) {
      if (!el.required || el.disabled) continue;
      if (el.type === "checkbox" && !el.checked) return false;
      if (el.type === "radio") {
        const form = el.form;
        const group = (form ? form.elements : [el]).filter((r) => r.type === "radio" && r.name === el.name);
        if (!group.some((r) => r.checked)) return false;
      } else if (el.type !== "checkbox" && String(el.value) === "") return false;
    }
    return true;
  }
  reportValidity() {
    this.reported = (this.reported ?? 0) + 1;
    return this.checkValidity();
  }
  showModal() {
    this.open = true;
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  }
  /** Simulates the browser: fires a cancelable submit event; counts a submission unless prevented. */
  requestSubmit({ agentInvoked = false } = {}) {
    if (!this.checkValidity()) return; // Browsers show the problem and fire no submit event.
    const event = new Event("submit", { cancelable: true, bubbles: true });
    event.agentInvoked = agentInvoked;
    this.dispatchEvent(event);
    if (!event.defaultPrevented) this.submitted++;
  }
  submit() {
    this.submitted++;
  }
}

function parseCompound(text) {
  const re = /^([a-zA-Z][a-zA-Z0-9-]*|\*)?((?:#[\w-]+|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\])*)$/;
  const m = re.exec(text);
  if (!m) throw new SyntaxError(`Unsupported selector: ${text}`);
  const parts = [];
  const partRe = /#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g;
  let p;
  while ((p = partRe.exec(m[2] ?? ""))) parts.push(p);
  return { tag: m[1] && m[1] !== "*" ? m[1].toUpperCase() : null, parts };
}

function matchCompound(el, text) {
  const { tag, parts } = parseCompound(text);
  if (tag && el.tagName !== tag) return false;
  for (const [, id, cls, attrName, attrValue] of parts) {
    if (id && el.id !== id) return false;
    if (cls && !(el.getAttribute("class") ?? "").split(/\s+/).includes(cls)) return false;
    if (attrName && !el.hasAttribute(attrName)) return false;
    if (attrName && attrValue !== undefined && el.getAttribute(attrName) !== attrValue) return false;
  }
  return true;
}

function matchComplex(el, selector) {
  const steps = selector.split(/\s+/).filter(Boolean);
  if (!matchCompound(el, steps.pop())) return false;
  let cur = el.parent;
  for (let i = steps.length - 1; i >= 0; i--) {
    while (cur && !matchCompound(cur, steps[i])) cur = cur.parent;
    if (!cur) return false;
    cur = cur.parent;
  }
  return true;
}

/** Calls back (in a microtask) when something inside the observed element changes. */
export class FakeMutationObserver {
  constructor(callback) {
    this.callback = callback;
    this.targets = [];
    this.queued = false;
  }
  observe(target) {
    this.targets.push(target);
    target.ownerDocument._observers.add(this);
  }
  disconnect() {
    for (const t of this.targets) t.ownerDocument._observers.delete(this);
    this.targets = [];
  }
  _notify(el) {
    const inside = this.targets.some((t) => {
      for (let e = el; e; e = e.parent) if (e === t) return true;
      return false;
    });
    if (!inside || this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if (this.targets.length) this.callback([], this);
    });
  }
}

export class FakeDocument extends FakeTarget {
  constructor({ lang = "en", url = "https://example.com/" } = {}) {
    super();
    this.documentElement = new FakeElement("html", this);
    this.documentElement.setAttribute("lang", lang);
    this.body = new FakeElement("body", this);
    this.documentElement.append(this.body);
    this.baseURI = url;
    this.location = new URL(url);
    this.readyState = "complete";
    this.defaultView = { Event, navigator: {}, MutationObserver: FakeMutationObserver };
    this._observers = new Set();
  }
  _mutated(el) {
    for (const o of [...(this._observers ?? [])]) o._notify(el);
  }
  createElement(tag) {
    return new FakeElement(tag, this);
  }
  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }
  querySelector(selector) {
    return this.documentElement.querySelector(selector);
  }
}

/** Build an element tree. */
export function makeH(doc) {
  return function h(tag, attrs = {}, ...children) {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs ?? {})) if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? "" : v);
    for (const c of children.flat()) el.append(c);
    return el;
  };
}

/** A stand-in for document.modelContext that records registered tools. */
export class FakeModelContext {
  constructor() {
    this.tools = new Map();
  }
  async registerTool(tool, options = {}) {
    if (this.tools.has(tool.name)) throw new Error(`duplicate tool ${tool.name}`);
    this.tools.set(tool.name, tool);
    options.signal?.addEventListener("abort", () => this.tools.delete(tool.name));
  }
}

/** A document with a fresh fake modelContext. */
export function setup(opts = {}) {
  const doc = new FakeDocument(opts);
  if (opts.webmcp !== false) doc.modelContext = new FakeModelContext();
  return { doc, h: makeH(doc) };
}
