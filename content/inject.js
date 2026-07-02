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
  var LABEL_SUFFIX = " (custom)";

  function reportUrl() {
    var base = chrome.runtime.getURL("report/report.html");
    return base + "?origin=" + encodeURIComponent(window.location.origin);
  }

  function buildClone(link, index) {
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
    newLi.setAttribute(MARKER_ATTR, String(index));

    var newLink = newLi.querySelector("a") || newLi;
    newLink.removeAttribute("id");
    newLink.setAttribute("href", reportUrl());
    newLink.setAttribute("target", "_blank");
    newLink.setAttribute("rel", "noopener");

    var labelEl = newLink.querySelector(".ActionListItem-label") || newLink;
    var currentText = (labelEl.textContent || "").trim();
    labelEl.textContent = (currentText || "La mia pagina") + LABEL_SUFFIX;

    return { newLi: newLi, parentLi: parentLi };
  }

  function addButtons() {
    var links = document.querySelectorAll('a[href$="' + TARGET_HREF_SUFFIX + '"]');
    links.forEach(function (link, index) {
      var parentLi = link.closest("li");
      if (!parentLi) {
        return;
      }
      var already = parentLi.parentNode
        ? parentLi.parentNode.querySelector("[" + MARKER_ATTR + '="' + index + '"]')
        : null;
      if (already) {
        return;
      }

      var built = buildClone(link, index);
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
