// Example forms built with the fake DOM.

export function searchForm(h, attrs = {}) {
  return h(
    "form",
    { action: "/search", method: "get", role: "search", "data-webmcp": "search", ...attrs },
    h("label", { for: "q" }, "Search the site"),
    h("input", { id: "q", name: "q", type: "search", required: true, maxlength: "120" }),
    h("button", { type: "submit" }, "Search"),
  );
}

export function contactForm(h, attrs = {}) {
  return h(
    "form",
    { action: "/contact", method: "post", "data-webmcp": "contact", ...attrs },
    h("input", { type: "hidden", name: "_wpnonce", value: "abc123" }),
    h("label", { for: "name" }, "Your name"),
    h("input", { id: "name", name: "name", type: "text", required: true, autocomplete: "name", value: "prefilled secret" }),
    h("label", { for: "email" }, "Email"),
    h("input", { id: "email", name: "email", type: "email", required: true }),
    h("label", { for: "topic" }, "Topic"),
    h(
      "select",
      { id: "topic", name: "topic" },
      h("option", { value: "" }, "Choose"),
      h("option", { value: "sales" }, "Sales"),
      h("option", { value: "support" }, "Support"),
      h("option", { value: "old", disabled: true }, "Old"),
    ),
    h("label", { for: "message" }, "Message"),
    h("textarea", { id: "message", name: "message", required: true, maxlength: "1000" }),
    h("label", {}, h("input", { type: "checkbox", name: "copy", value: "yes" }), "Send me a copy"),
    h("button", { type: "submit" }, "Send"),
  );
}

export function bookingForm(h, attrs = {}) {
  return h(
    "form",
    { action: "/book", method: "post", "data-webmcp": "booking", ...attrs },
    h("label", { for: "b-name" }, "Name"),
    h("input", { id: "b-name", name: "name", required: true }),
    h("label", { for: "b-phone" }, "Phone"),
    h("input", { id: "b-phone", name: "phone", type: "tel", required: true, pattern: "\\+?[0-9 ]{7,15}" }),
    h("label", { for: "b-date" }, "Date"),
    h("input", { id: "b-date", name: "date", type: "date", required: true }),
    h("label", { for: "b-time" }, "Time"),
    h("input", { id: "b-time", name: "time", type: "time", required: true }),
    h("label", { for: "b-people" }, "People"),
    h("input", { id: "b-people", name: "people", type: "number", min: "1", max: "8" }),
    h(
      "fieldset",
      {},
      h("legend", {}, "Service"),
      h("label", {}, h("input", { type: "radio", name: "service", value: "cut", required: true }), "Haircut"),
      h("label", {}, h("input", { type: "radio", name: "service", value: "color" }), "Colour"),
    ),
    h("button", { type: "submit" }, "Request booking"),
  );
}
