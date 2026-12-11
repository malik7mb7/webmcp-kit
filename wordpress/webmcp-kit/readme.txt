=== WebMCP Kit ===
Contributors: malik7mb7
Tags: webmcp, ai agents, forms, search, accessibility
Requires at least: 6.5
Requires PHP: 8.1
Stable tag: 0.1.0
License: MIT
License URI: https://opensource.org/licenses/MIT

Lets AI agents in the browser use your site search and chosen forms through WebMCP. Forms that send data wait for the visitor.

== Description ==

WebMCP is a proposed browser API that lets a page describe its forms as tools for AI agents. It is an experiment: a draft W3C Community Group report and a Chrome origin trial. Browsers without WebMCP ignore everything this plugin adds.

* Site search: adds read-only tool attributes to the core search form (classic themes and the Search block). Works without JavaScript.
* Forms by CSS selector: mark up to 10 forms as search, contact, booking or custom tools.
* Forms that send data are not submitted by the agent. The agent fills them in; the visitor checks them and presses the button.
* Login, admin, account, cart, checkout, payment and file-upload forms, forms that ask for a password or a one-time code, and forms that send to another site are refused. These checks look for known patterns; test each form you expose.
* Nothing is loaded on WooCommerce cart, checkout and account pages. Hidden, disabled and read-only fields are not offered to agents.
* Marked forms (data-webmcp) are off by default. The plugin removes these attributes from posts by users who cannot post unfiltered HTML, and from comments.
* Nothing is on until an administrator turns it on. No data leaves your site; the plugin makes no remote requests.

== Installation ==

1. Copy the `webmcp-kit` folder to `wp-content/plugins/` and activate the plugin.
2. Open Settings, then WebMCP Kit.
3. Turn on the site search tool, or add a form by CSS selector.
4. To test, use Chrome with `chrome://flags/#enable-webmcp-testing` turned on.

== Frequently Asked Questions ==

= Which browsers support WebMCP? =

Chrome runs an origin trial. Other browsers ignore the attributes, and your forms keep working as before.

= Can an agent send a contact form without me? =

Not through this plugin. Only GET search forms are submitted by the agent. Every other form waits for the visitor to press the button, or, in imperative mode, to confirm in a dialog on the page. The plugin cannot stop other scripts or browser extensions from submitting a form.

== Changelog ==

= 0.1.0 =
* First version.
