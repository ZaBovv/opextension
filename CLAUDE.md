# op-my-page-extension

Before adding any UI to this extension, read
[`OPENPROJECT_CSS_CLASSES.md`](./OPENPROJECT_CSS_CLASSES.md) first and reuse
those classes (`PageHeader`, `generic-table`, `Button`, etc.) instead of
inventing new styles — that's what keeps injected content looking like a
native OpenProject page instead of an obvious extension overlay.

Browser extension (Manifest V3, Chrome/Edge/Firefox) that adds a hours-by-
project report to OpenProject's "My page" menu — client-side only, no
server/cluster component. Sibling of `../op-custom-inject`, which does the
same thing via server-side Apache injection. Read this before changing
anything here.

## Architecture

```
manifest.json               MV3 manifest — content scripts + web_accessible_resources
content/enabled-gate.js     resolves the popup's on/off toggle from chrome.storage.local
content/inject.js           runs on every page, detects OpenProject, clones the menu item
content/custom-page.js      renders the report IN PLACE inside OpenProject's own DOM
content/custom-page.css     styling for the injected report body
popup/popup.html            browser-action popup: on/off toggle for the whole extension
popup/popup.js
popup/popup.css
icons/icon{16,32,48,128}.png
report/pyodide-worker.html  hidden iframe: runs Pyodide for the HTML-download feature
report/pyodide-worker.js
report/generate_report.py   Python (runs under Pyodide) that builds the downloadable HTML
```

No background script/service worker — not needed.

## Enable/disable toggle

`popup/popup.js` reads/writes `chrome.storage.local`'s `enabled` key
(default `true`). `content/enabled-gate.js` is loaded first (see
`manifest.json`'s `content_scripts` order) and exposes
`window.__opExtEnabledPromise`, which `content/inject.js` and
`content/custom-page.js` both await before doing anything. Flipping the
toggle takes effect on the next page load/refresh of the OpenProject tab,
not live — simpler than unwinding already-injected DOM changes on the fly,
and matches how a normal "reload the extension" change behaves anyway.

## The menu item renders as a native OpenProject page, not a new tab

Earlier versions of this extension opened a standalone `report.html` as a
separate `chrome-extension://…` page in a new tab (that page has since been
deleted — nothing links to it anymore). The current version instead
intercepts the click and re-renders OpenProject's own content area in place
(`content/custom-page.js`'s `render()`), reusing OpenProject's own CSS
classes (Primer `PageHeader`/`Button`, the classic `generic-table`) so it
looks and feels like a real OpenProject page — same tab, same
header/sidebar, matching title bar and table styling. See
`findContentContainer()` for the target container (`#content-body`) and
`render()` for how the PageHeader/toolbar/table are built.

This only works because "My page" (and the other classic Rails-rendered
sections of OpenProject - Administration, etc.) do full page
navigations rather than client-side routing: clicking any *other* real
sidebar link just navigates away normally, which wipes the injected
content along with everything else. Only the Angular work-packages module
is an actual SPA - this technique would need rethinking if the target were
inside that module instead.

Because it runs as a content script *in OpenProject's own page*, not an
extension page, `content/custom-page.js` uses plain relative fetches
(`fetch("/api/v3/...")`) with `credentials: "same-origin"`, since the
request is genuinely same-origin from this context — no cross-origin/CORS
workaround needed (that only mattered for the old standalone `report.html`
page, which is why it's gone; see the `host_permissions` note below).

## Gotcha: Firefox silently upgrades http:// fetches to https://

If your OpenProject instance is plain HTTP (no TLS — common for internal/LAN
deployments), fetches made from an **extension-page context**
(`report/pyodide-worker.js`, `popup/popup.js`) will fail silently with
Firefox's default extension-page CSP: the console shows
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

## `host_permissions: ["*://*/*"]` is currently unused — don't remove blind

This was needed by the old standalone `report.html`/`report.js` (deleted —
see above): a request made **from an extension's own page or background
context** (not a content script, which runs in the page's security context
and is bound by the page's normal CORS rules) to a URL covered by
`host_permissions` bypasses CORS and sends cookies with `credentials:
"include"`. Nothing in the current codebase relies on that anymore —
`content/custom-page.js`'s fetches are same-origin content-script fetches,
and `report/pyodide-worker.js` only fetches its own extension-bundled
`generate_report.py`. It's a candidate for removal (tightens the
"read/change data on all websites" install prompt), but do that as its own
tested change, not blindly — double check nothing else starts depending on
it first.

## Gotcha: Pyodide (eval) is blocked by the *host page's* CSP in a content script

The HTML-download button needs Pyodide, which needs `eval()`/WebAssembly
instantiation. The first implementation tried loading `pyodide.js` directly
into the content script's isolated world via `fetch()` + indirect `eval()`,
on the assumption that isolated-world code is exempt from the host page's
CSP. That assumption is wrong, at least in Firefox: OpenProject's own CSP
disallows `unsafe-eval`, and the content script's `eval()` call failed with
`EvalError: call to eval() blocked by CSP` - the host page's CSP does
reach into content-script eval calls there.

Fixed by moving Pyodide back into an **extension-page context**, where our
own declared `content_security_policy.extension_pages` (which allows
`'wasm-unsafe-eval'`) applies instead: `report/pyodide-worker.html` is
loaded as a hidden (`display:none`) `<iframe>` appended to the OpenProject
page's `<html>` by `content/custom-page.js`, and the two sides talk over
`postMessage` (see `getPyodideBridge()`/`buildHtmlViaPyodide()` in
`content/custom-page.js`, and `report/pyodide-worker.js`). If you see this
CSP error again after touching the download feature, the fix belongs in
keeping Pyodide inside an extension-page/iframe context, not in loosening
any CSP or the host page's settings.

## Gotcha: menu-item dedup broke when the clone kept the original's href

The clone used to get its own distinct `href` (pointing at
`report/report.html`), so it never matched the
`a[href$="/my/page"]` selector on a later `addButtons()` pass. Once the
clone started keeping the *original* "My page" href as a plain-navigation
fallback (see below), it started matching that same selector itself -
and since dedup was keyed off a per-pass array `index` (`"already inserted
at index N"`), and `index` shifts every time more clones exist, the check
stopped lining up and each `MutationObserver` tick cloned the clones,
producing runaway "Report mensile", "Report mensile", "Report mensile", ... entries
within seconds.

Fixed by keying dedup off a `WeakSet` of already-seen *link elements*
(stable identity, not a positional index) and by skipping any link that is
itself inside an already-injected clone (`link.closest("[" + MARKER_ATTR +
"]")`) - see `addButtons()` in `content/inject.js`. If you ever change how
clones are matched/selected again, re-check this dedup logic specifically;
it's easy to reintroduce.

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
3. Open the avatar dropdown *and* check the left sidebar — confirm exactly
   ONE "Report mensile" entry appears in each (a star-fill icon, distinct from
   "My page"'s person icon). If you see it duplicating itself repeatedly
   within a few seconds, the dedup logic broke - see the "menu-item dedup"
   gotcha above.
4. Click it (a real click, not just calling `.render()` from the console -
   see the coordinate-scaling gotcha in the outer project if driving this
   with a screenshot-based tool). Confirm: the tab title changes to
   "Report mensile | OpenProject", the URL bar stays on `/my/page` (unchanged
   by design), and the content area shows a native-looking page header
   ("Report mensile") instead of opening a new tab.
5. Pick a month with known logged hours, click "Genera", confirm the
   project/description/hours breakdown (rendered as a native
   `generic-table`) matches what's in OpenProject's own time tracking and
   project settings (description is fetched separately per project - see
   `fetchProjectDescriptions()` in `content/custom-page.js` - since time
   entries only embed the project's name/href, not its description).
6. Click "Scarica HTML (Python)", confirm a file downloads and its content
   matches the on-page table (see the Pyodide/CSP gotcha above if this
   errors instead).
7. Click the real "My page" link afterward and confirm it navigates away
   cleanly with no leftover "Report mensile" content.
8. If the button doesn't appear at all: open devtools console on the
   OpenProject tab and check for content-script errors, and confirm
   `document.querySelector('.op-app-header')` returns something (if not,
   detection needs updating for that OpenProject version/theme).

## Packaging for real distribution

`package.sh` zips `manifest.json content report pyodide` into
`dist/op-my-page-extension.{zip,xpi}` locally (see README "Easy install").
`.github/workflows/release.yml` does the same thing in CI: pushing a tag
matching `v*` builds both artifacts and attaches them to a GitHub Release
(tag name becomes the release version — bump `manifest.json`'s `version`
to match before tagging). Still **unpacked/sideload-only** either way —
this does not produce a Chrome-Web-Store-listed or Mozilla-signed build:

- Chrome/Edge: the release `.zip` still needs to be uploaded to the Chrome
  Web Store / Microsoft Edge Add-ons developer dashboard by hand to be
  store-listed (or just loaded unpacked/dragged in Developer mode, as now).
- Firefox: the release `.xpi` is unsigned, so it only installs as a
  *temporary* add-on (see README "Can this be a double-click installer?").
  Permanent installs need `web-ext sign` with a Mozilla add-on developer
  account — a manual, credentialed step that can't run in this repo's CI.

## Working branch

- **Always work on the main branch, `main`** (owner's rule, 2026-12-26): commit and push there, no new branches
  or pull requests unless the owner asks. Never force-push.

## GitHub Actions

- **No workflow starts on a commit** (owner's rule, 2026-12-26): no `push` on branches, no `pull_request`. They
  start only by hand (`workflow_dispatch`), on a version tag or a release; on a schedule only when light.
- This holds for new workflows too. The private repositories share 2000 free minutes a month: Windows counts
  2 times, macOS 10.
- Tests run locally before the push. Start a workflow on GitHub, or push a tag, only when it is really needed.
