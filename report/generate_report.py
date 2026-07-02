"""Runs inside Pyodide (Python compiled to WebAssembly), in-browser.

Takes the same project -> hours totals JS already fetched from OpenProject's
API and renders a standalone HTML report, entirely in Python. No local
Python installation needed on the machine - this file is executed by the
Pyodide runtime bundled inside the extension.
"""

import json
from html import escape


def build_html(payload_json: str) -> str:
    payload = json.loads(payload_json)
    username = payload.get("username", "")
    month_label = payload.get("monthLabel", "")
    totals = payload.get("totals", {})
    descriptions = payload.get("descriptions", {})

    def format_hours(value):
        return f"{round(value * 100) / 100:.2f}".replace(".", ",")

    rows = []
    grand_total = 0.0
    for project_name in sorted(totals.keys(), key=str.lower):
        hours = float(totals[project_name])
        grand_total += hours
        description = descriptions.get(project_name, "") or ""
        rows.append(
            "<tr><td>{name}</td><td>{description}</td><td>{hours}</td></tr>".format(
                name=escape(project_name),
                description=escape(description),
                hours=format_hours(hours),
            )
        )

    if rows:
        table_rows = "\n".join(rows)
        total_row = (
            '<tr class="total-row"><td>Totale {label}</td><td></td><td>{total}</td></tr>'
        ).format(label=escape(month_label), total=format_hours(grand_total))
        body = f"""<table>
<thead><tr><th>Progetto</th><th>Descrizione</th><th>Ore</th></tr></thead>
<tbody>
{table_rows}
{total_row}
</tbody>
</table>"""
    else:
        body = f"<p>Nessuna ora registrata in {escape(month_label)}.</p>"

    return f"""<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<title>Report ore - {escape(month_label)}</title>
<style>
body {{ background:#ffffff; margin:0; padding:24px; font-family:sans-serif; color:#222; }}
h1 {{ font-size:16px; }}
table {{ border-collapse:collapse; margin-top:16px; }}
th, td {{ border:1px solid #ccc; padding:6px 12px; text-align:left; }}
th {{ background:#f5f5f5; }}
td:nth-child(2) {{ max-width:420px; white-space:pre-wrap; word-break:break-word; }}
tr.total-row td {{ font-weight:bold; border-top:2px solid #888; }}
.meta {{ color:#666; font-size:12px; margin-top:24px; }}
</style>
</head>
<body>
<h1>{escape(username)} &mdash; {escape(month_label)}</h1>
{body}
<p class="meta">Generato in Python (Pyodide) dall'estensione OpenProject My Page Report.</p>
</body>
</html>
"""
