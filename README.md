# OpenProject – My Page Report (browser extension)

Adds a "My page (custom)" entry to OpenProject's user menu, on **any**
self-hosted OpenProject instance you're logged into — no server-side setup,
no admin access to the OpenProject instance needed. This is the
browser-extension counterpart of
[`op-custom-inject`](../op-custom-inject), which does the same thing via a
server-side Apache injection instead. Use this one if you don't control the
OpenProject deployment, or want it to follow you across every instance you
use.

Works in Chrome, Edge, and Firefox (Manifest V3).

## What it does

1. A content script runs on every page, checks for an OpenProject-specific
   DOM fingerprint (`.op-app-header`), and does nothing at all if it's not
   there.
2. On an OpenProject page, it finds the "My page" link(s) in the user menu
   and clones a "My page (custom)" entry right next to them.
3. Clicking it opens the extension's own report page in a new tab, which
   asks OpenProject's REST API (`/api/v3/time_entries`) for your logged
   hours in a chosen month/year, grouped by project.

No changes to OpenProject itself, no data leaves your browser except the
normal authenticated requests to the OpenProject instance you're already
logged into.

## Installing (developer/unpacked mode)

This isn't published to any extension store — load it unpacked.

### Chrome / Edge

1. Go to `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode** (top right toggle).
3. Click **Load unpacked**, select this folder.
4. Visit any OpenProject instance you're logged into, open the avatar
   dropdown top-right — "My page (custom)" should be there.

### Firefox

Firefox requires signed extensions for permanent installs, but supports
loading unpacked ones temporarily (until the browser restarts):

1. Go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `manifest.json` in this folder.

For a persistent Firefox install without going through the add-on store,
package it as an unlisted/self-distributed signed `.xpi` via
`web-ext sign` (requires a free Mozilla add-on developer account) — out of
scope for local development.

## Updating

Edit `content/inject.js` or `report/*`, then reload the extension:

- Chrome/Edge: `chrome://extensions` → the reload icon on this extension's card.
- Firefox: `about:debugging` → **Reload**.

No cluster, no server, no deploy step — see `CLAUDE.md` for why this
differs from the `op-custom-inject` sibling repo's workflow.
