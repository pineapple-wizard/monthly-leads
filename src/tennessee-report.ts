import type { BeerPermit } from "./tennessee-beer.ts";
import type { TabcLicense } from "./tennessee-tabc.ts";
import type { TennesseeReport, TennesseeSection } from "./tennessee.ts";

export function renderTennesseeText(report: TennesseeReport): string {
  const y = report.yesterday;
  const lines = [
    "══════════════════════════════════════════",
    "Tennessee liquor & beer permits",
    displayDate(y),
    "══════════════════════════════════════════",
    "",
    heading(
      "Statewide liquor-by-the-drink licenses issued",
      y,
      report.liquor,
      "licenses",
      "dated",
    ),
    "Source: Tennessee ABC. On-premise only: restaurants, bars, hotels, clubs, wine bars and special venues. Caterer add-ons are folded into the main row. Package stores, groceries, gas stations and one-day event permits are not included.",
    "",
  ];
  pushLiquor(lines, report.liquor);
  lines.push(
    "",
    heading(
      "Nashville beer permit applications (pending)",
      "since previous run",
      report.beerPending,
      "applications",
      "label",
    ),
    "Source: Metro Nashville Beer Permit Board. On-premise permits only. To-go-only stores, gas stations, wholesalers and special-event permits are left out.",
    "",
  );
  pushBeer(lines, report.beerPending, "pending");
  lines.push(
    "",
    heading("Nashville beer permits issued", "since previous run", report.beerIssued, "permits", "label"),
    "",
  );
  pushBeer(lines, report.beerIssued, "issued");
  return lines.join("\n");
}

export function renderTennesseeHtml(report: TennesseeReport): string {
  const y = report.yesterday;
  return `
      <hr style="border:none;border-top:1px solid #ddd;margin:32px 0;" />
      <h1 style="margin:0;font-size:24px;">Tennessee liquor &amp; beer permits</h1>
      <p style="margin:8px 0 0;color:#555;">${escapeHtml(displayDate(y))}</p>
      <h2 style="margin:28px 0 8px;font-size:18px;">${escapeHtml(heading("Statewide liquor-by-the-drink licenses issued", y, report.liquor, "licenses", "dated"))}</h2>
      <p style="margin:0 0 16px;color:#555;">Source: Tennessee ABC. On-premise only: restaurants, bars, hotels, clubs, wine bars and special venues. Caterer add-ons are folded into the main row.</p>
      ${liquorTable(report.liquor)}
      <h2 style="margin:28px 0 8px;font-size:18px;">${escapeHtml(heading("Nashville beer permit applications (pending)", "since previous run", report.beerPending, "applications", "label"))}</h2>
      <p style="margin:0 0 16px;color:#555;">Source: Metro Nashville Beer Permit Board. On-premise permits only.</p>
      ${beerTable(report.beerPending, "pending")}
      <h2 style="margin:28px 0 8px;font-size:18px;">${escapeHtml(heading("Nashville beer permits issued", "since previous run", report.beerIssued, "permits", "label"))}</h2>
      ${beerTable(report.beerIssued, "issued")}`;
}

function heading(
  title: string,
  when: string,
  section: TennesseeSection<unknown>,
  noun: string,
  mode: "dated" | "label",
): string {
  if (section.error) return `${title} · unavailable`;
  const count = section.rows.length;
  const middle = mode === "dated" ? when : when;
  return `${title} · ${middle} · ${count} ${noun}`;
}

function pushLiquor(lines: string[], section: TennesseeSection<TabcLicense>): void {
  if (section.error) {
    lines.push(`Source unavailable today: ${section.error}`, "");
    return;
  }
  if (section.rows.length === 0) {
    lines.push("No new records.", "");
    return;
  }
  for (const row of section.rows) {
    lines.push(
      row.tradeName,
      `License type: ${row.licenseSubType} (Liquor by the Drink)`,
      `Issue date: ${row.issueDate}`,
      `Status: ${row.licenseStatus}`,
      `Owner (business): ${row.businessName || "—"}`,
      `Address: ${[row.address, row.city, "TN"].filter(Boolean).join(", ")}`,
      `County: ${row.county || "—"}`,
      `Hotel: ${yesNo(row.hotel)}`,
      `Caterer: ${yesNo(row.caterer)}`,
      `Ownership change?: ${row.ownershipChange}`,
      "",
    );
  }
}

function pushBeer(lines: string[], section: TennesseeSection<BeerPermit>, kind: "pending" | "issued"): void {
  if (section.error) {
    lines.push(`Source unavailable today: ${section.error}`, "");
    return;
  }
  if (section.rows.length === 0) {
    lines.push("No new records.", "");
    return;
  }
  for (const row of section.rows) {
    lines.push(
      row.businessName,
      `Permit type: ${row.permitSubtypeDescription || row.permitSubType}`,
      kind === "pending" ? `Status: Pending` : `Date issued: ${row.dateIssued || "—"}`,
    );
    if (kind === "pending") lines.push(`Date entered: ${row.dateEntered || "—"}`);
    lines.push(
      `Owner: ${row.businessOwner || "—"}`,
      `Address: ${[row.address, row.zip].filter(Boolean).join(", ")}`,
      `Council district: ${row.councilDist || "—"}`,
      `Hotel: ${yesNo(row.hotel)}`,
      `Ownership change?: ${row.ownershipChange}`,
      "",
    );
  }
}

function liquorTable(section: TennesseeSection<TabcLicense>): string {
  if (section.error) return `<p>Source unavailable today: ${escapeHtml(section.error)}</p>`;
  if (section.rows.length === 0) return `<p>No new records.</p>`;
  const headers = [
    "Trade name",
    "License type",
    "Issue date",
    "Status",
    "Owner (business)",
    "Address",
    "County",
    "Hotel",
    "Caterer",
    "Ownership change?",
  ];
  const body = section.rows
    .map(
      (row) => `<tr>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.tradeName)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(`${row.licenseSubType} (Liquor by the Drink)`)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.issueDate)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.licenseStatus)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.businessName || "—")}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml([row.address, row.city, "TN"].filter(Boolean).join(", "))}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.county || "—")}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${yesNo(row.hotel)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${yesNo(row.caterer)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.ownershipChange)}</td>
      </tr>`,
    )
    .join("");
  return table(headers, body);
}

function beerTable(section: TennesseeSection<BeerPermit>, kind: "pending" | "issued"): string {
  if (section.error) return `<p>Source unavailable today: ${escapeHtml(section.error)}</p>`;
  if (section.rows.length === 0) return `<p>No new records.</p>`;
  const headers =
    kind === "pending"
      ? [
          "Trade name",
          "Permit type",
          "Status",
          "Date entered",
          "Owner",
          "Address",
          "ZIP",
          "Council district",
          "Hotel",
          "Ownership change?",
        ]
      : [
          "Trade name",
          "Permit type",
          "Date issued",
          "Owner",
          "Address",
          "ZIP",
          "Council district",
          "Hotel",
          "Ownership change?",
        ];
  const body = section.rows
    .map((row) => {
      const commonStart = [
        escapeHtml(row.businessName),
        escapeHtml(row.permitSubtypeDescription || row.permitSubType),
      ];
      const middle =
        kind === "pending"
          ? [escapeHtml("Pending"), escapeHtml(row.dateEntered || "—")]
          : [escapeHtml(row.dateIssued || "—")];
      const rest = [
        escapeHtml(row.businessOwner || "—"),
        escapeHtml(row.address || "—"),
        escapeHtml(row.zip || "—"),
        escapeHtml(row.councilDist || "—"),
        yesNo(row.hotel),
        escapeHtml(row.ownershipChange),
      ];
      return `<tr>${[...commonStart, ...middle, ...rest]
        .map((cell) => `<td style="padding:6px;border-bottom:1px solid #eee;vertical-align:top;">${cell}</td>`)
        .join("")}</tr>`;
    })
    .join("");
  return table(headers, body);
}

function table(headers: string[], body: string): string {
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead><tr>${headers.map((label) => `<th style="text-align:left;border-bottom:1px solid #ccc;padding:6px;vertical-align:top;">${escapeHtml(label)}</th>`).join("")}</tr></thead>
    <tbody>${body}</tbody>
  </table>`;
}

function displayDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const month = months[Number(match[2]) - 1];
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

function yesNo(value: boolean): string {
  return value ? "Yes" : "No";
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
