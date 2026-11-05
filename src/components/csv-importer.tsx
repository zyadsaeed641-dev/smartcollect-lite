"use client";
import { useId, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { Upload, Download, ArrowRight } from "lucide-react";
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
} from "@/lib/csv-import";
import { moneyMinor, parseAmount } from "@/lib/ledger";
export function CsvImporter() {
  const id = useId();
  const [csv, setCsv] = useState("");
  const [filename, setFilename] = useState("");
  const [doc, setDoc] = useState<CsvDocument | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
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
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const focusTarget = useRef<"notice" | "preview" | "results" | null>(null);
  const [focusTicket, setFocusTicket] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function requestFocus(target: "notice" | "preview" | "results") {
    focusTarget.current = target;
    setFocusTicket((n) => n + 1);
  }
  useEffect(() => {
    if (busy) return;
    const target = focusTarget.current;
    focusTarget.current = null;
    if (target === "notice") notice.current?.focus();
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
      setMapping(suggestMapping(document.headers));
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
        setError(response.error ?? "Could not build the preview.");
        focusNotice();
        return;
      }
      setPreview(response.preview);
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
  const saved =
    results?.filter((r) => r.outcome === "imported" || r.outcome === "already")
      .length ?? 0;
  const already = results?.filter((r) => r.outcome === "already").length ?? 0;
  const retry = results?.some((r) => r.outcome === "retry");
  return (
    <>
      <section className="panel csv-intro">
        <div>
          <h2>Bring your invoices into focus</h2>
          <p>
            Upload, check the preview, then confirm. Nothing is saved when you
            choose a file.
          </p>
        </div>
        <a
          className="text-link"
          href="/smartcollect-invoice-template.csv"
          download
        >
          <Download size={17} aria-hidden="true" />
          Download sample CSV
        </a>
        <p>
          Use comma-separated CSV UTF-8: up to 200 invoices and 256 KB.
          Required: client, invoice number, amount, currency, issue date, due
          date and status. Email and description are optional. Dates: YYYY-MM-DD
          or UK DD/MM/YYYY. Use plain amounts such as 1234.56.
        </p>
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
          <Upload aria-hidden="true" size={24} />
          <label htmlFor={`${id}-file`}>
            Choose a CSV file, or drop it here
          </label>
          <input
            id={`${id}-file`}
            type="file"
            accept=".csv,text/csv"
            disabled={!!busy}
            onChange={(e) => {
              void choose(e.target.files);
              e.target.value = "";
            }}
          />
          <p>
            {filename ||
              "Start with the sample if you’re importing for the first time."}
          </p>
        </div>
      </section>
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
      {doc && (
        <section
          className="panel csv-section"
          aria-labelledby={`${id}-mapping`}
        >
          <h2 id={`${id}-mapping`}>1. Match your columns</h2>
          <p>
            We suggest clear matches. Missing or ambiguous columns need your
            choice. Each column can be used once.
          </p>
          {doc.warnings.map((warning, index) => (
            <p className="csv-warning" key={index}>
              {warning}
            </p>
          ))}
          <details className="csv-mapping-details" open={!!mappingError}>
            <summary>
              {mappingError
                ? "Choose missing or ambiguous columns"
                : "Columns matched automatically — review or change"}
            </summary>
            <fieldset disabled={!!busy || !!results}>
              <legend className="sr-only">CSV column matches</legend>
              <div className="csv-mapping">
                {fields.map((f) => (
                  <div className="form-field" key={f}>
                    <label htmlFor={`${id}-${f}`}>
                      {fieldLabels[f]}
                      {requiredFields.includes(f) ? " *" : ""}
                    </label>
                    <select
                      id={`${id}-${f}`}
                      value={mapping[f] ?? ""}
                      onChange={(e) => {
                        const next = { ...mapping };
                        if (e.target.value === "") delete next[f];
                        else next[f] = Number(e.target.value);
                        setMapping(next);
                        setChoices({});
                        setDirty(true);
                        setConfirmed(false);
                      }}
                    >
                      <option value="">
                        {requiredFields.includes(f)
                          ? "Choose a column"
                          : "Not included"}
                      </option>
                      {doc.headers.map((h, index) => (
                        <option key={index} value={index}>
                          {h || "Untitled"} (column {index + 1})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </fieldset>
          </details>
          {mappingError && <p className="csv-warning">{mappingError}</p>}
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
          <section className="panel csv-section">
            <h2 ref={previewHeading} tabIndex={-1}>
              2. Review your invoices
            </h2>
            <p>
              Nothing has been saved. Paid means recorded as fully paid today;
              it does not charge a payment or send an email. Currencies stay
              separate.
            </p>
            <div className="csv-counts">
              <span>
                <strong>{preview.rows.length}</strong>Total rows
              </span>
              <span>
                <strong>{preview.plan.length}</strong>Ready to import
              </span>
              <span>
                <strong>
                  {preview.rows.filter((r) => r.outcome === "duplicate").length}
                </strong>
                Duplicates
              </span>
              <span>
                <strong>
                  {preview.rows.filter((r) => r.outcome === "attention").length}
                </strong>
                Need attention
              </span>
            </div>
            {totals.size > 0 && (
              <p>
                Ready invoice totals (kept separate):{" "}
                {[...totals]
                  .map(
                    ([currency, amount]) =>
                      `${currency} ${moneyMinor(amount, currency)}`,
                  )
                  .join(" · ")}
              </p>
            )}
            {preview.blankRows > 0 && (
              <p>{preview.blankRows} empty lines ignored.</p>
            )}
            {preview.groups.length > 0 && (
              <details
                open={preview.rows.some((r) => r.outcome === "attention")}
                className="csv-clients"
              >
                <summary>
                  Review client matches ({preview.groups.length})
                </summary>
                <p>
                  We never reuse a client by name alone. Choose an existing
                  client explicitly, or confirm a separate new client when
                  details conflict.
                </p>
                {preview.groups.map((group, index) => (
                  <div className="csv-client-choice form-field" key={group.key}>
                    <label htmlFor={`${id}-client-${index}`}>
                      {group.name}
                      {group.email ? ` · ${group.email}` : " · no email"} ·{" "}
                      {group.count} {group.count === 1 ? "invoice" : "invoices"}
                    </label>
                    <p>{group.message}</p>
                    <select
                      id={`${id}-client-${index}`}
                      value={choices[group.key] ?? group.choice}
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
              </p>
            )}
            <p id={`${id}-scroll-help`} className="csv-scroll-hint">
              Swipe or scroll across the preview for dates and review notes.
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
                          <span key={i}>{m}</span>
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
                <p>
                  Ready rows save in small batches. Any row that fails is
                  reported separately; successful rows stay saved. Duplicate and
                  attention rows are skipped so you can fix them later.
                </p>
                <label className="paid-confirmation">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    disabled={!!busy || dirty || !preview.plan.length}
                  />
                  I reviewed this preview and want to import{" "}
                  {preview.plan.length} invoices, skipping{" "}
                  {preview.rows.length - preview.plan.length} rows.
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
              </div>
            )}
          </section>
          {results && (
            <section
              className="panel csv-section"
              aria-labelledby={`${id}-result`}
            >
              <h2 id={`${id}-result`} ref={resultHeading} tabIndex={-1}>
                {busy === "saving" ? "Import progress" : "Import results"}
              </h2>
              <p role="status">
                {saved} of {preview.plan.length} ready{" "}
                {preview.plan.length === 1 ? "invoice" : "invoices"} confirmed
                saved. {already} {already === 1 ? "was" : "were"} already
                imported by this request. {preview.rows.length - saved} rows
                need checking or were skipped.
              </p>
              <p>
                Keep this page open for safe retries. Starting a new preview
                checks existing invoice numbers again; it never overwrites them.
              </p>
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
                            : row.messages.join(" "))}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="workspace-actions">
                {retry && (
                  <button
                    className="primary-button"
                    disabled={!!busy}
                    onClick={() => void save()}
                  >
                    Retry safely
                  </button>
                )}
                <Link className="primary-button" href="/invoices">
                  View imported invoices{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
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
