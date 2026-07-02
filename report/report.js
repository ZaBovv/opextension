(function () {
  "use strict";

  var MONTH_NAMES = [
    "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
    "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"
  ];

  var ORIGIN = new URLSearchParams(window.location.search).get("origin");

  function apiUrl(path) {
    return ORIGIN + path;
  }

  function requireOrigin() {
    if (ORIGIN) {
      return true;
    }
    document.getElementById("report-status").className = "error";
    document.getElementById("report-status").textContent =
      "Impossibile determinare l'istanza OpenProject di origine. Apri questa pagina dal menu utente di OpenProject.";
    document.getElementById("generate-btn").disabled = true;
    return false;
  }

  function loadUser() {
    fetch(apiUrl("/api/v3/users/me"), {
      headers: { Accept: "application/json" },
      credentials: "include"
    })
      .then(function (r) {
        if (!r.ok) { throw new Error("HTTP " + r.status); }
        return r.json();
      })
      .then(function (data) {
        document.getElementById("username-output").textContent = data.name || data.login || "";
      })
      .catch(function () {
        document.getElementById("username-output").textContent = "";
      });
  }

  function populateSelectors() {
    var monthSelect = document.getElementById("month-select");
    var yearSelect = document.getElementById("year-select");
    var now = new Date();

    MONTH_NAMES.forEach(function (name, index) {
      var opt = document.createElement("option");
      opt.value = String(index + 1);
      opt.textContent = name;
      if (index === now.getMonth()) opt.selected = true;
      monthSelect.appendChild(opt);
    });

    var currentYear = now.getFullYear();
    for (var y = currentYear + 1; y >= currentYear - 5; y--) {
      var opt = document.createElement("option");
      opt.value = String(y);
      opt.textContent = String(y);
      if (y === currentYear) opt.selected = true;
      yearSelect.appendChild(opt);
    }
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

  // OpenProject collections are paginated; "offset" here is the 1-based
  // page number, not a row offset.
  function fetchAllTimeEntries(filters) {
    var pageSize = 200;
    var maxPages = 25; // safety cap: 5000 entries, far beyond one user/month
    var all = [];

    function fetchPage(page) {
      var url = apiUrl("/api/v3/time_entries") + "?filters=" + encodeURIComponent(JSON.stringify(filters)) +
        "&pageSize=" + pageSize + "&offset=" + page;
      return fetch(url, {
        headers: { Accept: "application/json" },
        credentials: "include"
      }).then(function (r) {
        if (!r.ok) { throw new Error("HTTP " + r.status); }
        return r.json();
      }).then(function (data) {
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

  function renderReport(entries, monthLabel) {
    var totals = {};
    entries.forEach(function (entry) {
      var project = (entry._links && entry._links.project && entry._links.project.title) || "(senza progetto)";
      totals[project] = (totals[project] || 0) + parseIsoHours(entry.hours);
    });

    var projectNames = Object.keys(totals).sort(function (a, b) {
      return a.localeCompare(b);
    });

    var output = document.getElementById("report-output");
    output.innerHTML = "";

    if (projectNames.length === 0) {
      var empty = document.createElement("p");
      empty.textContent = "Nessuna ora registrata in " + monthLabel + ".";
      output.appendChild(empty);
      return;
    }

    var table = document.createElement("table");
    var thead = document.createElement("thead");
    thead.innerHTML = "<tr><th>Progetto</th><th>Ore</th></tr>";
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    var grandTotal = 0;
    projectNames.forEach(function (name) {
      var row = document.createElement("tr");
      var hours = totals[name];
      grandTotal += hours;
      row.innerHTML = "<td></td><td></td>";
      row.children[0].textContent = name;
      row.children[1].textContent = formatHours(hours);
      tbody.appendChild(row);
    });

    var totalRow = document.createElement("tr");
    totalRow.className = "total-row";
    totalRow.innerHTML = "<td></td><td></td>";
    totalRow.children[0].textContent = "Totale " + monthLabel;
    totalRow.children[1].textContent = formatHours(grandTotal);
    tbody.appendChild(totalRow);

    table.appendChild(tbody);
    output.appendChild(table);
  }

  function generate() {
    if (!requireOrigin()) return;

    var status = document.getElementById("report-status");
    var output = document.getElementById("report-output");
    var month = parseInt(document.getElementById("month-select").value, 10);
    var year = parseInt(document.getElementById("year-select").value, 10);
    var monthLabel = MONTH_NAMES[month - 1] + " " + year;

    var fromDate = year + "-" + pad2(month) + "-01";
    var toDate = year + "-" + pad2(month) + "-" + pad2(daysInMonth(year, month));

    var filters = [
      { spentOn: { operator: "<>d", values: [fromDate, toDate] } },
      { user: { operator: "=", values: ["me"] } }
    ];

    status.className = "";
    status.textContent = "Caricamento...";
    output.innerHTML = "";

    fetchAllTimeEntries(filters)
      .then(function (entries) {
        status.textContent = "";
        renderReport(entries, monthLabel);
      })
      .catch(function (err) {
        status.className = "error";
        status.textContent = "Errore nel caricamento delle ore: " + err.message +
          " (verifica di essere loggato su " + ORIGIN + ")";
      });
  }

  requireOrigin();
  loadUser();
  populateSelectors();
  document.getElementById("generate-btn").addEventListener("click", generate);
})();
