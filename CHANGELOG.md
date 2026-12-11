# Changelog

All notable changes to webmcp-kit are listed here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Library (`src/webmcp-kit.js`, classic-script copy in `dist/`): `exposeForm()` and `autoExpose()` turn opted-in search, contact and booking forms into WebMCP tools, in declarative mode (form attributes) or imperative mode (`document.modelContext.registerTool`).
- Safety rules: only GET search forms may auto-submit; every other form waits for the user (browser Submit button, or an in-page confirmation dialog in imperative mode). Login, admin, account, cart, checkout, payment and file-upload forms, and forms that send to another site, are refused. Password, hidden, file, disabled and read-only fields never reach an imperative schema. The safety check runs again before a tool fills or submits a form, and the tool is removed when the form stops passing it. Cancel restores the form; only a real click confirms.
- WordPress: tool attributes are removed from posts by users without `unfiltered_html` and from comments; nothing loads on WooCommerce cart, checkout and account pages; uninstall cleans every site of a network.
- WordPress plugin (`wordpress/webmcp-kit/`): settings page for administrators, read-only site search tool for classic and block themes, forms by CSS selector.
- Static site template in English and Arabic (`template/`).
