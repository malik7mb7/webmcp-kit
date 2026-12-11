# Changelog

All notable changes to webmcp-kit are listed here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-11

### Added

- Library (`src/webmcp-kit.js`, classic-script copy in `dist/`): `exposeForm()` and `autoExpose()` turn opted-in search, contact and booking forms into WebMCP tools, in declarative mode (form attributes) or imperative mode (`document.modelContext.registerTool`).
- Safety rules: only GET search forms may auto-submit; every other form waits for the user (browser Submit button, or an in-page confirmation dialog in imperative mode). Login, admin, account, cart, checkout, payment and file-upload forms, and forms that send to another site, are refused. Password, hidden, file, disabled and read-only fields never reach an imperative schema. The safety check runs again before a tool fills or submits a form, and the tool is removed when the form stops passing it. Cancel restores the form; only a real click confirms.
- WordPress: tool attributes are removed from posts by users without `unfiltered_html` and from comments; nothing loads on WooCommerce cart, checkout and account pages; uninstall cleans every site of a network.
- WordPress plugin (`wordpress/webmcp-kit/`): settings page for administrators, read-only site search tool for classic and block themes, forms by CSS selector.
- Static site template in English and Arabic (`template/`).
- Blocked addresses are also read without the file extension and word by word at `.`, `_` and `-`, so `/admin.php`, `/admin_login`, `/cart.php`, `/register.php`, `/pay.php`, `/logout.php` and `/user/profile-edit` are refused as form targets.
- The page check matches whole words (`/accounting-services/` and `/sessions/` are fine) and skips pages opened from disk (`file:`), so the template also works from a folder whose name holds a blocked word, such as the Windows user folder `Administrator`.
- `formaction` and `formmethod` are checked on every submit button, including `<input type="image">` and buttons outside the form linked with `form="id"`. A button that changes the method is refused.
- WordPress: tool attributes are removed by reading tags as a browser does, so `<form a=b"c data-webmcp=custom>` loses its marker. Every attribute that starts with `data-webmcp` or `tool` is removed.
- Imperative tools return separate sentences for a search the browser rejected (no confirmation was asked) and for a call cancelled by the agent's `AbortSignal` (`RESULTS.rejected`, `RESULTS.aborted`).
- Two overlapping `exposeForm()` calls cannot register the same tool name, and options in a disabled `optgroup` are not offered.
- Template pages have an `<h1>` page title; the Arabic phone label is «رقم الهاتف المحمول».
- CI runs the JavaScript tests on Ubuntu, Windows and macOS, and the PHP tests on Ubuntu and Windows.
