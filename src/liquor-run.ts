import { mkdir, writeFile } from "node:fs/promises";
import { californiaErrors, fetchCaliforniaReport } from "./california.ts";
import { fetchChicagoReport } from "./chicago.ts";
import { sendEmail } from "./email.ts";
import { loadEnvFile } from "./env.ts";
import { renderPermitHtml, renderPermitText } from "./liquor-report.ts";
import { fetchPermits, permitWindow } from "./liquor.ts";
import { licenseMonth, monthDays } from "./period.ts";
import { commitTennesseeStore, fetchTennesseeReport } from "./tennessee.ts";

loadEnvFile();

const month = parseMonth(process.argv.slice(2));
const noEmail = process.argv.includes("--no-email");
const period = licenseMonth(new Date(), month);
const window = permitWindow(new Date(), month);
const keyId = process.env.API_KEY_ID_TX_OPEN_DATA_PORTAL;
const keySecret = process.env.API_KEY_SECRET_TX_OPEN_DATA_PORTAL;
if (!keyId || !keySecret) {
  throw new Error("Set API_KEY_ID_TX_OPEN_DATA_PORTAL and API_KEY_SECRET_TX_OPEN_DATA_PORTAL.");
}

const socrataToken = process.env.SOCRATA_APP_TOKEN;
if (!socrataToken) {
  throw new Error("Set SOCRATA_APP_TOKEN.");
}

console.log(`Texas liquor permits (${window.from} through ${window.through})`);
const { pending, issued } = await fetchPermits(window, keyId, keySecret);
console.log(`Pending: ${pending.error ? `failed (${pending.error})` : pending.count}`);
console.log(`Issued: ${issued.error ? `failed (${issued.error})` : issued.count}`);

console.log(`Chicago business licenses (${window.rangeLabel})`);
const chicago = await fetchChicagoReport(window, socrataToken);
console.log(
  `Chicago issued: ${chicago.issued.error ? `failed (${chicago.issued.error})` : chicago.issued.rows.length}`,
);
console.log(
  `Chicago applications: ${chicago.applications.error ? `failed (${chicago.applications.error})` : chicago.applications.rows.length}`,
);
console.log(
  `Chicago inspections: ${chicago.inspections.error ? `failed (${chicago.inspections.error})` : chicago.inspections.rows.length}`,
);

console.log(`Tennessee liquor & beer permits (${window.rangeLabel})`);
const tennessee = await fetchTennesseeReport(window);
console.log(
  `Tennessee liquor: ${tennessee.liquor.error ? `failed (${tennessee.liquor.error})` : tennessee.liquor.rows.length}`,
);
console.log(
  `Tennessee beer pending: ${tennessee.beerPending.error ? `failed (${tennessee.beerPending.error})` : tennessee.beerPending.rows.length}`,
);
console.log(
  `Tennessee beer issued: ${tennessee.beerIssued.error ? `failed (${tennessee.beerIssued.error})` : tennessee.beerIssued.rows.length}`,
);

const californiaDates = monthDays(period);
console.log(`California ABC reports (${window.rangeLabel})`);
const california = await fetchCaliforniaReport(californiaDates, window.rangeLabel);
console.log(`California dates: ${california.dates[0]} through ${california.dates.at(-1)}`);
for (const [label, section] of [
  ["new venues", california.newVenues],
  ["ownership changes", california.ownershipChanges],
  ["issued", california.issued],
  ["closings", california.closings],
] as const) {
  console.log(`California ${label}: ${section.rows.length}${section.error ? ` (errors: ${section.error})` : ""}`);
}

const report = { window, pending, issued, chicago, tennessee, california };
const html = renderPermitHtml(report);
const text = renderPermitText(report);

await mkdir("out", { recursive: true });
const stem = `out/permits-${period.key}`;
await writeFile(`${stem}.json`, JSON.stringify(report, null, 2));
await writeFile(`${stem}.html`, html);
await writeFile(`${stem}.txt`, text);
console.log(`Wrote ${stem}.html`);

if (noEmail) {
  console.log("Skipped email.");
} else {
  const resendKey = process.env.RESEND_API_KEY;
  const to = process.env.REPORT_TO;
  if (!resendKey || !to) {
    throw new Error("Set RESEND_API_KEY and REPORT_TO, or pass --no-email.");
  }
  const fromAddress = process.env.REPORT_FROM || "Monthly Leads <onboarding@resend.dev>";
  const subject = `Texas, Chicago, Tennessee & California licenses — ${window.monthLabel}`;
  await sendEmail({
    apiKey: resendKey,
    from: fromAddress,
    to,
    subject,
    html,
    text,
  });
  console.log(`Emailed ${to}`);
  await commitTennesseeStore(tennessee);
  console.log("Updated data/tennessee-store.json");
}

if (
  pending.error ||
  issued.error ||
  chicago.issued.error ||
  chicago.applications.error ||
  chicago.inspections.error ||
  tennessee.liquor.error ||
  tennessee.beerPending.error ||
  tennessee.beerIssued.error ||
  californiaErrors(california).length > 0
) {
  process.exitCode = 1;
}

function parseMonth(argv: string[]): string | undefined {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--month") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error("--month needs a value");
      return value;
    }
    if (arg !== "--no-email") throw new Error(`Unknown argument: ${arg}`);
  }
  return undefined;
}
