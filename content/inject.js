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

  if (!looksLikeOpenProject()) {
    return;
  }

  var MARKER_ATTR = "data-op-report-ext-injected";
  var TARGET_HREF_SUFFIX = "/my/page";
  var CUSTOM_LABEL = "Custom page";

  // Octicon "star-fill" (16px) - visually distinct from the "My page"
  // person icon it sits next to, and reads as "custom/special" page.
  var CUSTOM_ICON_SVG =
    '<svg aria-hidden="true" data-component="Octicon" height="16" viewBox="0 0 16 16" ' +
    'version="1.1" width="16" data-view-component="true" class="octicon octicon-star-fill">' +
    '<path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25"></path>' +
    "</svg>";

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

    // Keep the original "My page" href as a plain-navigation fallback
    // (used if JS fails, or the user ctrl/cmd/middle-clicks to open in a
    // new tab) - the normal left-click is intercepted below to render the
    // report in place instead, as a native-feeling page.
    var newLink = newLi.querySelector("a") || newLi;
    newLink.removeAttribute("id");
    newLink.addEventListener("click", function (ev) {
      if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) {
        return;
      }
      ev.preventDefault();
      if (window.__opCustomPage && window.__opCustomPage.render) {
        window.__opCustomPage.render();
      }
    });

    var labelEl = newLink.querySelector(".ActionListItem-label") || newLink;
    labelEl.textContent = CUSTOM_LABEL;

    var iconContainer = newLink.querySelector(".ActionListItem-visual");
    if (iconContainer) {
      iconContainer.innerHTML = CUSTOM_ICON_SVG;
    }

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
      var parentLi = link.closest("li");
      if (!parentLi) {
        return;
      }
      processedLinks.add(link);

      var built = buildClone(link);
      if (built) {
        built.parentLi.parentNode.insertBefore(built.newLi, built.parentLi.nextSibling);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", addButtons);
  addButtons();

  // OpenProject's user menu is rendered async (Angular/Primer dialog), so
  // keep watching until it shows up. Stop after a while on pages where it
  // never appears, to avoid an indefinitely-running observer.
  var stopAt = Date.now() + 60000;
  var observer = new MutationObserver(function () {
    if (Date.now() > stopAt) {
      observer.disconnect();
      return;
    }
    addButtons();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
