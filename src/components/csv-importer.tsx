"use client";
import { useId, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { Upload, Download, ArrowRight, Check } from "lucide-react";
import {
  previewCsvImport,
  importInvoiceRows,
} from "@/lib/workspace/import-actions";
import {
  fields,
  fieldLabels,
  requiredFields,
  parseCsv,
  suggestMapping,
  checkMapping,
  CSV_MAX_BYTES,
  splitImportBatches,
  errorsCsv,
  visibleClientReference,
  type Mapping,
  type CsvDocument,
  type ImportPreview,
  type RowResult,
  type ImportField,
} from "@/lib/csv-import";
import { moneyMinor, parseAmount } from "@/lib/ledger";

function friendlyMessage(message: string) {
  return message === "The client name or email is ambiguous, differs from existing details, or belongs to an archived client. Choose the intended client explicitly."
    ? "We couldn’t confidently match these client details. Review client matches to choose an existing client or confirm a separate new one."
    : message;
}
export function CsvImporter() {
  const id = useId();
  const [csv, setCsv] = useState("");
  const [filename, setFilename] = useState("");
  const [doc, setDoc] = useState<CsvDocument | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [attentionFields, setAttentionFields] = useState<ImportField[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"reading" | "preview" | "saving" | null>(
    null,
  );
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [results, setResults] = useState<RowResult[] | null>(null);
  const [progress, setProgress] = useState(0);
  const gate = useRef(false);
  const notice = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const mappingHeading = useRef<HTMLHeadingElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const focusTarget = useRef<"notice" | "mapping" | "preview" | "results" | null>(null);
  const [focusTicket, setFocusTicket] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function requestFocus(target: "notice" | "mapping" | "preview" | "results") {
    focusTarget.current = target;
    setFocusTicket((n) => n + 1);
  }
  useEffect(() => {
    if (busy) return;
    const target = focusTarget.current;
    focusTarget.current = null;
    if (target === "notice") notice.current?.focus();
    else if (target === "mapping") mappingHeading.current?.focus();
    else if (target === "preview") previewHeading.current?.focus();
    else if (target === "results") resultHeading.current?.focus();
  }, [focusTicket, busy]);
  function focusNotice() {
    requestFocus("notice");
  }
  async function choose(files: FileList | File[] | null) {
    if (gate.current || !files?.length) return;
    setError("");
    setPreview(null);
    setResults(null);
    setChoices({});
    setConfirmed(false);
    setDoc(null);
    setFilename("");
    setCsv("");
    setDirty(false);
    if (files.length !== 1) {
      setError("Choose one CSV file at a time.");
      focusNotice();
      return;
    }
    const file = files[0];
    if (!/\.csv$/i.test(file.name)) {
      setError(
        "Choose a .csv file exported as CSV UTF-8. Excel workbooks, PDFs and tab-separated files are not supported.",
      );
      focusNotice();
      return;
    }
    if (file.size > CSV_MAX_BYTES) {
      setError(
        "Use a CSV smaller than 256 KB, with at most 200 invoices. Split larger files into smaller imports.",
      );
      focusNotice();
      return;
    }
    gate.current = true;
    setBusy("reading");
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      const document = parseCsv(text);
      setCsv(text);
      setDoc(document);
      setFilename(file.name);
      const suggested = suggestMapping(document.headers);
      setMapping(suggested);
      setAttentionFields(requiredFields.filter((f) => suggested[f] === undefined));
      requestFocus("mapping");
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Export this file as CSV UTF-8 and try again."
          : e instanceof Error
            ? e.message
            : "We couldn’t read this CSV. Try exporting it again.",
      );
      focusNotice();
    } finally {
      gate.current = false;
      setBusy(null);
    }
  }
  async function review() {
    if (gate.current || !doc) return;
    gate.current = true;
    setBusy("preview");
    setError("");
    setResults(null);
    setConfirmed(false);
    try {
      const response = await previewCsvImport(csv, mapping, choices);
      if (response.error || !response.preview) {
        setError(response.error ?? "We couldn’t prepare your preview. Nothing was saved. Please try again.");
        focusNotice();
        return;
      }
      setPreview(response.preview);
      setAttentionFields([]);
      setDirty(false);
      requestFocus("preview");
    } catch {
      setError(
        "We couldn’t check this preview. Nothing was saved. Please try again.",
      );
      focusNotice();
    } finally {
      gate.current = false;
      setBusy(null);
    }
  }
  async function save() {
    if (gate.current || !preview || dirty || !confirmed) return;
    gate.current = true;
    setBusy("saving");
    setError("");
    setProgress(0);
    const all: RowResult[] = [];
    try {
      let offset = 0;
      for (const batch of splitImportBatches(preview.plan)) {
        if (!mounted.current) break;
        const response = await importInvoiceRows(preview.companyId, batch);
        if (response.error) {
          setError(response.error);
          for (const row of preview.plan.slice(offset))
            all.push({
              line: row.line,
              outcome: "retry",
              message:
                "This row was not confirmed. Retry this same preview to check it safely.",
            });
          break;
        }
        all.push(...response.results);
        setProgress(Math.min(offset + batch.length, preview.plan.length));
        setResults([...all]);
        offset += batch.length;
      }
    } catch {
      setError(
        "The connection was interrupted. Some invoices may have saved. Retry this same preview to check safely.",
      );
      for (const row of preview.plan)
        if (!all.some((r) => r.line === row.line))
          all.push({
            line: row.line,
            outcome: "retry",
            message: "Save not confirmed. Retry this same preview.",
          });
    } finally {
      setResults(all);
      setBusy(null);
      gate.current = false;
      requestFocus("results");
    }
  }
  function downloadErrors() {
    if (!preview) return;
    const rows = preview.rows.flatMap((row) => {
      const result = results?.find((r) => r.line === row.line);
      if (
        result &&
        (result.outcome === "imported" || result.outcome === "already")
      )
        return [];
      if (row.outcome === "ready" && !result) return [];
      return [
        {
          line: row.line,
          input: row.input,
          message: result?.message ?? row.messages.join(" "),
        },
      ];
    });
    const url = URL.createObjectURL(
      new Blob([errorsCsv(rows)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "smartcollect-import-errors.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const totals = new Map<string, bigint>();
  for (const row of preview?.plan ?? []) {
    const minor = parseAmount(row.input.amount, row.input.currency);
    if (minor !== null)
      totals.set(
        row.input.currency,
        (totals.get(row.input.currency) ?? BigInt(0)) + BigInt(minor),
      );
  }
  const mappingError = doc ? checkMapping(mapping, doc.headers.length) : null;
  const matchedColumns = fields.flatMap((f) => mapping[f] === undefined ? [] : [mapping[f]]);
  const requiredMatched = requiredFields.filter((f) => {
    const column = mapping[f];
    return column !== undefined && matchedColumns.filter((match) => match === column).length === 1;
  }).length;
  const ignoredColumns = doc?.headers
    .map((name, column) => ({ name, column }))
    .filter(({ column }) => !matchedColumns.includes(column)) ?? [];
  const billingEmailColumn = mapping.email;
  function changeColumn(f: ImportField, column?: number) {
    const next = { ...mapping };
    if (column === undefined) delete next[f];
    else next[f] = column;
    setMapping(next);
    setChoices({});
    setDirty(true);
    setConfirmed(false);
  }
  const saved =
    results?.filter((r) => r.outcome === "imported" || r.outcome === "already")
      .length ?? 0;
  const already = results?.filter((r) => r.outcome === "already").length ?? 0;
  const retry = results?.some((r) => r.outcome === "retry");
  const step = busy === "saving" || results ? 2 : doc ? 1 : 0;
  const duplicateCount = preview?.rows.filter((r) => r.outcome === "duplicate").length ?? 0;
  const attentionCount = preview?.rows.filter((r) => r.outcome === "attention").length ?? 0;
  const skippedCount = preview ? preview.rows.length - preview.plan.length : 0;
  function columnField(f: ImportField) {
    const index = mapping[f];
    const other = index === undefined ? undefined : fields.find((key) => key !== f && mapping[key] === index);
    const hint = other
      ? `This column is also used for ${fieldLabels[other].toLowerCase()}. Choose a different column for one of these fields.`
      : requiredFields.includes(f) && index === undefined
        ? `Choose the column that contains the ${fieldLabels[f].toLowerCase()} for each invoice.`
        : "";
    return (
      <div className="form-field" key={f}>
        <label htmlFor={`${id}-${f}`}>
          {fieldLabels[f]}{requiredFields.includes(f) ? " *" : ""}
        </label>
        <select
          id={`${id}-${f}`}
          value={index ?? ""}
          aria-invalid={hint ? true : undefined}
          aria-describedby={hint ? `${id}-${f}-help` : undefined}
          onChange={(e) => changeColumn(f, e.target.value === "" ? undefined : Number(e.target.value))}
        >
          <option value="">{requiredFields.includes(f) ? "Choose a column" : "Not included"}</option>
          {doc?.headers.map((h, column) => (
            <option key={column} value={column}>{h || "Untitled"} (column {column + 1})</option>
          ))}
        </select>
        {hint && <p id={`${id}-${f}-help`} className="csv-warning">{hint}</p>}
      </div>
    );
  }
  return (
    <>
      <nav className="csv-steps" aria-label="Import progress">
        <ol>
          {["Upload", "Review", "Import"].map((label, index) => (
            <li key={label} aria-current={step === index ? "step" : undefined} className={index < step ? "csv-step-done" : ""}>
              <span className="csv-step-number" aria-hidden="true">{index < step ? <Check size={16} /> : index + 1}</span>
              <span>{label}<span className="sr-only">{index < step ? " — completed" : step === index ? " — current step" : ""}</span></span>
            </li>
          ))}
        </ol>
      </nav>
      <p className="sr-only" role="status">Step {step + 1} of 3: {["Upload", "Review", "Import"][step]}.</p>
      <section className="panel csv-intro" hidden={!!doc} aria-label="Upload your CSV">
        <div
          className="csv-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            void choose(e.dataTransfer.files);
          }}
        >
          <Upload aria-hidden="true" size={28} />
          <h2>Drop your CSV file here</h2>
          <span>or select one from your device</span>
          <button type="button" className="primary-button" disabled={!!busy} aria-describedby={`${id}-format ${id}-save-note`} onClick={() => fileInput.current?.click()}>Choose CSV file</button>
          <label className="sr-only" htmlFor={`${id}-file`}>CSV file</label>
          <input
            ref={fileInput}
            id={`${id}-file`}
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept=".csv,text/csv"
            aria-describedby={`${id}-format ${id}-save-note`}
            disabled={!!busy}
            onChange={(e) => {
              void choose(e.target.files);
              e.target.value = "";
            }}
          />
          <p id={`${id}-format`}>Comma-separated CSV (UTF-8) · Up to 200 invoices · 256 KB maximum</p>
        </div>
        <p id={`${id}-save-note`} className="csv-reassurance">Uploading only prepares a preview. Nothing will be saved until you confirm.</p>
        <div className="csv-template">
          <p>Not sure how to format your file? Start with our example.</p>
          <a className="text-link" href="/smartcollect-invoice-template.csv" download>
            <Download size={17} aria-hidden="true" />Download sample CSV
          </a>
          <span className="csv-help-note">Replace the example rows with your own invoices before uploading.</span>
        </div>
        <details className="csv-help">
          <summary>How to export from Excel or Google Sheets</summary>
          <p><strong>Excel:</strong> Open your invoice sheet, choose File → Save As (or Save a Copy), then select CSV UTF-8 (comma-delimited).</p>
          <p><strong>Google Sheets:</strong> Open your invoice sheet, then choose File → Download → Comma-separated values (.csv).</p>
          <p>Export the sheet containing your invoices. Check the preview before importing; you don’t need to change your original spreadsheet.</p>
        </details>
        <details className="csv-help">
          <summary>What to include in your file</summary>
          <p>Include client name, invoice number, amount, currency, issue date, due date and status. Billing email and description are optional. Including email helps us match clients correctly.</p>
          <p>Use dates such as 2026-11-30 or 30/11/2026, amounts such as 1234.56, and currency codes such as GBP. Status must be Draft, Sent, Paid or Void.</p>
          <p>Paid invoices are recorded as fully paid on the day you import. Importing never charges a payment or sends an email.</p>
        </details>
      </section>
      {doc && <div className="csv-file-summary">
        <div><strong>{filename}</strong><span>{doc.records.length} {doc.records.length === 1 ? "invoice row" : "invoice rows"} {results ? "in this file" : "to review"}</span></div>
        <button type="button" className="logout-button" disabled={!!busy} onClick={() => fileInput.current?.click()}>Choose a different file</button>
      </div>}
      {error && (
        <div role="alert" ref={notice} tabIndex={-1} className="form-error">
          {error}
        </div>
      )}
      {busy && (
        <p role="status" className="form-message">
          {busy === "reading"
            ? "Reading your CSV…"
            : busy === "preview"
              ? "Checking columns, clients and duplicates. Nothing is being saved…"
              : `Importing invoices… ${progress} of ${preview?.plan.length ?? 0} checked. Keep this page open.`}
        </p>
      )}
      {doc && !results && (
        <section
          className="panel csv-section"
          aria-labelledby={`${id}-mapping`}
        >
          <h2 id={`${id}-mapping`} ref={mappingHeading} tabIndex={-1}>Check your columns</h2>
          <p role="status">
            <strong>{requiredMatched} of {requiredFields.length} required columns matched</strong>
            {" · "}{ignoredColumns.length} extra {ignoredColumns.length === 1 ? "column ignored" : "columns ignored"}
          </p>
          {mappingError && <p>Choose a match for each required field before reviewing your invoices.</p>}
          {ignoredColumns.length > 0 && (
            <details className="csv-help">
              <summary>See ignored columns</summary>
              <ul>
                {ignoredColumns.map(({ name, column }) => <li key={column}>{name || "Untitled"} (column {column + 1})</li>)}
              </ul>
              <p>These columns won’t be imported. To use one, choose it in the column matches below.</p>
            </details>
          )}
          {billingEmailColumn !== undefined && (
            <p className="csv-help-note">
              Billing email (optional) uses “{doc.headers[billingEmailColumn] || "Untitled"}” (column {billingEmailColumn + 1}).{" "}
              <button type="button" className="text-link" disabled={!!busy} onClick={() => {
                changeColumn("email");
                requestFocus("mapping");
              }}>Ignore billing email</button>
            </p>
          )}
          {doc.warnings.map((warning, index) => (
            <p className="csv-warning" key={index}>
              {warning}
            </p>
          ))}
          {attentionFields.length > 0 && <fieldset disabled={!!busy}>
            <legend className="sr-only">Columns that need your choice</legend>
            <div className="csv-mapping">{attentionFields.map(columnField)}</div>
          </fieldset>}
          <details className="csv-mapping-details">
            <summary>
              {attentionFields.length
                ? "Other columns — review or change"
                : "Columns matched automatically — review or change"}
            </summary>
            <fieldset disabled={!!busy || !!results}>
              <legend className="sr-only">CSV column matches</legend>
              <div className="csv-mapping">
                {fields.filter((f) => !attentionFields.includes(f)).map(columnField)}
              </div>
            </fieldset>
          </details>
          {mappingError && <p className="csv-warning" role="status">{mappingError}</p>}
          <button
            className="primary-button"
            onClick={() => void review()}
            disabled={!!busy || !!mappingError || !!results}
          >
            Review import
          </button>
        </section>
      )}
      {preview && (
        <>
          {!results && <section className="panel csv-section">
            <h2 ref={previewHeading} tabIndex={-1}>
              Review your invoices
            </h2>
            <p>
              Check what’s ready. Only invoices marked Ready will be imported; you can fix skipped rows later.
            </p>
            <div className="csv-counts">
              <span>
                <strong>{preview.plan.length}</strong>Ready to import
              </span>
              <span>
                <strong>{attentionCount}</strong>Need attention
              </span>
              <span>
                <strong>
                  {duplicateCount}
                </strong>
                Duplicates
              </span>
              <span>
                <strong>
                  {preview.rows.length}
                </strong>
                Total rows
              </span>
            </div>
            {totals.size > 0 && (
              <div className="csv-totals" aria-label="Ready invoice totals by currency">
                <p>Totals ready to import <span>· Each currency stays separate</span></p>
                <ul>{[...totals].map(([currency, amount]) => <li key={currency}><span>{currency}</span><strong>{moneyMinor(amount, currency)}</strong></li>)}</ul>
              </div>
            )}
            <p className="csv-plan-summary">{preview.plan.length} {preview.plan.length === 1 ? "invoice is" : "invoices are"} ready. {skippedCount ? `${skippedCount} ${skippedCount === 1 ? "row will" : "rows will"} be skipped: ${attentionCount} needing attention and ${duplicateCount} ${duplicateCount === 1 ? "duplicate" : "duplicates"}. You can fix skipped rows and import them later.` : "No rows will be skipped."}</p>
            {attentionCount > 0 && (<p className="csv-help-note">Check the line numbers and reasons below. To fix a column match, change it above and update the preview. To fix a value, download the errors CSV or edit your original file and upload it again.</p>)}
            {preview.blankRows > 0 && (
              <p>{preview.blankRows} empty lines ignored.</p>
            )}
            {preview.groups.length > 0 && (
              <details
                open={preview.groups.some((group) => !group.choice)}
                className="csv-clients"
              >
                <summary>
                  Review client matches ({preview.groups.length})
                </summary>
                <p>
                  Clear matches are already selected. If details don’t match, confirm who the invoices belong to. Existing client details will stay the same.
                </p>
                {preview.groups.map((group, index) => (
                  <div className="csv-client-choice form-field" key={group.key}>
                    <label htmlFor={`${id}-client-${index}`}>
                      {group.name}
                      {group.email ? ` · ${group.email}` : " · no email"} ·{" "}
                      {group.count} {group.count === 1 ? "invoice" : "invoices"}
                    </label>
                    <p id={`${id}-client-help-${index}`}>{!group.choice && preview.clients.some((c) => c.name.trim().toLowerCase() === group.name.trim().toLowerCase() || (group.email && c.billing_email?.trim().toLowerCase() === group.email.trim().toLowerCase())) ? "We found a similar client in your account. Please confirm whether these invoices belong to that client, or choose a separate new client." : friendlyMessage(group.message)}</p>
                    <select
                      id={`${id}-client-${index}`}
                      value={choices[group.key] ?? group.choice}
                      aria-describedby={`${id}-client-help-${index}`}
                      disabled={!!busy || !!results}
                      onChange={(e) => {
                        setChoices((c) => ({
                          ...c,
                          [group.key]: e.target.value,
                        }));
                        setDirty(true);
                        setConfirmed(false);
                      }}
                    >
                      <option value="">Choose the intended client</option>
                      {group.choice === "auto" && (
                        <option value="auto">Suggested: {group.message}</option>
                      )}
                      <option value="new">
                        Create one separate new client for this group
                      </option>
                      {preview.clients
                        .filter((c) => !c.archived_at)
                        .map((c) => (
                          <option key={c.id} value={`existing:${c.id}`}>
                            Use {c.name} ·{" "}
                            {c.billing_email ??
                              visibleClientReference(c.external_reference) ??
                              c.id.slice(0, 8)}
                          </option>
                        ))}
                    </select>
                  </div>
                ))}
              </details>
            )}
            {dirty && (
              <p className="form-message">
                Your choices changed. Select “Review import” again to update the
                preview.
                <button type="button" className="text-link" disabled={!!busy || !!mappingError} onClick={() => void review()}>Update preview</button>
              </p>
            )}
            <p id={`${id}-scroll-help`} className="csv-scroll-hint">
              Swipe or scroll across the preview for dates and any fixes by line number.
              With a keyboard, focus the preview and use the arrow keys.
            </p>
            <div
              className="table-scroll"
              role="region"
              aria-describedby={`${id}-scroll-help`}
              aria-label="CSV invoice preview"
              tabIndex={0}
            >
              <table className="csv-table">
                <caption className="sr-only">
                  Preview of invoices before import
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Line / Client</th>
                    <th scope="col">Invoice / Status</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Dates</th>
                    <th scope="col">Review</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr
                      key={row.line}
                      className={
                        row.outcome === "ready" ? "" : "csv-row-warning"
                      }
                    >
                      <th scope="row">
                        <strong>Line {row.line}</strong>
                        <span>{row.input.client || "Missing client"}</span>
                      </th>
                      <td>
                        <strong>{row.input.invoice || "Missing number"}</strong>
                        <span>{row.input.status || "Missing status"}</span>
                      </td>
                      <td>
                        {row.input.amount} <strong>{row.input.currency}</strong>
                      </td>
                      <td>
                        {row.input.issued}
                        <span>Due {row.input.due}</span>
                      </td>
                      <td>
                        <strong>
                          {row.outcome === "ready"
                            ? "Ready"
                            : row.outcome === "duplicate"
                              ? "Duplicate — skipped"
                              : "Needs attention — skipped"}
                        </strong>
                        {row.messages.map((m, i) => (
                          <span key={i}>{friendlyMessage(m)}</span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.rows.some((r) => r.outcome !== "ready") && (
              <button
                type="button"
                className="logout-button"
                disabled={!!busy}
                onClick={downloadErrors}
              >
                Download errors CSV
              </button>
            )}
            {!results && (
              <div className="csv-confirm">
                <h3>Ready to import?</h3>
                <p className="csv-reassurance">Nothing will be saved until you confirm.</p>
                <p>Only the {preview.plan.length} ready {preview.plan.length === 1 ? "invoice" : "invoices"} will be imported. Existing invoices won’t be changed. Paid invoices will be recorded as fully paid today; no payment or email is sent.</p>
                {!preview.plan.length && <p className="csv-warning">There’s nothing ready to import yet. Review client matches or download the errors to fix your file.</p>}
                <label className="paid-confirmation">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    disabled={!!busy || dirty || !preview.plan.length}
                  />
                  I reviewed this preview and want to import{" "}
                  {preview.plan.length} {preview.plan.length === 1 ? "invoice" : "invoices"}, skipping{" "}
                  {skippedCount} {skippedCount === 1 ? "row" : "rows"}.
                </label>
                <button
                  className="primary-button"
                  disabled={
                    !!busy || dirty || !confirmed || !preview.plan.length
                  }
                  onClick={() => void save()}
                >
                  Import {preview.plan.length}{" "}
                  {preview.plan.length === 1 ? "invoice" : "invoices"}
                </button>
                <p className="csv-help-note">If a row cannot be saved, we’ll explain why. Other successful rows stay saved.</p>
              </div>
            )}
          </section>}
          {results && (
            <section
              className="panel csv-section"
              aria-labelledby={`${id}-result`}
            >
              <h2 id={`${id}-result`} ref={resultHeading} tabIndex={-1}>
                {busy === "saving" ? "Import progress" : "Import results"}
              </h2>
              {busy !== "saving" && <p className="csv-result-summary">{saved === preview.plan.length && saved > 0 ? "Your invoices are ready to view." : saved > 0 ? "Some invoices are saved. Let’s check the remaining rows." : "No invoices have been confirmed saved yet. Check the details below for your next step."}</p>}
              <p role="status">
                {saved} of {preview.plan.length} ready{" "}
                {preview.plan.length === 1 ? "invoice" : "invoices"} confirmed
                saved. {already > 0 && `${already} ${already === 1 ? "was" : "were"} already saved from your earlier attempt. `}
                {preview.rows.length > saved && `${preview.rows.length - saved} ${preview.rows.length - saved === 1 ? "row needs" : "rows need"} checking or ${preview.rows.length - saved === 1 ? "was" : "were"} skipped.`}
              </p>
              <div className="workspace-actions csv-result-actions">
                {retry && <button className="primary-button" disabled={!!busy} onClick={() => void save()}>Retry safely</button>}
                {busy !== "saving" && <Link className="primary-button" href="/invoices">View invoices <ArrowRight size={16} aria-hidden="true" /></Link>}
              </div>
              {retry && <p>
                Keep this page open for safe retries. Starting a new preview
                checks existing invoice numbers again; it never overwrites them.
              </p>}
              <ul
                className="csv-results"
                tabIndex={0}
                aria-label="Import row results"
              >
                {preview.rows.map((row) => {
                  const r = results.find((x) => x.line === row.line);
                  return (
                    <li key={row.line}>
                      <strong>
                        Line {row.line} · {row.input.invoice}
                      </strong>
                      <span>
                        {r?.message ??
                          (row.outcome === "ready"
                            ? "Not attempted yet."
                            : row.messages.map(friendlyMessage).join(" "))}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="workspace-actions">
                <button
                  className="logout-button"
                  disabled={!!busy}
                  onClick={downloadErrors}
                >
                  Download skipped rows
                </button>
                <button
                  className="logout-button"
                  disabled={!!busy}
                  onClick={() => {
                    setResults(null);
                    setPreview(null);
                    setConfirmed(false);
                    setChoices({});
                    setDirty(false);
                    requestFocus("mapping");
                  }}
                >
                  Start a new preview
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
