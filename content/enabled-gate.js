/**
 * Shared on/off switch, toggled from the extension popup (popup/popup.js)
 * and stored in chrome.storage.local under "enabled" (default: true).
 *
 * Loaded first (see manifest.json's content_scripts order) so
 * custom-page.js and inject.js can both await the same lookup instead of
 * each querying storage separately. Reading the toggle takes effect on the
 * next page load/refresh, not live on an already-open tab - simpler and
 * avoids having to unwind already-injected DOM changes on the fly.
 */
(function () {
  "use strict";

  window.__opExtEnabledPromise = new Promise(function (resolve) {
    try {
      chrome.storage.local.get({ enabled: true }, function (data) {
        resolve(!!data.enabled);
      });
    } catch (e) {
      resolve(true);
    }
  });
})();
