/**
 * Keeps only the fields the site shows from the Parliament of Victoria's Assembly contact list.
 * Download assemblymembers.csv from parliament.vic.gov.au/contacting-members/download-member-contacts/
 * into data/contact/ (gitignored), then run:
 *
 *   npx tsx scripts/vic/build-contacts.ts
 */
import fs from "node:fs";
import { csvRecords } from "../../src/lib/csv";

const FIELDS = ["Electorate", "PreferredName", "LastName", "EOAddress", "POAddress", "Phone", "Email", "Web", "LastUpdated"];
const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;

const rows = csvRecords(fs.readFileSync("data/contact/assemblymembers.csv", "utf8")).sort((a, b) => a.Electorate.localeCompare(b.Electorate));
const lines = [FIELDS.join(","), ...rows.map((r) => FIELDS.map((f) => quote(r[f] ?? "")).join(","))];
fs.writeFileSync("data/vic/member-contacts.csv", lines.join("\n") + "\n");
console.log(`Wrote ${rows.length} contacts to data/vic/member-contacts.csv`);
