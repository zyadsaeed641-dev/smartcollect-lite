// Spreadsheet formula protection applies to all text fields, including IDs.
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  const raw = String(value);
  const text = typeof value === "string" && /^[\s\u0000-\u001f]*[=+@-]/u.test(raw) ? "'" + raw : raw;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function exportCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]) {
  return "\ufeff" + [headers, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
