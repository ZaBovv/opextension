# OpenProject – My Page Report (browser extension)

Adds a "Report mensile" entry to OpenProject's user menu, on **any**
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
   and clones a "Report mensile" entry right next to them, with a distinct
   star icon.
3. Clicking it renders the report **in place**, inside OpenProject's own
   page (same tab, same header/sidebar, OpenProject's own page-header and
   table styling) — not a separate tab. It asks OpenProject's REST API
   (`/api/v3/time_entries`) for your logged hours in a chosen month/year,
   grouped by project, along with each project's description.

No changes to OpenProject itself, no data leaves your browser except the
normal authenticated requests to the OpenProject instance you're already
logged into.

## Screenshots

"Report mensile" next to "My page" in the user menu:

![Report mensile entry in the user dropdown](screenshots/dropdown-custom-page.png)

The report rendered in place, inside OpenProject's own page:

![Report view](screenshots/report-view.png)

Enable/disable the whole extension from the toolbar popup:

![Enable/disable toggle popup](screenshots/popup-toggle.png)

## Easy install

Run `./package.sh` once (no network access needed, just the `zip` CLI) to
build `dist/op-my-page-extension.zip` and `dist/op-my-page-extension.xpi` —
the same contents packaged for each browser, so you don't have to point
each browser at this raw source folder. Re-run it after pulling updates.

### Chrome / Edge

1. Go to `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode** (top right toggle).
3. Drag `dist/op-my-page-extension.zip` onto the page (or click
   **Load unpacked** and select this folder directly — both work; the zip
   just saves you Browse-ing into the repo).
4. Visit any OpenProject instance you're logged into, open the avatar
   dropdown top-right — "Report mensile" should be there.

### Firefox

1. Go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `dist/op-my-page-extension.xpi` (one file, instead of navigating
   into the folder for `manifest.json`).

This is still a *temporary* install (gone on browser restart) — see below
for why a permanent one needs a extra step that can't be scripted locally.

## Can this be a double-click installer?

Short answer: **not fully, for either browser** — this is a platform
restriction, not something this repo can work around:

- **Chrome/Edge** stopped allowing `.crx` files to be installed by
  double-click or drag-and-drop outside their extension stores around
  Chrome 33 (~2014), specifically to stop silent/malicious installs. With
  Developer mode on you can still drag the `.zip` from `package.sh` onto
  `chrome://extensions` (one click, see above) — that's as close as it
  gets without publishing to the Chrome Web Store / Edge Add-ons store.
- **Firefox** will only install an `.xpi` permanently (survives restart,
  no "temporary add-on" banner) if it's **signed by Mozilla**. Signing
  requires submitting it at
  [addons.mozilla.org](https://addons.mozilla.org/developers/) (free
  account, can stay unlisted/self-distributed) — a one-time step someone
  with a Mozilla developer account has to do; it can't be produced by a
  local script. Once you have that signed `.xpi`, *that* file genuinely is
  double-click-installable in Firefox.

If you want, the next step here would be registering a Mozilla add-on
developer account and running `web-ext sign` (needs API credentials tied
to that account) to get a real double-click-installable Firefox build —
that's a one-time manual step outside what this repo can automate.

## Releasing

Bump `"version"` in `manifest.json`, commit, then push a matching tag
(e.g. `v1.1.0` for `"version": "1.1.0"`):

```sh
git tag v1.1.0
git push origin v1.1.0
```

`.github/workflows/release.yml` builds the same `.zip`/`.xpi` pair as
`package.sh` and attaches them to a new GitHub Release automatically — no
local build step needed to ship a release. It fails on purpose if the tag
and `manifest.json` version don't match.

## Updating

Edit `content/inject.js` or `report/*`, then reload the extension:

- Chrome/Edge: `chrome://extensions` → the reload icon on this extension's card.
- Firefox: `about:debugging` → **Reload**.

No cluster, no server, no deploy step — see `CLAUDE.md` for why this
differs from the `op-custom-inject` sibling repo's workflow.
