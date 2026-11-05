// UI fixture only. Never used by the app, never connects to Supabase, and never
// claims to test database persistence, permissions or RLS.
import {
  buildPreview,
  parseCsv,
  checkMapping,
  type ClientOption,
  type ImportResponse,
  type Mapping,
  type PlannedRow,
} from "../../../src/lib/csv-import";

type Fixture = {
  clients: ClientOption[];
  numbers: string[];
  previewCalls: number;
  writes: PlannedRow[][];
  interruptOnce: boolean;
  delay: number;
};
declare global {
  interface Window {
    csvUiFixture: Fixture;
  }
}
const state = () => window.csvUiFixture;
export async function previewCsvImport(
  csv: string,
  mapping: Mapping,
  choices: Record<string, string>,
) {
  const fixture = state();
  fixture.previewCalls++;
  await new Promise((resolve) => setTimeout(resolve, fixture.delay));
  const doc = parseCsv(csv);
  const error = checkMapping(mapping, doc.headers.length);
  if (error) return { error };
  return {
    preview: buildPreview(doc, mapping, fixture.clients, fixture.numbers, "ui-fixture-company", choices),
  };
}
export async function importInvoiceRows(
  _companyId: string,
  rows: PlannedRow[],
): Promise<ImportResponse> {
  const fixture = state();
  fixture.writes.push(structuredClone(rows));
  await new Promise((resolve) => setTimeout(resolve, fixture.delay));
  if (fixture.interruptOnce) {
    fixture.interruptOnce = false;
    throw new Error("Simulated connection interruption — fixture only");
  }
  return {
    results: rows.map((row) => ({ line: row.line, outcome: "imported", message: "Invoice imported (UI fixture)." })),
  };
}
