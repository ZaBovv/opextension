(function () {
  "use strict";

  var toggle = document.getElementById("enabled-toggle");

  chrome.storage.local.get({ enabled: true }, function (data) {
    toggle.checked = !!data.enabled;
  });

  toggle.addEventListener("change", function () {
    chrome.storage.local.set({ enabled: toggle.checked });
  });
})();
