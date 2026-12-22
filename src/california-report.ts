import type { CaliforniaVenue } from "./california-filters.ts";
import type { CaliforniaReport, CaliforniaSection } from "./california.ts";

const DIVIDER = "══════════════════════════════════════════";
const NEW_VENUES_NOTE =
  "Source: California ABC. On-premise only: restaurants, bars, nightclubs, hotels, brewpubs and entertainment venues. Caterer, minibar and portable-bar add-ons are folded into the main row. Stores, gas stations, wholesalers, wineries/breweries and one-day event licenses are left out.";
const OWNERSHIP_NOTE = "Person-to-person and stock transfers: same venue types, new owner. Escrow company is the closing contact.";
const ISSUED_NOTE = "Licenses ABC issued for the same venue types. ABC publishes no phone numbers.";
const CLOSINGS_NOTE = "Venue licenses that went from ACTIVE to surrendered, cancelled or revoked: the space may soon have a new operator.";

type Column = { label: string; value: (row: CaliforniaVenue) => string; link?: boolean };

const typeColumn: Column = { label: "License type", value: (row) => `${row.licenseType} – ${row.licenseTypeLabel}` };
const tradeColumn: Column = { label: "Trade name", value: (row) => row.tradeName };
const actionColumn: Column = { label: "Action", value: (row) => row.actionLabel };
const statusColumn: Column = { label: "Status", value: (row) => row.status };
const addressColumn: Column = { label: "Address", value: (row) => row.address };
const countyColumn: Column = { label: "County", value: (row) => row.county };
const mailingColumn: Column = { label: "Mailing address", value: (row) => row.mailingAddress };
const hotelColumn: Column = { label: "Hotel", value: (row) => (row.hotel ? "Yes" : "No") };
const addOnsColumn: Column = { label: "Add-ons", value: (row) => row.addOns.join(", ") };
const linkColumn: Column = { label: "ABC link", value: (row) => row.link, link: true };

const NEW_VENUE_COLUMNS: Column[] = [
  tradeColumn,
  typeColumn,
  actionColumn,
  statusColumn,
  { label: "Submitted", value: (row) => row.reportDate },
  { label: "Owner", value: (row) => row.owner },
  addressColumn,
  countyColumn,
  mailingColumn,
  hotelColumn,
  addOnsColumn,
  linkColumn,
];

const OWNERSHIP_COLUMNS: Column[] = [
  tradeColumn,
  typeColumn,
  actionColumn,
  statusColumn,
  { label: "Submitted", value: (row) => row.reportDate },
  { label: "New owner", value: (row) => row.owner },
  addressColumn,
  countyColumn,
  { label: "Escrow company", value: (row) => row.escrow },
  mailingColumn,
  hotelColumn,
  linkColumn,
];

const ISSUED_COLUMNS: Column[] = [
  tradeColumn,
  typeColumn,
  actionColumn,
  statusColumn,
  { label: "Issued", value: (row) => row.reportDate },
  { label: "Owner", value: (row) => row.owner },
  addressColumn,
  countyColumn,
  { label: "Phone", value: () => "" },
  hotelColumn,
  addOnsColumn,
  linkColumn,
];

const CLOSING_COLUMNS: Column[] = [
  tradeColumn,
  typeColumn,
  { label: "Status change", value: (row) => [row.statusFrom, row.statusTo].filter(Boolean).join(" → ") },
  { label: "Owner", value: (row) => row.owner },
  addressColumn,
  countyColumn,
  { label: "Transfer from/to", value: (row) => row.transfer },
  linkColumn,
];

type Subsection = {
  title: string;
  section: CaliforniaSection;
  note: string;
  columns: Column[];
};

function subsections(report: CaliforniaReport): Subsection[] {
  const range = dateRange(report.dates);
  return [
    {
      title: `New applications · new venues · taken ${range} · ${count(report.newVenues, "applications")}`,
      section: report.newVenues,
      note: NEW_VENUES_NOTE,
      columns: NEW_VENUE_COLUMNS,
    },
    {
      title: `New applications · ownership changes · taken ${range} · ${count(report.ownershipChanges, "applications")}`,
      section: report.ownershipChanges,
      note: OWNERSHIP_NOTE,
      columns: OWNERSHIP_COLUMNS,
    },
    {
      title: `Issued licenses · issued ${range} · ${count(report.issued, "licenses")}`,
      section: report.issued,
      note: ISSUED_NOTE,
      columns: ISSUED_COLUMNS,
    },
    {
      title: `Closing or surrendered licenses · ${range} · ${count(report.closings, "")}`,
      section: report.closings,
      note: CLOSINGS_NOTE,
      columns: CLOSING_COLUMNS,
    },
  ];
}

export function renderCaliforniaText(report: CaliforniaReport): string {
  const lines = [DIVIDER, "California liquor licenses", displayRange(report.dates), DIVIDER, ""];
  for (const part of subsections(report)) {
    lines.push(part.title, part.note, "");
    const empty = emptyMessage(part.section);
    if (empty) {
      lines.push(empty, "");
      continue;
    }
    for (const row of part.section.rows) {
      for (const column of part.columns) {
        lines.push(column === tradeColumn ? cell(column, row) : `${column.label}: ${cell(column, row)}`);
      }
      lines.push("");
    }
    if (part.section.error) lines.push(`Some dates unavailable: ${part.section.error}`, "");
  }
  return lines.join("\n");
}

export function renderCaliforniaHtml(report: CaliforniaReport): string {
  const parts = subsections(report).map((part) => {
    const empty = emptyMessage(part.section);
    const body = empty
      ? `<p>${escapeHtml(empty)}</p>`
      : `${table(part.columns, part.section.rows)}${
          part.section.error
            ? `<p style="color:#a00;">Some dates unavailable: ${escapeHtml(part.section.error)}</p>`
            : ""
        }`;
    return `
      <h2 style="margin:28px 0 8px;font-size:18px;">${escapeHtml(part.title)}</h2>
      <p style="margin:0 0 16px;color:#555;">${escapeHtml(part.note)}</p>
      ${body}`;
  });
  return `
      <hr style="border:none;border-top:1px solid #ddd;margin:32px 0;" />
      <h1 style="margin:0;font-size:24px;">California liquor licenses</h1>
      <p style="margin:8px 0 0;color:#555;">${escapeHtml(displayRange(report.dates))}</p>${parts.join("")}`;
}

function emptyMessage(section: CaliforniaSection): string | null {
  if (section.rows.length > 0) return null;
  if (section.error) return `Source unavailable today: ${section.error}`;
  if (section.noReport) return "No report: weekend/holiday";
  return "No new records.";
}

function count(section: CaliforniaSection, noun: string): string {
  if (section.error && section.rows.length === 0) return "unavailable";
  return noun ? `${section.rows.length} ${noun}` : String(section.rows.length);
}

function cell(column: Column, row: CaliforniaVenue): string {
  return column.value(row) || "—";
}

function table(columns: Column[], rows: CaliforniaVenue[]): string {
  const td = `style="padding:6px;border-bottom:1px solid #eee;vertical-align:top;"`;
  const body = rows
    .map(
      (row) =>
        `<tr>${columns
          .map((column) => {
            const value = cell(column, row);
            const content =
              column.link && value !== "—"
                ? `<a href="${escapeHtml(value)}">View</a>`
                : escapeHtml(value);
            return `<td ${td}>${content}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("");
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead><tr>${columns.map((column) => `<th style="text-align:left;border-bottom:1px solid #ccc;padding:6px;vertical-align:top;">${escapeHtml(column.label)}</th>`).join("")}</tr></thead>
    <tbody>${body}</tbody>
  </table>`;
}

function dateRange(dates: string[]): string {
  const first = dates[0] ?? "";
  const last = dates.at(-1) ?? "";
  return first === last ? last : `${first} to ${last}`;
}

function displayRange(dates: string[]): string {
  const first = dates[0] ?? "";
  const last = dates.at(-1) ?? "";
  return first === last ? displayDate(last) : `${displayDate(first)} to ${displayDate(last)}`;
}

function displayDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  return `${months[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
