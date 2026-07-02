# OpenProject CSS classes reference

Classes confirmed by inspecting the **live DOM** of a real OpenProject
instance (not guessed from docs/source reading alone) — via devtools
console on `/my/page`, `/users`, and other classic (non-Angular) pages.

**Rule for any new custom UI in this extension: check this file first, and
reuse these classes instead of inventing new ones or hand-rolling styles.**
This keeps injected content visually indistinguishable from OpenProject's
own pages. If you need something not covered here, inspect the live DOM
the same way (see "How to find more" at the bottom) and add it here.

## Page title / header — Primer `PageHeader`

Used for the big page title at the top of the content area (e.g. "My page",
"Users", "Report mensile").

```html
<div class="PageHeader PageHeader--noBreadcrumb">
  <div class="PageHeader-titleBar">
    <h2 data-view-component="true" class="PageHeader-title PageHeader-title--medium">
      Page title here
    </h2>
  </div>
</div>
```

- `PageHeader--noBreadcrumb` — use when there's no breadcrumb row above the
  title (our injected page has none). Pages with a breadcrumb ("Administration
  / Users and permissions / Users") use plain `PageHeader` plus a
  `PageHeader-contextBar` block before `PageHeader-titleBar` — not needed
  for a simple top-level page.
- `PageHeader-title--medium` — the size variant seen on both "My page" and
  admin list pages. Don't invent a different size without checking the live
  DOM first.
- Real OpenProject renders this as a `<page-header-component>` custom
  element (a Catalyst/Primer web component), but a plain `<div>` with the
  same classes renders identically and avoids relying on that custom
  element's internal JS behavior (which we don't need). Confirmed working
  in `content/custom-page.js`.
- An optional `<div class="PageHeader-actions">…</div>` sibling inside
  `PageHeader-titleBar` right-aligns action buttons next to the title, if
  ever needed (see the "+ User" button on `/users`).

## Tables — classic `generic-table`

Used for plain data tables (not the Angular work-packages table, which is a
much heavier component tree with sort headers, inline-edit, hierarchy
icons, etc. — do not try to replicate that, it's not worth it for simple
read-only data).

```html
<table class="generic-table">
  <thead>
    <tr><th>Column</th><th>Column</th></tr>
  </thead>
  <tbody>
    <tr><td>value</td><td>value</td></tr>
  </tbody>
</table>
```

Just `class="generic-table"` on a plain `<table>` with ordinary `<th>`/`<td>`
is enough to pick up OpenProject's borders, header background, and row
styling — no special classes needed on `<th>`/`<td>`/`<tr>` for a simple
static table like ours. (The real Angular table adds a lot more markup for
sortable headers etc. — skip all of that unless you actually need sorting.)

## Buttons — Primer `Button`

```html
<button type="button" class="Button Button--medium">Secondary action</button>
<button type="button" class="Button Button--primary Button--medium">Primary action</button>
```

- `Button--primary` = green/filled (confirmed on the "+ User" button).
- Plain `Button` (no `--primary`) = default/bordered style.
- `Button--medium` = the size seen everywhere in the admin UI; don't guess
  at other sizes without checking.
- If you need an icon+label button (like "+ User"), the real markup wraps
  content in `<span class="Button-content"><span class="Button-visual
  Button-leadingVisual"><svg class="octicon ...">…</svg></span><span
  class="Button-label">Label</span></span>` — only bother with this if you
  actually need an icon in the button.

## Menu items — Primer `ActionListItem` (avatar dropdown / sidebar nav)

This is what `content/inject.js` clones (not hand-built) for the injected
"Report mensile" menu entry:

```html
<li data-view-component="true" class="ActionListItem">
  <a href="..." data-view-component="true" class="ActionListContent ActionListContent--visual16">
    <span class="ActionListItem-visual ActionListItem-visual--leading">
      <svg class="octicon octicon-<name>" ...>...</svg>
    </span>
    <span data-view-component="true" class="ActionListItem-label">Label text</span>
  </a>
</li>
```

Don't hand-build this from scratch — a manually constructed `<a>` with
these classes renders with **zero visible size** for reasons not fully
understood (likely some CSS depends on exact DOM nesting/attributes from
the real component). Always clone the real element and only mutate the
label/icon/href, as `buildClone()` in `content/inject.js` does.

## Icons — Octicons

OpenProject bundles GitHub's Octicons. Pattern: `class="octicon
octicon-<name>"` on an inline `<svg>`, e.g. `octicon-person` (My page),
`octicon-star-fill` (used for our "Report mensile" icon), `octicon-plus`,
`octicon-arrow-left`. If you need a new icon, either copy an existing one
already used elsewhere in OpenProject's DOM (view-source it), or use any
Octicon SVG path — they all share the same `viewBox="0 0 16 16"` /
`width="16" height="16"` convention at the sizes OpenProject uses.

## Form controls — `<select>`

Native `<select>` elements throughout OpenProject's classic (non-Angular)
forms/filters commonly carry `class="form--select"` (seen on filter
dropdowns). Not confirmed pixel-for-pixel on every form, but used in
`content/custom-page.js`'s month/year dropdowns as the best-effort match —
if a future OpenProject version styles these differently, check a real
`<select>` in the DOM and update both this file and
`content/custom-page.js`.

## Layout — where injected content lives

Ancestor chain from a page's `PageHeader` up to `<body>`, confirmed via
console on `/my/page`:

```
#wrapper.can-hide-navigation
  #main.can-hide-navigation
    MAIN#content-wrapper.can-hide-navigation
      DIV#content.can-hide-navigation
        DIV#content-body        <- replace/append content here
          (PageHeader, then the page's own body content)
```

`content/custom-page.js`'s `findContentContainer()` targets `#content-body`
(falling back to `#content`) — this is the right place to inject a
full-page replacement without touching OpenProject's own header/sidebar
chrome, which live outside this subtree.

## How to find more

Don't guess class names. Open the target page in a real logged-in browser,
open devtools console, and inspect the actual element, e.g.:

```js
document.querySelector('h2').outerHTML
document.querySelector('table').className
document.querySelector('table').querySelector('thead').outerHTML
```

Add confirmed findings to this file so the next feature doesn't have to
re-derive them.
