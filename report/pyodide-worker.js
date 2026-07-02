/**
 * Runs inside report/pyodide-worker.html, an invisible iframe pointing at
 * this extension's own origin (chrome-extension://... / moz-extension://...).
 *
 * Pyodide needs eval()/WebAssembly instantiation. content/custom-page.js
 * runs as a content script inside the OpenProject page, and Firefox
 * enforces the *host page's* CSP even for isolated-world content-script
 * eval() calls - if OpenProject's own CSP disallows 'unsafe-eval' (common),
 * loading Pyodide directly from the content script fails with
 * "EvalError: call to eval() blocked by CSP". This worker page runs under
 * the extension's own declared CSP instead (manifest.json's
 * content_security_policy.extension_pages, which allows
 * 'wasm-unsafe-eval'), so it's unaffected by the host page's policy.
 *
 * content/custom-page.js talks to this worker via postMessage instead of
 * calling into it directly, since it's a separate (invisible) document.
 */
(function () {
  "use strict";

  var pyodideReadyPromise = loadPyodide({ indexURL: chrome.runtime.getURL("pyodide/") });

  window.addEventListener("message", function (event) {
    if (!event.data || event.data.type !== "op-custom-page-build-html") {
      return;
    }
    var requestId = event.data.requestId;
    var payload = event.data.payload;
    var source = event.source;
    var replyOrigin = event.origin;

    pyodideReadyPromise
      .then(function (pyodide) {
        return fetch(chrome.runtime.getURL("report/generate_report.py"))
          .then(function (r) { return r.text(); })
          .then(function (code) {
            pyodide.runPython(code);
            var buildHtml = pyodide.globals.get("build_html");
            try {
              return buildHtml(payload);
            } finally {
              buildHtml.destroy();
            }
          });
      })
      .then(function (html) {
        source.postMessage(
          { type: "op-custom-page-build-html-result", requestId: requestId, html: html },
          replyOrigin
        );
      })
      .catch(function (err) {
        source.postMessage(
          {
            type: "op-custom-page-build-html-result",
            requestId: requestId,
            error: String((err && err.message) || err)
          },
          replyOrigin
        );
      });
  });
})();
