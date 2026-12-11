# Release checklist

Go through this list before you publish a new project or tag a release.

## Code

- [ ] `npm test` passes on your machine.
- [ ] CI passes on GitHub (Linux, Windows and macOS).
- [ ] The project works on Windows, macOS and Linux, or the README says which systems it supports and which are not tested.

## WebMCP

- [ ] Re-read the spec (https://webmachinelearning.github.io/webmcp/) and Chrome's WebMCP docs. Update `src/webmcp-kit.js` and the README if names or behaviour changed.
- [ ] Try the template in Chrome with `chrome://flags/#enable-webmcp-testing` and the Model Context Tool Inspector extension.
- [ ] Install the plugin on a test WordPress site (classic and block theme) and check the search form and a selector form. Then add `Tested up to:` to `wordpress/webmcp-kit/readme.txt`.

## README

- [ ] `npm run readme:check` passes.
- [ ] The quick start works when you copy and paste it into a clean folder.
- [ ] There is at least one real example.
- [ ] There is a screenshot or GIF if the project has anything visual.

## Files

- [ ] LICENSE names the right author and year.
- [ ] CHANGELOG.md has an entry for this version.
- [ ] The version in `package.json` (or the project's manifest) matches the changelog.

## Safety

- [ ] No secrets: no `.env` files, keys, tokens or passwords in the repository or its history.
- [ ] No private data: no customer names, emails, phone numbers or invoices.
- [ ] No paths from your own computer (like `C:\Users\...`).

## GitHub settings

- [ ] Private vulnerability reporting is on (Settings, then Security, then Private vulnerability reporting). SECURITY.md and the issue forms depend on it.

## Text

- [ ] Any text shown to users is clear, formal English (or formal Arabic where the project supports Arabic).
