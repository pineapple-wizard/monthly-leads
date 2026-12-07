import type { ChicagoInspection, ChicagoVenue } from "./chicago-filters.ts";
import type { ChicagoReport, ChicagoSection } from "./chicago.ts";

export function renderChicagoText(report: ChicagoReport): string {
  const y = report.window.yesterday;
  const lines = [
    "════════════════════════════════════════════",
    `CHICAGO business licenses — ${y}`,
    "Source: City of Chicago Data Portal (BACP Business Licenses r5kz-chrr, Business Owners ezma-pppn, CDPH Food Inspections 4ijn-s7e5)",
    "════════════════════════════════════════════",
    "",
    sectionHeading("1) Issued licenses", y, report.issued, "venues"),
    "On-premise only: taverns, restaurants with food prep/dining or liquor, entertainment venues (PPA), hotels/B&Bs. One row per venue; add-ons shown as Yes/No. Excluded: package goods, gas stations/convenience/grocery, wholesale/mobile food, shared kitchens, special-event/temporary licenses, renewals.",
    "",
  ];
  pushVenues(lines, report.issued, "issued");
  lines.push("", sectionHeading("2) New applications", y, report.applications, "venues"), "");
  pushVenues(lines, report.applications, "applications");
  lines.push("", sectionHeading("3) Pre-opening health inspections", y, report.inspections, "inspections"), "");
  pushInspections(lines, report.inspections);
  lines.push("", "────────────────────────────────────────────", `Record link: https://data.cityofchicago.org/resource/r5kz-chrr.json?id={id}.`, "");
  return lines.join("\n");
}

export function renderChicagoHtml(report: ChicagoReport): string {
  const y = report.window.yesterday;
  return `
      <hr style="border:none;border-top:1px solid #ddd;margin:32px 0;" />
      <h1 style="margin:0;font-size:24px;">CHICAGO business licenses — ${escapeHtml(y)}</h1>
      <p style="margin:8px 0 0;color:#555;">Source: City of Chicago Data Portal (BACP Business Licenses r5kz-chrr, Business Owners ezma-pppn, CDPH Food Inspections 4ijn-s7e5)</p>
      <h2 style="margin:28px 0 8px;font-size:18px;">${escapeHtml(sectionHeading("1) Issued licenses", y, report.issued, "venues"))}</h2>
      <p style="margin:0 0 16px;color:#555;">On-premise only: taverns, restaurants with food prep/dining or liquor, entertainment venues (PPA), hotels/B&Bs. One row per venue; add-ons shown as Yes/No.</p>
      ${venueTable(report.issued, "issued")}
      <h2 style="margin:28px 0 8px;font-size:18px;">${escapeHtml(sectionHeading("2) New applications", y, report.applications, "venues"))}</h2>
      ${venueTable(report.applications, "applications")}
      <h2 style="margin:28px 0 8px;font-size:18px;">${escapeHtml(sectionHeading("3) Pre-opening health inspections", y, report.inspections, "inspections"))}</h2>
      ${inspectionTable(report.inspections)}
      <p style="margin:24px 0 0;color:#555;font-size:13px;">Record link: https://data.cityofchicago.org/resource/r5kz-chrr.json?id={id}</p>`;
}

function sectionHeading(
  label: string,
  y: string,
  section: ChicagoSection<unknown>,
  noun: string,
): string {
  if (section.error) return `${label} · ${y} · unavailable`;
  const count = section.rows.length;
  return `${label} · ${dateVerb(label)} ${y} · ${count} ${noun}`;
}

function dateVerb(label: string): string {
  if (label.includes("Issued")) return "issued";
  if (label.includes("applications")) return "created";
  return "inspected";
}

function pushVenues(lines: string[], section: ChicagoSection<ChicagoVenue>, kind: "issued" | "applications"): void {
  if (section.error) {
    lines.push(`⚠ Business Licenses unavailable — will be retried tomorrow (7-day lookback covers the gap).`, section.error, "");
    return;
  }
  if (section.rows.length === 0) {
    lines.push(`No new Chicago ${kind === "issued" ? "issued" : "application"} records for this date.`, "");
  } else {
    for (const venue of section.rows) lines.push(...venueLines(venue, kind), "");
  }
  if (section.lateArrivals.length > 0) {
    lines.push("Late arrivals:", "");
    for (const venue of section.lateArrivals) {
      lines.push(
        `${venue.tradeName} — ${kind === "issued" ? `issued ${venue.issued}` : `created ${venue.appCreated}`}`,
        ...venueLines(venue, kind).slice(1),
        "",
      );
    }
  }
}

function venueLines(venue: ChicagoVenue, kind: "issued" | "applications"): string[] {
  const lines = [
    venue.tradeName,
    `Legal name: ${venue.legalName}`,
    `Primary license: ${venue.primaryLicense}`,
    `Application type: ${venue.applicationTypeLabel}`,
  ];
  if (kind === "issued") {
    lines.push(`Status: ${venue.statusLabel}`, `Issued: ${venue.issued}`, `App created: ${venue.appCreated || "—"}`);
  } else {
    lines.push(
      `Conditional approval: ${venue.conditionalApproval}`,
      `App created: ${venue.appCreated}`,
      `Payment date: ${venue.paymentDate || "—"}`,
    );
  }
  lines.push(
    `Owner(s): ${venue.owners.join("; ") || "—"}`,
    `Address: ${[venue.address, venue.zipCode].filter(Boolean).join(", ")}`,
    `Ward / Community area: ${[venue.ward, venue.communityAreaName].filter(Boolean).join(" / ") || "—"}`,
    `Liquor on premises: ${yesNo(venue.flags.liquorOnPremises)}`,
    `Outdoor patio: ${yesNo(venue.flags.outdoorPatio)}`,
    `Late hour: ${yesNo(venue.flags.lateHour)}`,
    `Music & dance: ${yesNo(venue.flags.musicAndDance)}`,
    `PPA: ${yesNo(venue.flags.publicPlaceOfAmusement)}`,
    `Ownership change: ${venue.ownershipChange}`,
  );
  if (venue.alsoNewApplication) lines.push("Also new application: Yes");
  if (venue.previouslyPendingOn) lines.push(`Previously reported as pending on ${venue.previouslyPendingOn}`);
  lines.push(`Record: https://data.cityofchicago.org/resource/r5kz-chrr.json?id=${encodeURIComponent(venue.recordId)}`);
  return lines;
}

function pushInspections(lines: string[], section: ChicagoSection<ChicagoInspection>): void {
  if (section.error) {
    lines.push(`⚠ Food Inspections unavailable — will be retried tomorrow (7-day lookback covers the gap).`, section.error, "");
    return;
  }
  if (section.rows.length === 0) {
    lines.push("No new Chicago inspection records for this date.", "");
  } else {
    for (const row of section.rows) lines.push(...inspectionLines(row), "");
  }
  if (section.lateArrivals.length > 0) {
    lines.push("Late arrivals:", "");
    for (const row of section.lateArrivals) lines.push(...inspectionLines(row), "");
  }
}

function inspectionLines(row: ChicagoInspection): string[] {
  return [
    row.tradeName,
    `Facility type: ${row.facilityType}`,
    `Inspection type: ${row.inspectionType}`,
    `Result: ${row.result}`,
    `Inspected: ${row.inspectionDate}`,
    `Address: ${[row.address, row.zip].filter(Boolean).join(", ")}`,
    `License #: ${row.licenseNumber || "—"}`,
    `Owner(s): ${row.owners.join("; ") || "—"}`,
  ];
}

function venueTable(section: ChicagoSection<ChicagoVenue>, kind: "issued" | "applications"): string {
  if (section.error) {
    return `<p>⚠ Business Licenses unavailable — will be retried tomorrow (7-day lookback covers the gap).</p><p>${escapeHtml(section.error)}</p>`;
  }
  if (section.rows.length === 0) {
    return `<p>No new Chicago ${kind === "issued" ? "issued" : "application"} records for this date.</p>${lateVenueHtml(section.lateArrivals, kind)}`;
  }
  const headers =
    kind === "issued"
      ? [
          "Trade name",
          "Legal name",
          "Primary license",
          "Application type",
          "Status",
          "Issued",
          "App created",
          "Owner(s)",
          "Address, ZIP",
          "Ward / Community area",
          "Liquor",
          "Patio",
          "Late hour",
          "Music",
          "PPA",
          "Ownership change",
          "Link",
        ]
      : [
          "Trade name",
          "Legal name",
          "Primary license",
          "Application type",
          "Conditional approval",
          "App created",
          "Payment date",
          "Owner(s)",
          "Address, ZIP",
          "Ward / Community area",
          "Liquor",
          "Patio",
          "Late hour",
          "Music",
          "PPA",
          "Ownership change",
          "Link",
        ];
  const body = section.rows.map((venue) => venueRow(venue, kind)).join("");
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead><tr>${headers.map(th).join("")}</tr></thead>
    <tbody>${body}</tbody>
  </table>${lateVenueHtml(section.lateArrivals, kind)}`;
}

function venueRow(venue: ChicagoVenue, kind: "issued" | "applications"): string {
  const link = `<a href="https://data.cityofchicago.org/resource/r5kz-chrr.json?id=${encodeURIComponent(venue.recordId)}">record</a>`;
  const notes = [
    venue.alsoNewApplication ? "Also new application" : "",
    venue.previouslyPendingOn ? `Previously pending ${venue.previouslyPendingOn}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  const common = [
    escapeHtml(venue.tradeName) + (notes ? `<br><span style="color:#555;">${escapeHtml(notes)}</span>` : ""),
    escapeHtml(venue.legalName),
    escapeHtml(venue.primaryLicense),
    escapeHtml(venue.applicationTypeLabel),
  ];
  const middle =
    kind === "issued"
      ? [escapeHtml(venue.statusLabel), escapeHtml(venue.issued), escapeHtml(venue.appCreated || "—")]
      : [
          escapeHtml(venue.conditionalApproval),
          escapeHtml(venue.appCreated),
          escapeHtml(venue.paymentDate || "—"),
        ];
  const rest = [
    escapeHtml(venue.owners.join("; ") || "—"),
    escapeHtml([venue.address, venue.zipCode].filter(Boolean).join(", ")),
    escapeHtml([venue.ward, venue.communityAreaName].filter(Boolean).join(" / ") || "—"),
    yesNo(venue.flags.liquorOnPremises),
    yesNo(venue.flags.outdoorPatio),
    yesNo(venue.flags.lateHour),
    yesNo(venue.flags.musicAndDance),
    yesNo(venue.flags.publicPlaceOfAmusement),
    escapeHtml(venue.ownershipChange),
    link,
  ];
  return `<tr>${[...common, ...middle, ...rest].map((cell) => `<td style="padding:6px;border-bottom:1px solid #eee;vertical-align:top;">${cell}</td>`).join("")}</tr>`;
}

function lateVenueHtml(rows: ChicagoVenue[], kind: "issued" | "applications"): string {
  if (rows.length === 0) return "";
  return `<p style="margin:16px 0 8px;"><strong>Late arrivals</strong></p>
    <ul>${rows
      .map(
        (venue) =>
          `<li>${escapeHtml(venue.tradeName)} — ${kind === "issued" ? `issued ${escapeHtml(venue.issued)}` : `created ${escapeHtml(venue.appCreated)}`}</li>`,
      )
      .join("")}</ul>`;
}

function inspectionTable(section: ChicagoSection<ChicagoInspection>): string {
  if (section.error) {
    return `<p>⚠ Food Inspections unavailable — will be retried tomorrow (7-day lookback covers the gap).</p><p>${escapeHtml(section.error)}</p>`;
  }
  if (section.rows.length === 0) {
    return `<p>No new Chicago inspection records for this date.</p>${lateInspectionHtml(section.lateArrivals)}`;
  }
  const headers = ["Trade name", "Facility type", "Inspection type", "Result", "Inspected", "Address, ZIP", "License #", "Owner(s)"];
  const body = section.rows
    .map(
      (row) => `<tr>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.tradeName)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.facilityType)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.inspectionType)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.result)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.inspectionDate)}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml([row.address, row.zip].filter(Boolean).join(", "))}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.licenseNumber || "—")}</td>
        <td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(row.owners.join("; ") || "—")}</td>
      </tr>`,
    )
    .join("");
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead><tr>${headers.map(th).join("")}</tr></thead>
    <tbody>${body}</tbody>
  </table>${lateInspectionHtml(section.lateArrivals)}`;
}

function lateInspectionHtml(rows: ChicagoInspection[]): string {
  if (rows.length === 0) return "";
  return `<p style="margin:16px 0 8px;"><strong>Late arrivals</strong></p>
    <ul>${rows.map((row) => `<li>${escapeHtml(row.tradeName)} — inspected ${escapeHtml(row.inspectionDate)}</li>`).join("")}</ul>`;
}

function th(label: string): string {
  return `<th style="text-align:left;border-bottom:1px solid #ccc;padding:6px;vertical-align:top;">${escapeHtml(label)}</th>`;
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
