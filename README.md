# webmcp-kit

Expose a website's search, contact and booking forms as WebMCP tools for browser AI agents, with user confirmation and safe defaults. Library, WordPress plugin and site template.

WebMCP is a proposed browser API. It lets a web page describe its own actions as tools, so an AI agent in the browser can call a tool instead of guessing which buttons to press. webmcp-kit turns forms you already have into such tools. You choose the forms. Nothing is exposed by default.

The project has three parts:

- **A JavaScript library** ([src/webmcp-kit.js](src/webmcp-kit.js)). One ES module with no dependencies. A classic-script copy, [dist/webmcp-kit.js](dist/webmcp-kit.js), sets `window.WebMCPKit` for pages without modules.
- **A WordPress plugin** ([wordpress/webmcp-kit/](wordpress/webmcp-kit/)). Settings page for administrators, a read-only site search tool, and up to 10 forms by CSS selector.
- **A static site template** in English and Arabic ([template/index.html](template/index.html), [template/ar/index.html](template/ar/index.html)), with search, contact and booking forms already marked.

> **Status:** version 0.1.0. WebMCP is an experiment, and it may change. The kit is tested in Node.js with a small fake DOM and in PHP with WordPress stand-ins. It has **not** been tested in a real browser or on a real WordPress site. The package is not published to npm. The JavaScript tests pass in CI on Ubuntu, Windows and macOS with Node.js 22 and 24, and the PHP tests on Ubuntu and Windows with PHP 8.1 to 8.4.

## Features

- **Opt-in only.** A form becomes a tool only when you mark it with `data-webmcp` or list it by CSS selector.
- **The user sends, not the agent.** Only GET search forms may submit on their own. Contact, booking and custom forms wait for the visitor to press the form's button, or to confirm in a dialog on the page.
- **Sensitive forms are refused.** The kit looks for login, admin, account, checkout, cart, payment, password, one-time-code and file-upload forms, and for forms that send to another site, and refuses them. These checks are patterns, not a guarantee: test your own forms.
- **Both WebMCP APIs.** Declarative mode writes form attributes. Imperative mode registers a tool with `document.modelContext.registerTool()`.
- **No harm where WebMCP is missing.** Browsers without WebMCP ignore the attributes, and your forms work as before.
- **English and Arabic.** The confirmation dialog has English and Arabic (right-to-left) text.

## WebMCP status

WebMCP is early and still changing. The facts below were checked on 11 December 2026.

| Item | Status | Source |
|---|---|---|
| Specification | A **Draft Community Group Report** of the W3C Web Machine Learning Community Group, dated 10 December 2026. It is **not** a W3C Standard and not on the Standards Track. | [WebMCP draft](https://webmachinelearning.github.io/webmcp/) |
| Chrome | Origin trial from **Chrome 149**. An extension of the trial to **Chrome 162** was requested on 29 September 2026. For local testing, turn on `chrome://flags/#enable-webmcp-testing`. | [Chrome docs](https://developer.chrome.com/docs/ai/webmcp), [Intent to Extend](https://groups.google.com/a/chromium.org/g/blink-dev/c/lkdLdy5VPoA/m/i7z0TIoUCQAJ), [Chrome Status](https://chromestatus.com/feature/5117755740913664) |
| Edge | An origin trial registration page exists. Its current state is **not verified**. | [Edge origin trial](https://developer.microsoft.com/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a) |
| Firefox | Mozilla standards position: **neutral**. A move to positive was proposed on 4 December 2026. It is not decided. Not shipped. | [mozilla/standards-positions#1412](https://github.com/mozilla/standards-positions/issues/1412) |
| Safari | WebKit standards position: **oppose** (11 June 2026). Not shipped. | [WebKit/standards-positions#670](https://github.com/WebKit/standards-positions/issues/670) |

The API has already moved once. Older guides use `navigator.modelContext`. The current spec and Chrome documentation use `document.modelContext`. webmcp-kit uses `document.modelContext` and falls back to `navigator.modelContext` only when the first is missing. Every call into the browser API is in one file, so the kit can follow future changes in one place.

Official guides: [declarative API](https://developer.chrome.com/docs/ai/webmcp/declarative-api), [imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api), [secure tools](https://developer.chrome.com/docs/ai/webmcp/secure-tools).

## Quick start

Try the template page. It has a search, a contact and a booking form, all marked.

```bash
git clone https://github.com/malik7mb7/webmcp-kit.git
cd webmcp-kit
```

1. In a Chrome version with WebMCP (the origin trial started in Chrome 149), open `chrome://flags/#enable-webmcp-testing`, set it to **Enabled**, and restart Chrome.
2. Open `template/index.html` (English) or `template/ar/index.html` (Arabic). You can open the file directly or serve the `template` folder with any static web server.
3. To see the tools the page registers, you can use Chrome's **Model Context Tool Inspector** extension. This is one way to check. It is not part of this project, and we have not tested it.

In our Node.js tests, each template page exposes three tools: `searchSite`, `sendContactMessage` and `requestBooking`. Only `searchSite` may submit on its own. We have not checked this in Chrome itself.

To use the template on a public site, register your origin for the Chrome origin trial and paste the token into the `<meta http-equiv="origin-trial">` tag at the top of each page. Replace each form's `action` with your own handler.

## Installation

The library has no dependencies and no build step for users. Copy one file into your site.

| File | Use it when |
|---|---|
| [src/webmcp-kit.js](src/webmcp-kit.js) | Your page uses ES modules (`<script type="module">`). Types are in [src/webmcp-kit.d.ts](src/webmcp-kit.d.ts). |
| [dist/webmcp-kit.js](dist/webmcp-kit.js) | You want a plain `<script>` tag. It sets `window.WebMCPKit` and runs `autoExpose()` when the page is ready. |

The development tools need Node.js 22 or newer. The WordPress plugin needs PHP 8.1 or newer and WordPress 6.5 or newer.

## Usage

### Mark a form

Add `data-webmcp` with the kind of form, and load the script.

```html
<form action="/search" method="get" role="search" data-webmcp="search">
  <label for="search-q">Search the site</label>
  <input id="search-q" name="q" type="search" required maxlength="120">
  <button type="submit">Search</button>
</form>

<script src="webmcp-kit.js" defer></script>
```

This is what the library writes on that form in declarative mode (the default). We produced it by calling `exposeForm()` on the template's search form in Node.js with the test helpers (see [Try it in Node.js](#try-it-in-nodejs)), and printing the attributes.

```html
<form action="/search" method="get" role="search" data-webmcp="search" toolname="searchSite" tooldescription="Search this website. Fills in the site search form and opens the results page." toolautosubmit>
<input id="search-q" name="q" type="search" required maxlength="120" toolparamdescription="Search the site">
```

A contact form gets `toolname` and `tooldescription` too, but never `toolautosubmit`. If `toolautosubmit` is already there, the library removes it.

### Data attributes

| Attribute | Where | Values | What it does |
|---|---|---|---|
| `data-webmcp` | `<form>` | `search`, `contact`, `booking`, `custom` | Marks the form as a tool and sets its kind. Required for `autoExpose()` to find the form. |
| `data-webmcp-name` | `<form>` | Letter first, then letters, digits, `_` or `-`, at most 30 characters | Tool name. Defaults: `searchSite`, `sendContactMessage`, `requestBooking`. Required for `custom`. Must be unique on the page. |
| `data-webmcp-description` | `<form>` | Text, cut to 500 characters | Tool description. Required for `custom`. |
| `data-webmcp-mode` | `<form>` | `declarative`, `imperative` | Which WebMCP API to use. Default: `declarative`. |
| `data-webmcp-description` | field | Text, cut to 150 characters | Description of one field. On a radio group, put it on the first radio button. |
| `data-webmcp-exclude` | field | (no value) | Leaves the field out of the tool. **Needs imperative mode.** In declarative mode the form is refused, because the browser builds the schema itself and the kit cannot remove a field from it. |

When a field has no `data-webmcp-description`, the library uses, in order: `toolparamdescription`, the `<label>` text, `aria-description`, `aria-label`, `placeholder`, then `title`. For a radio or checkbox group, it uses the `<legend>` of the `<fieldset>`.

Write tool and field descriptions in English, even on an Arabic page. Agents read the descriptions; visitors read the labels. The Arabic template does this.

### Declarative and imperative modes

| | Declarative (default) | Imperative |
|---|---|---|
| How | Writes `toolname`, `tooldescription` and `toolparamdescription` on the form. The browser builds the tool. | Calls `document.modelContext.registerTool()` with a JSON Schema built from the form. |
| Search form (GET) | Adds `toolautosubmit`. The agent can open the results page. | `readOnlyHint: true`. The tool fills in the form and submits it. |
| Contact, booking, custom | No `toolautosubmit`. The agent fills in the form, and the visitor presses the button. | `consequentialHint: true`. The tool fills in the form and shows a confirmation dialog on the page. The form is submitted only when the visitor presses **Send**. |
| Input checks | Done by the browser. | Done by the library: unknown fields, wrong types, missing required fields, bad emails, dates and patterns, and values outside the choices are refused. |
| Without WebMCP | The attributes are ignored. | The form is refused with the reason "WebMCP is not available in this browser". |

In declarative mode, the library also listens for the form's `submit` event. If something adds `toolautosubmit` back to a contact, booking or custom form and an agent submits it, the library cancels that submit.

In imperative mode, only one confirmation dialog per form can be open at a time. If the agent's request is cancelled (its `AbortSignal` fires), the dialog closes and nothing is sent.

### JavaScript API

```js
import { exposeForm, autoExpose } from "./webmcp-kit.js";

// Every form marked with data-webmcp on the page.
const results = await autoExpose(document);

// One form, with options in code instead of attributes.
const result = await exposeForm(document.querySelector("#booking"), {
  kind: "booking",
  mode: "imperative",
  lang: "ar",
});
if (!result.ok) console.warn(result.reason);
```

`exposeForm(form, options)` turns one form into a tool. Each option falls back to the matching `data-webmcp-*` attribute.

| Option | Values | Default | What it does |
|---|---|---|---|
| `kind` | `"search"`, `"contact"`, `"booking"`, `"custom"` | `data-webmcp` | Kind of form. |
| `name` | Tool name | Default for the kind | Tool name. |
| `description` | Text | Default for the kind | Tool description. |
| `mode` | `"declarative"`, `"imperative"` | `"declarative"` | Which API to use. |
| `lang` | `"en"`, `"ar"` | The page's `lang` | Language of the confirmation dialog. |
| `confirm` | `async (rows, { signal }) => boolean` | Built-in dialog | Your own confirmation step. It must resolve to `true` only when the user agreed. |
| `allowCrossOrigin` | `true`, `false` | `false` | Allow a form that sends to another site. Only for forms you control end to end. |

It resolves to `{ ok: true, name, mode, readOnly, remove() }`, or to `{ ok: false, reason }` when the form is refused. In imperative mode the result also has `tool`. `remove()` takes the tool away: in declarative mode it restores the attributes the form had before.

`autoExpose(root, options)` exposes every form marked with `data-webmcp` under `root`, plus the forms listed in `forms`. It resolves to one result per form, each with a `form` property.

| Option | Values | Default | What it does |
|---|---|---|---|
| `forms` | List of `{ selector, kind, name?, description?, mode? }` | `[]` | Forms chosen by CSS selector, for pages where you cannot add attributes. |
| `mode` | `"declarative"`, `"imperative"` | (none) | Mode for forms that do not set their own. Order: a `forms` entry's `mode`, then the form's own `data-webmcp-mode`, then this option. |
| `lang` | `"en"`, `"ar"` | The page's `lang` | Language of the confirmation dialog. |
| `log` | `true`, `false` | `true` | Log refused forms with `console.warn`. |
| `marked` | `true`, `false` | `true` | Set to `false` to skip `data-webmcp` forms and use only `forms`. |

The module also exports the helpers it uses: `planForm`, `validateInput`, `fillForm`, `readForm`, `checkFormSafety`, `fieldDescription`, `confirmWithUser`, `cleanText`, `cleanInput`, `isValidToolName`, `getModelContext`, and the constants `VERSION`, `LIMITS`, `KINDS` and `RESULTS`. See [src/webmcp-kit.d.ts](src/webmcp-kit.d.ts) for their types.

### Classic script and `window.WebMCPKitConfig`

[dist/webmcp-kit.js](dist/webmcp-kit.js) runs `autoExpose(document, config)` once the page is ready. To pass options, set `window.WebMCPKitConfig` before the script loads. It takes the `autoExpose()` options, plus `auto: false` to stop the automatic run.

```html
<script>
  window.WebMCPKitConfig = {
    mode: "imperative",
    forms: [{ selector: "#contact-form", kind: "contact" }],
  };
</script>
<script src="webmcp-kit.js" defer></script>
```

With `auto: false`, call `window.WebMCPKit.autoExpose()` or `window.WebMCPKit.exposeForm()` yourself.

### Try it in Node.js

The library runs in the browser, but you can see what it builds by running it against the template page with the test helpers. Save this as `example.mjs` in the repository folder and run `node example.mjs`.

```js
import { readFileSync } from "node:fs";
import { planForm, exposeForm } from "./src/webmcp-kit.js";
import { parseHtml } from "./test/html-parse.js";

const { doc } = parseHtml(readFileSync("template/index.html", "utf8"));
const contact = doc.querySelectorAll("form")[1];

console.log(JSON.stringify(planForm(contact).inputSchema, null, 2));

const result = await exposeForm(contact, {
  mode: "imperative",
  confirm: async (rows) => {
    console.log(rows);
    return false; // the user pressed Cancel
  },
});
console.log(result.tool.annotations);
console.log(await result.tool.execute({ name: "Lina", email: "lina@example.com", topic: "quote", message: "Do you work on weekends?" }));
await result.tool.execute({ name: "Lina", email: "not-an-email", message: "Hello" }).catch((e) => console.log(e.message));

const login = parseHtml('<html><body><form action="/wp-login.php" method="post" data-webmcp="contact"><input name="log"></form></body></html>');
console.log(await exposeForm(login.doc.querySelector("form")));
```

Output:

```text
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "maxLength": 100,
      "description": "Your name"
    },
    "email": {
      "type": "string",
      "maxLength": 200,
      "format": "email",
      "description": "Email"
    },
    "topic": {
      "type": "string",
      "anyOf": [
        {
          "const": "question",
          "title": "General question"
        },
        {
          "const": "quote",
          "title": "Price quote"
        },
        {
          "const": "support",
          "title": "Support"
        }
      ],
      "description": "Topic"
    },
    "message": {
      "type": "string",
      "maxLength": 2000,
      "description": "Message"
    }
  },
  "additionalProperties": false,
  "required": [
    "name",
    "email",
    "message"
  ]
}
{ consequentialHint: true, untrustedContentHint: true }
[
  [ 'Your name', 'Lina' ],
  [ 'Email', 'lina@example.com' ],
  [ 'Topic', 'Price quote' ],
  [ 'Message', 'Do you work on weekends?' ]
]
The user cancelled. Nothing was sent, and the form was put back as it was.
Invalid input: "email" is not an email address
{
  ok: false,
  reason: 'the form sends to an admin, login, account or payment address'
}
```

Notes on this output:

- The empty "Choose a topic" option is not a choice. Field values and defaults are never read into the schema.
- The `rows` are what the built-in dialog shows the visitor before anything is sent: every field of the tool, with its visible label and the value now in the form.
- The tool returns a fixed sentence. It never repeats the values the agent sent.

## Safety rules

These rules are built in. Two options change them, and only from code: `confirm` replaces the built-in dialog (your function then decides when the user has agreed), and `allowCrossOrigin: true` allows a form that sends to another site. Neither has an attribute or a WordPress setting.

The checks below look for known patterns. They reduce risk; they cannot recognize every login or payment form. Check each form you expose.

1. **Opt-in only.** The library touches a form only when it has `data-webmcp` or matches a selector you gave. The WordPress plugin does nothing until an administrator turns something on.
2. **Only GET search forms submit on their own.** A form gets `toolautosubmit` (declarative) or `readOnlyHint` (imperative) only when its kind is `search`, its method is GET and it sends to the same site (or to another site when you set `allowCrossOrigin`).
3. **Contact, booking and custom forms wait for the user.** In declarative mode the agent fills them in and the visitor presses the form's button. In imperative mode the tool has `consequentialHint`, and the visitor must press **Send** in a dialog on the page. Clicks made by scripts (`event.isTrusted` false) do not count.
4. **Sensitive forms are refused.** A form is refused when:
   - it sends to, or sits on, an address whose path or query has a part such as `wp-admin`, `wp-login.php`, `admin`, `login`, `sign_in`, `session`, `oauth`, `register`, `account`, `account-settings`, `my-account`, `checkout`, `cart`, `payment`, `pay` or `password`, also when it is percent-encoded, and the Arabic WooCommerce slugs such as `حسابي`, `الدفع` and `السلة`. A part is also read without its file extension and word by word at `.`, `_` and `-`, so `/admin.php`, `/admin_login` and `/cart.php` count. A form address is refused even when a part only starts with such a word (`/accounts`); a page address must contain the whole word (`/accounting-services/` is fine). A page opened from disk (`file:`) is not checked, because its path is a folder on your computer;
   - it sends to another site (its `action`, or the `formaction` of any submit button, including image buttons and buttons outside the form that name it with `form="..."`) unless you set `allowCrossOrigin`, or to an address that is not http or https, except `file:` pages opened locally;
   - a submit button changes the method with `formmethod`;
   - its class is a WordPress or WooCommerce login, account, cart or checkout form class, such as `woocommerce-checkout` or `woocommerce-cart-form`;
   - it has a password field (by type, autocomplete or a name such as `pwd`, `pass` or `otp_code`), a file upload, a payment field (`cc-*` autocomplete, or names such as `card-number`, `cvv` or `iban`), or a one-time code;
   - its method is not GET or POST.
5. **The check runs again.** Before an imperative tool fills the form, and again before it submits, the form is checked again. The kit also watches the form: when it stops passing the check (a password field appears, the action changes), the tool is removed, in both modes.
6. **Some fields are never filled.** Hidden, password, file, disabled and read-only fields (also fields in a disabled `fieldset`) never enter a schema. Fields named like `captcha`, `nonce`, `token` or `honeypot` are left out in imperative mode. In declarative mode, read-only and such fields are marked "Do not fill in. The user completes this field."
7. **Cancel puts the form back.** When the visitor cancels, or the tool fails, every field the tool can fill gets its earlier value back. The dialog lists every such field with its visible label (in the page's language) and its current value, so the visitor sees what will be sent.
8. **Tool output never echoes field values.** Imperative tools return one of seven fixed sentences: the search was submitted, the form was submitted, the page handled the form itself, the browser found values it does not accept (one sentence after the user confirmed, another for a search that needed no confirmation), the user cancelled, or the call was cancelled by the agent's `AbortSignal`.
9. **Page text is marked as untrusted.** Imperative tools carry `untrustedContentHint`, because labels and options are page text that the site may not fully control.
10. **No `innerHTML`.** The confirmation dialog is built with `textContent` only. Page text and agent input are never parsed as HTML.
11. **Text is cleaned and limited.** Control characters and bidi override characters are removed. The sizes follow Chrome's security guide: tool names have at most 30 characters, tool descriptions are cut to 500 characters and field descriptions to 150. In imperative mode, a value longer than the field's `maxlength`, or than 2,000 characters when there is none, is refused. Date and time fields keep their `min` and `max`: the range is added to the field description (for example "Allowed: 09:00 to 17:00.") and enforced in imperative mode.

## WordPress plugin

The plugin is in [wordpress/webmcp-kit/](wordpress/webmcp-kit/). It needs WordPress 6.5 or newer and PHP 8.1 or newer. It makes no remote requests.

### Install

1. Copy the `wordpress/webmcp-kit` folder to `wp-content/plugins/` on your site.
2. Activate **WebMCP Kit** on the Plugins screen.
3. Open **Settings → WebMCP Kit**. Only users with the `manage_options` capability can see it.

### Settings

All settings are off after installation.

- **Site search.** Marks the core search form as a read-only `searchSite` tool. It works for classic themes (`get_search_form`) and block themes (the Search block). The attributes are added on the server, so this works without JavaScript. Only GET forms that send to your own site are marked; forms that already have a `toolname` are left alone. You can write your own tool description.
- **Marked forms.** Also exposes forms that your theme marks with `data-webmcp`. Anyone who can put that attribute on a page can turn a form into a tool, so the plugin removes `data-webmcp*` and the WebMCP form attributes from posts by users without the `unfiltered_html` capability (on save and on output) and from comments. Turn this on only if everyone who can publish HTML on the site is trusted.
- **Forms by CSS selector.** Up to 10 rows. Each row has a CSS selector, a kind, an optional tool name, an optional description and a mode. A custom row needs a name and a description. Rows with characters that are not allowed in a selector, unknown kinds, invalid names or duplicate tool names are dropped, and the settings screen says why.

The library is loaded only on the front end, and only when a selector row or **Marked forms** is turned on. It is never loaded in wp-admin, on the login page, or on WooCommerce cart, checkout and account pages. The same safety rules apply as in the library.

Deleting the plugin removes its single option, `webmcp_kit_settings`, on every site of a multisite network. See [wordpress/webmcp-kit/readme.txt](wordpress/webmcp-kit/readme.txt) for the WordPress.org readme.

## Site template

The [template/](template/) folder is a static site you can copy:

- [template/index.html](template/index.html): English, left to right.
- [template/ar/index.html](template/ar/index.html): Arabic, right to left. Labels are in Arabic; tool and field descriptions stay in English for agents.
- `template/assets/`: the stylesheet and the classic-script copy of the library.

Each page has a GET search form, a POST contact form and a POST booking form. Every field has a label. The forms work without JavaScript. There is no inline script.

## Limits and out of scope

- **Not tested in a real browser or on a real WordPress site.** The tests use a small fake DOM in Node.js and WordPress stand-ins in PHP. The examples in this README come from those runs.
- **No results without navigation.** A search tool opens the results page. The kit does not use `SubmitEvent.respondWith()` to return results to the agent.
- **No `outputSchema`.** Imperative tools return plain text.
- **No cross-origin tools.** The kit does not use `exposedTo`. Tools are visible to the page's own origin only.
- **No builder-specific integrations.** There is no special support for Contact Form 7 or other form builders. Use a CSS selector instead.
- **Declarative mode depends on the browser.** The browser, not the kit, builds the schema from the form and decides what the agent sees, possibly including values already in the fields. The kit can describe fields, but it cannot remove one from the schema, check the agent's input or show its own dialog. Use imperative mode to exclude fields.
- **Contact and booking forms ask for personal data.** Names, emails and phone numbers are what these forms are for, so the agent fills them in. The kit does not read values already in the form into the schema or the tool output, but do not expose a form whose fields an agent should not see.
- **The API may change.** WebMCP is a draft. Names have changed once already, and Chrome may change details during the origin trial.

## FAQ

### Which browsers does this work in?

Today, only Chrome with the origin trial or the `chrome://flags/#enable-webmcp-testing` flag. See [WebMCP status](#webmcp-status). In other browsers, the attributes are ignored, imperative mode is skipped, and your forms work as before.

### Can an agent send my contact form without the visitor?

Not through this kit. Only GET search forms are submitted by the agent. Every other form waits for the visitor to press the form's button, or, in imperative mode, to press **Send** in the confirmation dialog; script clicks on **Send** are ignored. The kit cannot stop other scripts on your page, or a browser extension, from submitting a form.

### Should I use declarative or imperative mode?

Start with declarative mode. It needs no JavaScript API from the browser and leaves the form to the browser. Use imperative mode when you need to exclude fields with `data-webmcp-exclude`, want the library to check the input, or want the confirmation dialog.

### Why was my form refused?

`exposeForm()` returns the reason, and `autoExpose()` logs it with `console.warn`. Common reasons are a login, account or checkout address, an action on another site, a password or file field, `data-webmcp-exclude` in declarative mode, a duplicate tool name, or a custom form without a name and description.

### Does it send any data to a server?

No. The library and the plugin make no network requests. Forms are submitted to their own `action`, exactly as when a visitor submits them.

### Is it on npm?

Not yet. Copy [src/webmcp-kit.js](src/webmcp-kit.js) or [dist/webmcp-kit.js](dist/webmcp-kit.js) into your site.

## Contributing

Bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you start, and see [CHANGELOG.md](CHANGELOG.md) for what changed. Edit only `src/webmcp-kit.js`; the three copies of the library are built from it.

```bash
npm run build         # write the copies in dist/, template/assets/ and wordpress/webmcp-kit/assets/
npm run build:check   # fail if a copy is out of date
npm test              # JavaScript and PHP tests
npm run readme:check  # score this README
```

On version 0.1.0, `npm test` reports these counts (other summary lines left out):

```text
ℹ tests 149
ℹ pass 149
ℹ fail 0
PHP: 38 passed, 0 failed
```

And `npm run build:check` prints:

```text
Built copies are current.
```

For security problems, follow [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).

Made by [malik7mb7](https://malik7mb7.com/en/).
