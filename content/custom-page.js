/**
 * Renders the hours-by-project report directly inside OpenProject's own
 * page chrome (header/sidebar stay, only the content area is replaced),
 * reusing OpenProject's own CSS classes (Primer PageHeader/Button, the
 * classic "generic-table") so it reads as a native page instead of an
 * extension popup/tab.
 *
 * Runs as a content script, so fetches are same-origin (relative URLs,
 * credentials: "same-origin") - no cross-origin dance needed here, unlike
 * report.js (which still exists for direct/manual use, but is no longer
 * linked from the injected menu item).
 */
(function () {
  "use strict";

  var MONTH_NAMES = [
    "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
    "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"
  ];

  var lastTotals = null;
  var lastDescriptions = null;
  var lastMonthLabel = "";
  var lastUsername = "";
  var pyodideBridgeReady = null;
  var pendingPyodideRequests = {};
  var pyodideRequestCounter = 0;

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || data.type !== "op-custom-page-build-html-result") {
      return;
    }
    var pending = pendingPyodideRequests[data.requestId];
    if (!pending) {
      return;
    }
    delete pendingPyodideRequests[data.requestId];
    if (data.error) {
      pending.reject(new Error(data.error));
    } else {
      pending.resolve(data.html);
    }
  });

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "class") node.className = attrs[key];
      else if (key === "text") node.textContent = attrs[key];
      else node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) { node.appendChild(child); });
    return node;
  }

  function findContentContainer() {
    return document.querySelector("#content-body") || document.querySelector("#content");
  }

  function daysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  // Duration comes back as an ISO 8601 duration, e.g. "PT8H" or "PT2H30M".
  function parseIsoHours(iso) {
    if (!iso) return 0;
    var m = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?$/.exec(iso);
    if (!m) return 0;
    var hours = m[1] ? parseFloat(m[1]) : 0;
    var minutes = m[2] ? parseFloat(m[2]) : 0;
    return hours + minutes / 60;
  }

  function formatHours(value) {
    return (Math.round(value * 100) / 100).toString().replace(".", ",");
  }

  function fetchJson(url) {
    return fetch(url, { headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) { throw new Error("HTTP " + r.status); }
        return r.json();
      });
  }

  // OpenProject collections are paginated; "offset" here is the 1-based
  // page number, not a row offset.
  function fetchAllTimeEntries(filters) {
    var pageSize = 200;
    var maxPages = 25; // safety cap: 5000 entries, far beyond one user/month
    var all = [];

    function fetchPage(page) {
      var url = "/api/v3/time_entries?filters=" + encodeURIComponent(JSON.stringify(filters)) +
        "&pageSize=" + pageSize + "&offset=" + page;
      return fetchJson(url).then(function (data) {
        var elements = (data._embedded && data._embedded.elements) || [];
        all = all.concat(elements);
        var total = typeof data.total === "number" ? data.total : all.length;
        if (elements.length > 0 && all.length < total && page < maxPages) {
          return fetchPage(page + 1);
        }
        return all;
      });
    }

    return fetchPage(1);
  }

  // Time entries only embed the project's name/href, not its description -
  // that needs a separate call per project, fetched once per unique project.
  function fetchProjectDescriptions(entries) {
    var hrefByName = {};
    entries.forEach(function (entry) {
      var projectLink = entry._links && entry._links.project;
      if (projectLink && projectLink.href && projectLink.title && !(projectLink.title in hrefByName)) {
        hrefByName[projectLink.title] = projectLink.href;
      }
    });

    var names = Object.keys(hrefByName);
    return Promise.all(
      names.map(function (name) {
        return fetchJson(hrefByName[name])
          .then(function (data) {
            var raw = data && data.description && data.description.raw;
            return [name, (raw || "").trim()];
          })
          .catch(function () { return [name, ""]; });
      })
    ).then(function (pairs) {
      var descriptions = {};
      pairs.forEach(function (pair) { descriptions[pair[0]] = pair[1]; });
      return descriptions;
    });
  }

  function renderTable(output, entries, monthLabel, descriptions) {
    var totals = {};
    entries.forEach(function (entry) {
      var project = (entry._links && entry._links.project && entry._links.project.title) || "(senza progetto)";
      totals[project] = (totals[project] || 0) + parseIsoHours(entry.hours);
    });

    lastTotals = totals;
    lastDescriptions = descriptions || {};
    lastMonthLabel = monthLabel;

    output.innerHTML = "";

    var projectNames = Object.keys(totals).sort(function (a, b) { return a.localeCompare(b); });

    if (projectNames.length === 0) {
      output.appendChild(el("p", { text: "Nessuna ora registrata in " + monthLabel + "." }));
      return;
    }

    var thead = el("thead", {}, [
      el("tr", {}, [
        el("th", { text: "Progetto" }),
        el("th", { text: "Descrizione" }),
        el("th", { text: "Ore" })
      ])
    ]);

    var tbody = document.createElement("tbody");
    var grandTotal = 0;
    projectNames.forEach(function (name) {
      var hours = totals[name];
      grandTotal += hours;
      tbody.appendChild(el("tr", {}, [
        el("td", { text: name }),
        el("td", { text: lastDescriptions[name] || "" }),
        el("td", { text: formatHours(hours) })
      ]));
    });
    tbody.appendChild(el("tr", { class: "total-row" }, [
      el("td", { text: "Totale " + monthLabel }),
      el("td", {}),
      el("td", { text: formatHours(grandTotal) })
    ]));

    output.appendChild(el("table", { class: "generic-table" }, [thead, tbody]));
  }

  function generate(root) {
    var statusEl = root.querySelector(".op-custom-page-status");
    var output = root.querySelector(".op-custom-page-output");
    var monthSel = root.querySelector(".op-custom-page-month");
    var yearSel = root.querySelector(".op-custom-page-year");
    var downloadBtn = root.querySelector(".op-custom-page-download");

    var month = parseInt(monthSel.value, 10);
    var year = parseInt(yearSel.value, 10);
    var monthLabel = MONTH_NAMES[month - 1] + " " + year;

    var fromDate = year + "-" + pad2(month) + "-01";
    var toDate = year + "-" + pad2(month) + "-" + pad2(daysInMonth(year, month));

    var filters = [
      { spentOn: { operator: "<>d", values: [fromDate, toDate] } },
      { user: { operator: "=", values: ["me"] } }
    ];

    statusEl.className = "op-custom-page-status";
    statusEl.textContent = "Caricamento...";
    output.innerHTML = "";
    downloadBtn.disabled = true;

    fetchAllTimeEntries(filters)
      .then(function (entries) {
        statusEl.textContent = "Recupero descrizioni progetti...";
        return fetchProjectDescriptions(entries).then(function (descriptions) {
          statusEl.textContent = "";
          renderTable(output, entries, monthLabel, descriptions);
          downloadBtn.disabled = false;
        });
      })
      .catch(function (err) {
        statusEl.className = "op-custom-page-status error";
        statusEl.textContent = "Errore nel caricamento delle ore: " + err.message;
      });
  }

  // Pyodide needs eval()/WebAssembly instantiation, which Firefox blocks
  // for a content script when the *host page's* CSP disallows
  // 'unsafe-eval' (OpenProject's does) - isolated-world eval is not exempt
  // there. So Pyodide runs in report/pyodide-worker.html instead, a hidden
  // iframe pointing at this extension's own origin (governed by our own
  // extension_pages CSP, which allows 'wasm-unsafe-eval'), reached via
  // postMessage. See CLAUDE.md.
  function getPyodideBridge() {
    if (!pyodideBridgeReady) {
      pyodideBridgeReady = new Promise(function (resolve) {
        var iframe = document.createElement("iframe");
        iframe.style.display = "none";
        iframe.src = chrome.runtime.getURL("report/pyodide-worker.html");
        iframe.addEventListener("load", function () { resolve(iframe); });
        document.documentElement.appendChild(iframe);
      });
    }
    return pyodideBridgeReady;
  }

  function buildHtmlViaPyodide(payload) {
    return getPyodideBridge().then(function (iframe) {
      return new Promise(function (resolve, reject) {
        var requestId = "req" + (++pyodideRequestCounter);
        pendingPyodideRequests[requestId] = { resolve: resolve, reject: reject };
        iframe.contentWindow.postMessage(
          { type: "op-custom-page-build-html", requestId: requestId, payload: payload },
          "*"
        );
      });
    });
  }

  function downloadHtmlViaPython(root) {
    var status = root.querySelector(".op-custom-page-download-status");
    var downloadBtn = root.querySelector(".op-custom-page-download");

    if (!lastTotals) {
      status.className = "op-custom-page-status error";
      status.textContent = "Genera prima un report.";
      return;
    }

    downloadBtn.disabled = true;
    status.className = "op-custom-page-status";
    status.textContent = "Avvio Python (Pyodide, primo avvio puo' richiedere qualche secondo)...";

    status.textContent = "Generazione HTML in Python...";
    var payload = JSON.stringify({
      username: lastUsername,
      monthLabel: lastMonthLabel,
      totals: lastTotals,
      descriptions: lastDescriptions || {}
    });

    buildHtmlViaPyodide(payload)
      .then(function (html) {
        var blob = new Blob([html], { type: "text/html" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        var safeLabel = (lastMonthLabel || "openproject-report").toLowerCase().replace(/\s+/g, "-");
        a.href = url;
        a.download = "report-" + safeLabel + ".html";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        status.textContent = "Download avviato.";
      })
      .catch(function (err) {
        status.className = "op-custom-page-status error";
        status.textContent = "Errore Python: " + err.message;
      })
      .finally(function () {
        downloadBtn.disabled = false;
      });
  }

  function buildToolbar(root) {
    var now = new Date();
    var monthSel = el("select", { class: "op-custom-page-month form--select" });
    MONTH_NAMES.forEach(function (name, index) {
      var opt = el("option", { value: String(index + 1), text: name });
      if (index === now.getMonth()) opt.selected = true;
      monthSel.appendChild(opt);
    });

    var yearSel = el("select", { class: "op-custom-page-year form--select" });
    var currentYear = now.getFullYear();
    for (var y = currentYear + 1; y >= currentYear - 5; y--) {
      var opt = el("option", { value: String(y), text: String(y) });
      if (y === currentYear) opt.selected = true;
      yearSel.appendChild(opt);
    }

    var generateBtn = el("button", { class: "Button Button--primary Button--medium", type: "button", text: "Genera" });
    var downloadBtn = el("button", {
      class: "Button Button--medium op-custom-page-download",
      type: "button",
      text: "Scarica HTML (Python)",
      disabled: "disabled"
    });

    generateBtn.addEventListener("click", function () { generate(root); });
    downloadBtn.addEventListener("click", function () { downloadHtmlViaPython(root); });

    return el("div", { class: "op-custom-page-toolbar" }, [
      el("label", { text: "Mese:" }), monthSel,
      el("label", { text: "Anno:" }), yearSel,
      generateBtn, downloadBtn
    ]);
  }

  // content/inject.js only clones the avatar-dropdown "My page" link, not
  // the left sidebar's copy - so there's normally no sidebar clone to
  // toggle "selected" onto. This only does anything if that changes in the
  // future and a sidebar clone (data-name="custom_page") reappears;
  // otherwise it's a no-op and the sidebar's real "My page" keeps whatever
  // highlight state OpenProject itself gave it.
  function updateActiveMenuState() {
    var hasSidebarClone = !!document.querySelector(
      'li[data-name="custom_page"] a.my-page-menu-item'
    );
    if (!hasSidebarClone) {
      return;
    }
    document.querySelectorAll("a.my-page-menu-item").forEach(function (a) {
      var li = a.closest("li");
      var isCustomPageClone = !!(li && li.dataset && li.dataset.name === "custom_page");
      a.classList.toggle("selected", isCustomPageClone);
    });
  }

  function render() {
    var container = findContentContainer();
    if (!container) return;

    document.title = "Report mensile | OpenProject";
    updateActiveMenuState();

    container.innerHTML = "";

    container.appendChild(el("div", { class: "PageHeader PageHeader--noBreadcrumb" }, [
      el("div", { class: "PageHeader-titleBar" }, [
        el("h2", { class: "PageHeader-title PageHeader-title--medium", text: "Report mensile" })
      ])
    ]));

    var root = el("div", { class: "op-custom-page-body" });
    var subtitle = el("div", { class: "op-custom-page-subtitle" });
    var toolbar = buildToolbar(root);
    var status = el("div", { class: "op-custom-page-status" });
    var downloadStatus = el("div", { class: "op-custom-page-status op-custom-page-download-status" });
    var output = el("div", { class: "op-custom-page-output" });

    root.appendChild(subtitle);
    root.appendChild(toolbar);
    root.appendChild(status);
    root.appendChild(downloadStatus);
    root.appendChild(output);
    container.appendChild(root);

    fetchJson("/api/v3/users/me")
      .then(function (data) {
        lastUsername = data.name || data.login || "";
        subtitle.textContent = lastUsername ? "Report ore per " + lastUsername : "";
      })
      .catch(function () { subtitle.textContent = ""; });
  }

  // enabled-gate.js (loaded first, see manifest.json) resolves this from
  // chrome.storage.local. Redundant with inject.js's own check (which
  // decides whether the clickable clone exists at all, so render() would
  // never fire in practice) but cheap and keeps this file self-contained.
  window.__opExtEnabledPromise.then(function (enabled) {
    if (enabled) {
      window.__opCustomPage = { render: render };
    }
  });
})();
