# op-my-page-extension

Browser extension (Manifest V3, Chrome/Edge/Firefox) that adds a hours-by-
project report to OpenProject's "My page" menu — client-side only, no
server/cluster component. Sibling of `../op-custom-inject`, which does the
same thing via server-side Apache injection. Read this before changing
anything here.

## Architecture

```
manifest.json          MV3 manifest — content script + web_accessible_resources
content/inject.js       runs on every page, detects OpenProject, clones the menu item
report/report.html      the report page (opened as an extension page in a new tab)
report/report.js        fetch logic — talks to the OpenProject REST API
report/report.css
```

No background script/service worker — not needed, the content script does
detection + DOM injection directly, and the report page does its own
fetching when opened.

## Key difference from the server-side version: the origin problem

`op-custom-inject`'s `hello.html` is served *by* the OpenProject instance
itself (same-origin), so a relative `fetch("/api/v3/...")` with
`credentials: "same-origin"` just works.

This extension's `report.html` is **not** served by OpenProject — it's a
`chrome-extension://<id>/report/report.html` (or `moz-extension://…`) page.
A relative fetch from there would hit the extension's own origin, not
OpenProject's. So:

- `content/inject.js` passes the OpenProject origin as a query param when
  it builds the link: `report.html?origin=<encodeURIComponent(location.origin)>`.
- `report/report.js` reads that param and builds **absolute** URLs
  (`ORIGIN + "/api/v3/..."`).
- Fetches use `credentials: "include"` (not `"same-origin"` — the request
  genuinely is cross-origin from the extension page's point of view).

## Gotcha: Firefox silently upgrades http:// fetches to https://

If your OpenProject instance is plain HTTP (no TLS — common for internal/LAN
deployments), fetches from `report.js` will fail silently with Firefox's
default extension-page CSP: the console shows
`Content-Security-Policy: Upgrading insecure request '...' to use 'https'`,
the request goes to a port that isn't listening, and the page just never
loads the username or any data. This is **not** the browser's global
HTTPS-Only Mode setting (`dom.security.https_only_mode`) — that can stay
`false` and this still happens. It's Firefox's built-in default
`content_security_policy` for extension pages, which apparently includes
an upgrade-insecure-requests-equivalent behavior.

Fixed by explicitly declaring `content_security_policy.extension_pages` in
`manifest.json` (currently `"script-src 'self'; object-src 'self'"`) —
providing any explicit policy overrides Firefox's default and removes the
forced upgrade. If this regresses after a manifest change, that's the first
thing to check. Do **not** "fix" this by telling the user to disable
HTTPS-Only Mode or any other browser-wide security setting — that's the
wrong layer; the fix belongs in the extension's own declared CSP.

## Why the cross-origin fetch isn't blocked by CORS

This relies on a specific, well-documented browser extension behavior: a
request made **from an extension's own page or background context** (not
from a content script injected into a web page — content scripts run in
the page's security context and are bound by the page's normal CORS rules)
to a URL covered by the extension's `host_permissions` bypasses the usual
CORS restrictions, and cookies for that origin are sent with
`credentials: "include"`. That's why `manifest.json` requests
`host_permissions: ["*://*/*"]` and the fetches happen in `report.js`
(an extension page), not in `content/inject.js` (a content script).

If you ever move this fetch logic into the content script instead of the
report page, it will break — content scripts don't get the CORS bypass.

## Detection: why `.op-app-header` and not a URL allowlist

The content script runs on every page (broad `host_permissions`/`matches`
are required anyway for the fetch-bypass above), so it needs to no-op
instantly everywhere that isn't OpenProject. Rather than asking the user to
configure a list of OpenProject URLs, it checks for
`document.querySelector(".op-app-header")` — the class OpenProject's Rails
layout (`app/views/layouts/base.html.erb`) puts on its top nav `<header>`
tag, present in the server-rendered HTML on every OpenProject page,
authenticated or not. Cheap, no configuration needed, works on any
self-hosted instance automatically. If a future OpenProject version renames
that class, update the selector here (check
`lib/redmine/menu_manager/top_menu_helper.rb` in an OpenProject checkout for
the current header markup).

## Injection technique (shared with op-custom-inject, same reasoning)

`content/inject.js` deep-clones the real `<li>` containing the "My page"
link rather than building a plain `<a>` from scratch. The menu item is a
GitHub Primer `ActionListItem` with specific wrapper markup/classes for
icon+label layout — a hand-built `<a>` renders with zero visible size (in
the DOM, invisible on screen). Deep-cloning inherits the real markup
automatically, including across OpenProject UI updates.

There are normally **4** matching `<a href="…/my/page">` elements in the
DOM (desktop avatar-dropdown item, mobile avatar-dropdown item, 2 copies of
the global sidebar item — some inside closed `<dialog>`s, invisible until
opened). `addButtons()` loops over all of them and skips ones it already
patched (tracked via a `data-op-report-ext-injected` attribute), so it's
safe to call repeatedly from the `MutationObserver` callback as
OpenProject's Angular/Primer components render asynchronously.

## Testing changes

1. Reload the extension (see README).
2. Open an OpenProject instance you're logged into, hard-refresh.
3. Open the avatar dropdown — confirm "Custom page" is there, with a
   star-fill icon (distinct from "My page"'s person icon), styled
   identically otherwise.
4. Click it, confirm a new tab opens showing your name, pick a month with
   known logged hours, click Genera, confirm the project/description/hours
   breakdown matches what's in OpenProject's own time tracking and project
   settings (description is fetched separately per project — see
   `fetchProjectDescriptions()` in `report/report.js` — since time entries
   only embed the project's name/href, not its description).
5. If the button doesn't appear: open devtools console on the OpenProject
   tab and check for content-script errors, and confirm
   `document.querySelector('.op-app-header')` returns something (if not,
   detection needs updating for that OpenProject version/theme).
6. If the report page loads but fetches fail: check the `origin` query
   param in its URL bar is correct, and that `host_permissions` in
   `manifest.json` actually covers that origin (it's `*://*/*`, so this
   should never be the issue — more likely you're not logged into
   OpenProject in that browser profile, or third-party cookie blocking is
   interfering with the extension-page fetch).

## Packaging for real distribution

Not done here — this repo is set up for unpacked/developer-mode loading
only. To actually ship this:

- Chrome/Edge: zip the repo root, upload to the Chrome Web Store /
  Microsoft Edge Add-ons developer dashboard.
- Firefox: `web-ext sign` (needs a Mozilla add-on developer account) to get
  a signed `.xpi`, or submit to addons.mozilla.org.
- Add real icons (`icons/16.png`, `48.png`, `128.png`) and reference them
  in `manifest.json`'s `icons` and `action.default_icon` — skipped here
  since this was built for personal/sideloaded use.
