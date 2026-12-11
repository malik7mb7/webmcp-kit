#!/usr/bin/env node
// Build the classic-script copy of src/webmcp-kit.js (window.WebMCPKit) for pages without modules,
// the WordPress plugin and the site template. Zero dependencies.
//
//   node scripts/build.mjs          write the copies
//   node scripts/build.mjs --check  exit 1 if a copy is missing or out of date

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE = join(ROOT, "src", "webmcp-kit.js");
export const TARGETS = [
  join(ROOT, "dist", "webmcp-kit.js"),
  join(ROOT, "template", "assets", "webmcp-kit.js"),
  join(ROOT, "wordpress", "webmcp-kit", "assets", "webmcp-kit.js"),
];

const API = [
  "VERSION", "LIMITS", "KINDS", "RESULTS", "cleanText", "cleanInput", "isValidToolName", "getModelContext",
  "checkFormSafety", "fieldDescription", "planForm", "validateInput", "fillForm", "readForm", "confirmWithUser", "exposeForm", "autoExpose",
];

/** Turn the ES module source into a classic script that sets globalThis.WebMCPKit and runs autoExpose once the page is ready. */
export function buildClassic(source) {
  const body = source.replace(/\r\n/g, "\n").replace(/^export (async function|function|const|class) /gm, "$1 ");
  if (/^\s*(export|import)\s/m.test(body)) throw new Error("build: unexpected import or export left in the source");
  const version = /const VERSION = "([^"]+)"/.exec(body)?.[1] ?? "0.0.0";
  return [
    `/*! webmcp-kit ${version} | MIT License | malik7mb7 | https://malik7mb7.com/en/ */`,
    "// Built from src/webmcp-kit.js by scripts/build.mjs. Do not edit this copy.",
    "(function () {",
    '"use strict";',
    body.trimEnd(),
    "",
    `const WebMCPKit = Object.freeze({ ${API.join(", ")} });`,
    "globalThis.WebMCPKit = WebMCPKit;",
    "// Optional settings: set globalThis.WebMCPKitConfig before this script ({ forms, mode, lang, log, marked, auto }).",
    "const config = globalThis.WebMCPKitConfig && typeof globalThis.WebMCPKitConfig === \"object\" ? globalThis.WebMCPKitConfig : {};",
    "const doc = globalThis.document;",
    "if (doc && config.auto !== false) {",
    "  const run = () => { autoExpose(doc, config); };",
    '  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", run, { once: true });',
    "  else run();",
    "}",
    "})();",
    "",
  ].join("\n");
}

export function build({ check = false } = {}) {
  const out = buildClassic(readFileSync(SOURCE, "utf8"));
  const stale = [];
  for (const target of TARGETS) {
    const current = existsSync(target) ? readFileSync(target, "utf8") : null;
    if (current === out) continue;
    if (check) stale.push(target);
    else {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, out);
    }
  }
  return stale;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const stale = build({ check });
  if (check && stale.length) {
    console.error(`Out of date: ${stale.map((p) => p.slice(ROOT.length + 1)).join(", ")}. Run: node scripts/build.mjs`);
    process.exit(1);
  }
  console.log(check ? "Built copies are current." : `Wrote ${TARGETS.length} copies.`);
}
