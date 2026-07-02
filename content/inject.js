(function () {
  "use strict";

  // Cheap, OpenProject-specific fingerprint. This content script runs on
  // every page (host_permissions is broad so the report page's cross-origin
  // fetch works on any self-hosted instance), so bail out immediately on
  // anything that isn't OpenProject to keep the footprint on unrelated
  // sites at effectively zero.
  function looksLikeOpenProject() {
    return !!document.querySelector(".op-app-header");
  }

  // enabled-gate.js (loaded first, see manifest.json) resolves this from
  // chrome.storage.local so the popup's on/off toggle can disable
  // injection without publishing a separate build.
  window.__opExtEnabledPromise.then(function (enabled) {
    if (!enabled || !looksLikeOpenProject()) {
      return;
    }
    setup();
  });

  var MARKER_ATTR = "data-op-report-ext-injected";
  var TARGET_HREF_SUFFIX = "/my/page";
  var CUSTOM_LABEL = "Report mensile";

  // Octicon "star-fill" path (16px) - visually distinct from the "My page"
  // person icon it sits next to, and reads as "custom/special" page.
  var CUSTOM_ICON_PATH =
    "M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25";

  function setup() {

  // OpenProject's "My page" link shows up in (at least) two different menu
  // structures with different markup - the avatar dropdown (Primer
  // ActionListItem, icon wrapped in a ".ActionListItem-visual" span) and
  // the left sidebar (a plain "octicon" <svg> directly inside the <a>,
  // label in a nested ".ellipsis" span). Mutating whatever <svg class="octicon">
  // is found in place (swap its class + path) instead of only handling one
  // wrapper shape works for both, and preserves whatever spacing classes
  // (mr-3, tmp-mr-3, ...) the original icon already had.
  function applyCustomIcon(root) {
    var svg = root.querySelector("svg.octicon");
    if (!svg) {
      return;
    }
    svg.setAttribute(
      "class",
      svg.getAttribute("class").replace(/\bocticon-\S+/, "octicon-star-fill")
    );
    var path = svg.querySelector("path");
    if (path) {
      path.setAttribute("d", CUSTOM_ICON_PATH);
    }
  }

  // Same reasoning as applyCustomIcon: label lives in different places
  // depending on which menu structure this clone came from. Setting
  // textContent on the whole link (the fallback) would also wipe out the
  // icon <svg>, so this list is ordered most-specific-first.
  function applyCustomLabel(root) {
    var labelEl =
      root.querySelector(".ActionListItem-label") ||
      root.querySelector(".ellipsis") ||
      root;
    labelEl.textContent = CUSTOM_LABEL;
  }

  function buildClone(link) {
    var parentLi = link.closest("li");
    if (!parentLi || !parentLi.parentNode) {
      return null;
    }

    // Deep clone so the injected item inherits OpenProject's own CSS/markup
    // (Primer ActionListItem classes, icon spans, etc). A hand-built <a>
    // renders with zero visible size - looks broken even though it's
    // technically in the DOM.
    var newLi = parentLi.cloneNode(true);
    newLi.removeAttribute("id");
    newLi.setAttribute(MARKER_ATTR, "");
    // The clone otherwise inherits whatever "this is the current page"
    // state OpenProject server-rendered onto the original (e.g. the sidebar
    // item's "selected" class, "data-name", "title=You are here: ..."),
    // since we're cloning it while already on /my/page. That state belongs
    // to "My page", not our clone - content/custom-page.js's render() is
    // the single source of truth for which menu item should look active,
    // and re-derives it from data-name="custom_page" each time it runs.
    if (newLi.dataset) {
      newLi.dataset.name = "custom_page";
    }

    // Keep the original "My page" href as a plain-navigation fallback
    // (used if JS fails, or the user ctrl/cmd/middle-clicks to open in a
    // new tab) - the normal left-click is intercepted below to render the
    // report in place instead, as a native-feeling page.
    var newLink = newLi.querySelector("a") || newLi;
    newLink.removeAttribute("id");
    newLink.classList.remove("selected");
    if (newLink.hasAttribute("title")) {
      newLink.setAttribute("title", CUSTOM_LABEL);
    }
    newLink.addEventListener("click", function (ev) {
      if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) {
        return;
      }
      ev.preventDefault();
      // The avatar-dropdown version of this link lives inside a native
      // <dialog>. A real navigation would unload the page and take the
      // open dialog with it; since we stay on the same page instead, the
      // dialog is left open unless we close it ourselves.
      var dialog = newLink.closest("dialog");
      if (dialog && typeof dialog.close === "function") {
        dialog.close();
      }
      if (window.__opCustomPage && window.__opCustomPage.render) {
        window.__opCustomPage.render();
      }
    });

    applyCustomLabel(newLink);
    applyCustomIcon(newLink);

    return { newLi: newLi, parentLi: parentLi };
  }

  // Tracks original "My page" links already handled, across MutationObserver
  // passes. Keying dedup off an array index (as before) broke once the
  // clone kept the same href as the original: the clone matched the
  // selector too, index assignments shifted between passes as more clones
  // appeared, and the "already inserted at index N" check stopped lining
  // up - producing runaway clone-of-a-clone duplication. A WeakSet keyed on
  // the actual link element, plus skipping anything already inside a clone
  // (closest(MARKER_ATTR)), is stable regardless of how many clones exist.
  var processedLinks = new WeakSet();

  function addButtons() {
    var links = document.querySelectorAll('a[href$="' + TARGET_HREF_SUFFIX + '"]');
    links.forEach(function (link) {
      if (processedLinks.has(link)) {
        return;
      }
      if (link.closest("[" + MARKER_ATTR + "]")) {
        // This is (inside) a clone we already made, not an original link.
        processedLinks.add(link);
        return;
      }
      processedLinks.add(link);
      if (!link.closest("dialog")) {
        // Only the avatar-dropdown "My page" link lives inside a <dialog>
        // (desktop and mobile variants). The left sidebar's copy doesn't -
        // skip it, so the cloned entry only shows up in the dropdown.
        return;
      }
      var parentLi = link.closest("li");
      if (!parentLi) {
        return;
      }

      var built = buildClone(link);
      if (built) {
        built.parentLi.parentNode.insertBefore(built.newLi, built.parentLi.nextSibling);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", addButtons);
  addButtons();

  // OpenProject's user menu is rendered async (Angular/Primer dialog), so
  // keep watching until it shows up. This used to auto-disconnect after
  // 60s to avoid an indefinitely-running observer, but OpenProject
  // sometimes swaps the header/sidebar DOM on internal navigation (e.g.
  // "My page" -> "My time tracking") without a full page reload - our
  // clone (and the content script's one-time addButtons() call) doesn't
  // survive that swap, and once the observer had already timed out it
  // never got re-added until a hard refresh. Keeping it running for the
  // life of the page is cheap (addButtons() is a no-op once everything's
  // already cloned) and fixes that.
  var observer = new MutationObserver(function () {
    addButtons();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  } // setup()
})();
