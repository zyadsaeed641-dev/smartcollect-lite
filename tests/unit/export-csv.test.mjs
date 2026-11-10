import assert from "node:assert/strict";
import { test } from "node:test";
import { csvCell, exportCsv } from "../../src/lib/export-csv.ts";
test("CSV export neutralizes spreadsheet formula injection including leading controls", () => {
  for (const value of ["=WEBSERVICE(\"https://invalid\")", "+1+2", "@SUM(A1)", "-1+2", " \t=1", "\r\n+CMD"])
    assert.ok(csvCell(value).startsWith('"\''), JSON.stringify(value));
  assert.equal(csvCell(-123), '"-123"');
  assert.equal(csvCell('Client "A", Inc.\nNext'), '"Client ""A"", Inc.\nNext"');
});
test("CSV retains data and minor-unit precision and supports empty exports", () => {
  assert.equal(exportCsv(["name", "amount_minor"], [["Example", 10005], [null, 0]]), '\ufeff"name","amount_minor"\r\n"Example","10005"\r\n"","0"\r\n');
  assert.equal(exportCsv(["id"], []), '\ufeff"id"\r\n');
});
