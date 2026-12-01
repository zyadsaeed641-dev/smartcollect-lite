"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Copy, Mail, Check, X } from "lucide-react";
import type { Client, FollowUp, Invoice } from "@/lib/supabase/database";
import { moneyMinor, outstandingMinor, collectionStatus } from "@/lib/ledger";
import { EmptyState, StatusBadge } from "./ui";
import {
  tones, reminderQueue, reminderTemplate, eligibleReminder, dueLabel,
  latestActivity, latestReminder, recentReminder, contactAge, reminderDate, historyDate,
  emailDraft, messageError, confirmedReminder,
  type ReminderTone, type FollowUpActivity, type FollowUpRequest,
} from "@/lib/follow-ups";
import { loadFollowUp, recordFollowUp, type FollowUpContext } from "@/lib/workspace/follow-up-actions";
import { generateReminder } from "@/lib/workspace/reminder-actions";
import type { Language, Length } from "@/lib/reminders/draft";
import { pendingReminders, keepPendingReminder, clearPendingReminder } from "@/lib/follow-up-pending";

type ComposerHandle = { open: () => void };
export function FollowUpsPanel({ invoices, clients, companyName, recoveryScope, activity, historyAvailable, now }: {
  invoices: Invoice[]; clients: Client[]; companyName: string; activity: FollowUpActivity[]; historyAvailable: boolean; now: string;
  recoveryScope: string;
}) {
  const [upcoming, setUpcoming] = useState(false);
  const [recorded, setRecorded] = useState<FollowUpActivity[]>([]);
  const [opened, setOpened] = useState<string[]>([]);
  const [pending, setPending] = useState<FollowUpRequest[]>([]);
  const [recoveryError, setRecoveryError] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try { setPending(pendingReminders(sessionStorage, recoveryScope)); }
      catch { setRecoveryError(true); }
      setRecoveryReady(true);
    });
    return () => { active = false; };
  }, [recoveryScope]);
  function pendingChanged() {
    try { setPending(pendingReminders(sessionStorage, recoveryScope)); }
    catch { setRecoveryError(true); }
  }
  const composers = useRef(new Map<string, ComposerHandle>());
  const openers = useRef(new Map<string, HTMLButtonElement>());
  const allActivity = [...recorded, ...activity].filter((row, index, items) => items.findIndex((r) => r.id === row.id) === index);
  const asOf = now.slice(0, 10);
  const overdue = reminderQueue(invoices, asOf);
  const future = reminderQueue(invoices, asOf, true);
  const queue = upcoming ? future : overdue;
  const historyInvoices = invoices.filter((invoice) => allActivity.some((row) => row.invoice_id === invoice.id))
    .sort((a, b) => {
      const latest = (id: string) => allActivity.filter((row) => row.invoice_id === id).map((row) => row.recorded_at).sort().at(-1) ?? "";
      return latest(b.id).localeCompare(latest(a.id)) || a.id.localeCompare(b.id);
    });
  function open(invoice: Invoice, opener: HTMLButtonElement) {
    if (!recoveryReady || recoveryError) return;
    openers.current.set(invoice.id, opener);
    // Mount each visited composer once: closing/switching invoices keeps edited
    // drafts and uncertain request IDs in memory until this page is left.
    flushSync(() => setOpened((ids) => ids.includes(invoice.id) ? ids : [...ids, invoice.id]));
    composers.current.get(invoice.id)?.open();
  }
  function restoreFocus(invoiceId: string) {
    const opener = openers.current.get(invoiceId);
    if (opener?.isConnected) opener.focus();
    else document.getElementById("follow-up-queue-heading")?.focus();
  }
  return <>
    <p className="follow-up-manual-note">You send the reminder. We keep the record. Nothing is sent automatically.</p>
    {!recoveryReady && <p role="status">Checking this tab for pending reminders…</p>}
    {recoveryError && <p role="alert" className="form-error">We couldn’t recover pending reminders in this tab. Recording is paused to avoid duplicates. Keep this tab open and restore browser storage access, then reload.</p>}
    {!!pending.length && <section className="panel follow-up-workspace" aria-label="Pending reminder checks">
      <h2>Check your pending reminder{pending.length === 1 ? "" : "s"}</h2><p>A previous save wasn’t confirmed. Resume it to check safely using the same details.</p>
      {pending.map((request) => {
        const invoice = invoices.find((row) => row.id === request.invoiceId);
        return invoice ? <button key={request.invoiceId} type="button" className="logout-button" onClick={(e) => open(invoice, e.currentTarget)}>Check pending reminder for {invoice.invoice_number}</button> : <p key={request.invoiceId}>A pending invoice is unavailable in this workspace. Its request is kept until access is restored.</p>;
      })}
    </section>}
    {!historyAvailable && <p role="alert" className="form-error">Follow-up history is temporarily unavailable. You can prepare a message, but recording stays unavailable until history can be loaded.</p>}
    <section className="panel follow-up-workspace" aria-labelledby="follow-up-queue-heading">
      <div className="follow-up-toolbar">
        <div><h2 id="follow-up-queue-heading" tabIndex={-1}>Invoices to follow up</h2><p>Oldest overdue first. Amounts show only what’s still unpaid.</p></div>
        <div className="follow-up-views" role="group" aria-label="Invoices needing attention">
          <button type="button" aria-pressed={!upcoming} onClick={() => setUpcoming(false)}>Overdue ({overdue.length})</button>
          <button type="button" aria-pressed={upcoming} onClick={() => setUpcoming(true)}>Upcoming ({future.length})</button>
        </div>
      </div>
      <p role="status" className="sr-only">Showing {queue.length} {upcoming ? "upcoming" : "overdue"} {queue.length === 1 ? "invoice" : "invoices"}.</p>
      {!queue.length ? <EmptyState title={upcoming ? "Nothing upcoming to remind clients about" : "Nothing overdue. A little breathing room."} description={upcoming ? "Sent invoices with an unpaid balance will appear here before their due date." : future.length ? "Check Upcoming to prepare a gentle advance reminder. Your paid, void and draft invoices stay out of this queue." : "You’re up to date. Only sent invoices with an unpaid balance need a payment reminder."} /> :
        <div className="overdue-list follow-up-queue">
          {queue.map((invoice) => {
            const client = clients.find((row) => row.id === invoice.client_id);
            const last = latestActivity(allActivity, invoice.id);
            return <article className="follow-up-card" key={invoice.id} aria-label={`${invoice.invoice_number} — ${client?.name ?? "Client"}`}>
              <div><h3>{client?.name ?? "Unavailable client"}</h3><p className="follow-up-number">{invoice.invoice_number}</p><p>Due {reminderDate(invoice.due_on)} <span className={upcoming ? "" : "follow-up-overdue"}>· {dueLabel(invoice.due_on, asOf)}</span></p>
                <p className="follow-up-last">{last ? `Last recorded ${confirmedReminder(last) ? "reminder" : "activity"} ${contactAge(last.recorded_at, now)}.` : historyAvailable ? "No follow-ups recorded." : "History unavailable."}</p></div>
              <div className="follow-up-card-action"><strong>{moneyMinor(outstandingMinor(invoice), invoice.currency)} <span>{invoice.currency}</span></strong>
                <button className="primary-button" type="button" id={`reminder-${invoice.id}`} disabled={!recoveryReady || recoveryError} aria-label={`Prepare reminder for ${invoice.invoice_number}`} onClick={(e) => open(invoice, e.currentTarget)}>Prepare reminder</button></div>
            </article>;
          })}
        </div>}
      {!invoices.length && <Link className="text-link" href="/invoices/new">Create your first invoice</Link>}
    </section>
    <details className="panel follow-up-activity">
      <summary>Follow-up activity <span>{historyAvailable ? `(${historyInvoices.length} ${historyInvoices.length === 1 ? "invoice" : "invoices"})` : "Unavailable"}</span></summary>
      <p>Recorded activity stays here after an invoice is paid. A sent record is your confirmation, not proof of delivery.</p>
      {!historyAvailable ? <p>We couldn’t load activity. Refresh to try again.</p> : !historyInvoices.length ? <p>No activity recorded yet. Copying or opening an email draft does not create a record.</p> :
        <div className="follow-up-history-list">{historyInvoices.map((invoice) => <article key={invoice.id}>
          <div><h3>{invoice.invoice_number} · {clients.find((row) => row.id === invoice.client_id)?.name ?? "Client"}</h3><StatusBadge status={collectionStatus(invoice, asOf)} /></div>
          <button type="button" className="logout-button" aria-label={`View history for ${invoice.invoice_number}`} onClick={(e) => open(invoice, e.currentTarget)}>View history</button>
        </article>)}</div>}
    </details>
    {opened.map((invoiceId) => {
      const invoice = invoices.find((row) => row.id === invoiceId);
      return invoice && <ReminderComposer key={invoiceId} invoice={invoice} companyName={companyName} activity={allActivity} pendingRequest={pending.find((request) => request.invoiceId === invoiceId)} recoveryScope={recoveryScope} recoveryError={recoveryError} onPendingChanged={pendingChanged} onClose={() => restoreFocus(invoiceId)} onRecorded={(row) => setRecorded((items) => [row, ...items])} ref={(handle) => { if (handle) composers.current.set(invoiceId, handle); else composers.current.delete(invoiceId); }} />;
    })}
  </>;
}

function ReminderComposer({ invoice, companyName, activity, pendingRequest, recoveryScope, recoveryError, onPendingChanged, onRecorded, onClose, ref }: {
  invoice: Invoice; companyName: string; activity: FollowUpActivity[];
  pendingRequest?: FollowUpRequest; recoveryScope: string; recoveryError: boolean; onPendingChanged: () => void;
  onRecorded: (row: FollowUp) => void; onClose: () => void; ref: Ref<ComposerHandle>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const subjectInput = useRef<HTMLInputElement>(null);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const initialised = useRef(!!pendingRequest);
  const loadGate = useRef(false);
  const saveGate = useRef(false);
  const frozenRef = useRef<FollowUpRequest | null>(pendingRequest ?? null);
  const requestId = useRef<string | null>(pendingRequest?.requestId ?? null);
  const [context, setContext] = useState<FollowUpContext | null>(null);
  const [tone, setTone] = useState<ReminderTone>("Friendly");
  const [language, setLanguage] = useState<Language>("English");
  const [length, setLength] = useState<Length>("Short");
  const [sourceLabel, setSourceLabel] = useState("Template");
  const [generated, setGenerated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [pendingTone, setPendingTone] = useState<ReminderTone | null>(null);
  const [subject, setSubject] = useState(pendingRequest?.subject ?? "");
  const [body, setBody] = useState(pendingRequest?.body ?? "");
  const [edited, setEdited] = useState(!!pendingRequest);
  const [channel, setChannel] = useState<"email" | "manual">(pendingRequest?.channel ?? "email");
  const [confirmed, setConfirmed] = useState(!!pendingRequest);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [frozen, setFrozen] = useState(!!pendingRequest);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [saved, setSaved] = useState<FollowUp | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const focusTarget = useRef<"subject" | "feedback" | null>(null);
  const [focusTicket, setFocusTicket] = useState(0);
  function focus(target: "subject" | "feedback") { focusTarget.current = target; setFocusTicket((n) => n + 1); }
  useEffect(() => {
    if (loading || saving || !dialog.current?.open) return;
    if (focusTarget.current === "subject") subjectInput.current?.focus();
    else if (focusTarget.current === "feedback") feedback.current?.focus();
    focusTarget.current = null;
  }, [focusTicket, loading, saving]);
  const lastActivity = context ? latestActivity([...context.history, ...activity], invoice.id) : undefined;
  // Both versions use the database's UTC timestamp serialization (including
  // microseconds). Prefer a newer server refresh without overwriting edits.
  const current = context && context.invoice.updated_at > invoice.updated_at ? context.invoice : invoice;
  const stale = !!context && current.updated_at !== context.invoice.updated_at;
  const eligible = eligibleReminder(current) && eligibleReminder(invoice);
  const draft = emailDraft(context?.client.billing_email, subject, body);
  const invalid = messageError(subject, body);
  const locked = frozen || !!saved || saving;
  function applyTemplate(next: ReminderTone, source = context) {
    if (!source) return;
    const last = latestReminder([...source.history, ...activity], invoice.id);
    const template = reminderTemplate(source.invoice, source.client.name, companyName, next, source.now.slice(0, 10), last);
    if (!template) return;
    setSourceLabel("Template"); setGenerated(false);
    setSubject(template.subject); setBody(template.body); setTone(next); setEdited(false); setPendingTone(null); setConfirmed(false);
  }
  async function refresh(older = false) {
    if (loadGate.current || saveGate.current) return;
    loadGate.current = true; setLoading(true); setError("");
    try {
      const response = await loadFollowUp(invoice.id, older ? context?.next ?? null : null);
      if (response.error || !response.context) { setNeedsRefresh(true); setError(response.error ?? "We couldn’t load this reminder. Please try again."); focus("feedback"); return; }
      const next = response.context;
      setContext(older && context ? { ...next, history: [...context.history, ...next.history].filter((row, index, list) => list.findIndex((item) => item.id === row.id) === index) } : next);
      setNeedsRefresh(false);
      if (!older && !frozenRef.current) setConfirmed(false);
      if (!initialised.current) {
        applyTemplate("Friendly", next); initialised.current = true;
        if (!emailDraft(next.client.billing_email, "test", "test").href) setChannel("manual");
        focus(eligibleReminder(next.invoice) ? "subject" : "feedback");
      } else {
        setMessage(older ? "Older activity loaded." : "Latest invoice and history loaded. Your edited message is kept; review it before sending or recording.");
      }
    } catch { setNeedsRefresh(true); setError("We couldn’t load this reminder. Your edits are kept. Try again."); focus("feedback"); }
    finally { loadGate.current = false; setLoading(false); }
  }
  useImperativeHandle(ref, () => ({ open() {
    if (!dialog.current?.open) dialog.current?.showModal();
    closeButton.current?.focus();
    if (!context || (!frozenRef.current && !saved)) void refresh();
  } }));
  function close() { dialog.current?.close(); onClose(); }
  async function copy(part: "subject" | "message") {
    try { await navigator.clipboard.writeText(part === "subject" ? subject : body); setError(""); setMessage(`${part === "subject" ? "Subject" : "Message"} copied. Send it yourself, then confirm below.`); }
    catch {
      setError(`Copy unavailable. Your ${part} is selected: press Ctrl+C (⌘+C on Mac), or use your device’s Copy menu.`);
      const input = part === "subject" ? subjectInput.current : bodyInput.current;
      input?.focus(); input?.select();
    }
  }
  async function generate() {
    if (!context || loadGate.current || saveGate.current || locked || stale || needsRefresh) return;
    loadGate.current = true;
    setLoading(true); setGenerating(true); setConfirmed(false); setError(""); setMessage("");
    try {
      const draft = await generateReminder(invoice.id, context.invoice.updated_at, tone, language, length);
      if (draft.error !== undefined) { setError(draft.error); setNeedsRefresh(true); return; }
      setSubject(draft.subject); setBody(draft.body); setSourceLabel(draft.source);
      setGenerated(true); setEdited(true); setPendingTone(null);
      setMessage([draft.source + " draft ready.", draft.reason, "Review before sending."].filter(Boolean).join(" "));
    } catch { setError("Generation was interrupted. Your current draft is kept."); }
    finally { loadGate.current = false; setLoading(false); setGenerating(false); }
  }
  async function record() {
    if (saveGate.current || loadGate.current || saved || !context || !confirmed || needsRefresh || context.historyError || recoveryError || (stale && !frozenRef.current)) return;
    if (invalid && !frozenRef.current) { setError(invalid); focus("feedback"); return; }
    requestId.current ??= crypto.randomUUID();
    const request = frozenRef.current ?? { requestId: requestId.current, invoiceId: invoice.id, version: current.updated_at, subject, body, channel, confirmed: true as const };
    // Persist before attempting the write. If storage is unavailable, fail
    // closed: a reload must never silently turn an uncertain save into a new ID.
    try { keepPendingReminder(sessionStorage, recoveryScope, request); onPendingChanged(); }
    catch { setError("We couldn’t keep this request safely in your tab. No new request was submitted. An earlier attempt may already be saved. Restore browser storage access and try again."); focus("feedback"); return; }
    frozenRef.current = request; setFrozen(true); saveGate.current = true; setSaving(true); setError(""); setMessage("");
    try {
      const result = await recordFollowUp(request);
      if (!result.record) {
        setError(result.error ?? "Save not confirmed. Retry safely with the same details.");
        // The database alone can prove the key unused. Refreshing a rejected
        // draft still reuses its operation ID; uncertain payloads stay frozen.
        if (result.reviewRequired) { frozenRef.current = null; setFrozen(false); setConfirmed(false); setNeedsRefresh(true); }
      } else {
        try { clearPendingReminder(sessionStorage, recoveryScope, request); onPendingChanged(); }
        catch { /* A retained key only replays this known successful record. */ }
        frozenRef.current = null; setFrozen(false);
        setSaved(result.record); setMessage("Reminder recorded as sent. This is your record, not a delivery receipt.");
        setContext((ctx) => ctx ? { ...ctx, now: result.record!.recorded_at, history: [result.record!, ...ctx.history].filter((row, index, list) => list.findIndex((item) => item.id === row.id) === index) } : ctx);
        onRecorded(result.record);
      }
    } catch { setError("The connection was interrupted. Retry this same record safely; it may already be saved."); }
    finally { saveGate.current = false; setSaving(false); focus("feedback"); }
  }
  return <dialog className="reminder-dialog" ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-intro`} onCancel={(event) => { event.preventDefault(); close(); }}
    onClose={() => { if (document.activeElement === document.body) onClose(); }}
    onKeyDown={(event) => {
      if (event.key !== "Tab") return;
      const items = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]');
      const visible = [...items].filter((el) => el.getClientRects().length);
      if (event.shiftKey && document.activeElement === visible[0]) { event.preventDefault(); visible.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === visible.at(-1)) { event.preventDefault(); visible[0]?.focus(); }
    }}>
    <div className="reminder-dialog-heading"><h2 id={`${id}-title`}>{saved ? "Reminder recorded" : eligible ? "Prepare reminder" : "Follow-up history"}</h2><button type="button" ref={closeButton} className="logout-button" onClick={close} aria-label="Close reminder"><X size={18} aria-hidden="true" /></button></div>
    <p id={`${id}-intro`}>Prepare and send the message yourself. Only your explicit confirmation creates a sent record.</p>
    {(error || message || (!eligible && context)) && <p ref={feedback} tabIndex={-1} className={error ? "form-error" : "form-message"} role={error ? "alert" : "status"}>{error || message || "This invoice does not need a payment reminder. Its recorded history is kept below."}</p>}
    {loading && <p role="status">{generating ? "Preparing reminder…" : "Loading invoice and recorded activity…"} </p>}
    {saving && <p role="status">Recording your sent confirmation…</p>}
    {frozen && !saving && !saved && <div className="reminder-retry"><p>Your record is not confirmed yet. Details are kept unchanged so you can check it safely.</p><button type="button" className="primary-button" disabled={loading || needsRefresh || !!context?.historyError || recoveryError} onClick={() => void record()}>Retry record safely</button>
      {context && (needsRefresh || context.historyError) && <button type="button" className="logout-button" disabled={loading} onClick={() => void refresh()}>Reload invoice and history</button>}</div>}
    {context && (needsRefresh || context.historyError || (stale && !saved)) && !frozen && <button type="button" className="logout-button" disabled={loading || saving} onClick={() => void refresh()}>Review latest invoice and history</button>}
    {!context && !loading && <button type="button" className="primary-button" onClick={() => void refresh()}>Try loading again</button>}
    {context && <>
      <div className="reminder-invoice-context"><strong>{context.client.name}</strong><span>{current.invoice_number} · Due {reminderDate(current.due_on)}</span><strong>{moneyMinor(outstandingMinor(current), current.currency)} ({current.currency}) outstanding</strong></div>
      {context.historyError && <p role="alert" className="form-error">{context.historyError}</p>}
      {stale && !frozen && !saved && <p className="form-error" role="alert">Invoice details changed. Review the latest invoice before sending or recording. Your edits are kept.</p>}
      {lastActivity && eligible && !saved && <p className="reminder-recent">Last recorded {confirmedReminder(lastActivity) ? "reminder" : "activity"} {contactAge(lastActivity.recorded_at, context.now)}. {confirmedReminder(lastActivity) && recentReminder(lastActivity.recorded_at, context.now) ? "Another reminder this soon may feel repetitive. You can still proceed if it’s appropriate." : "Review the recorded activity before contacting the client."}</p>}
      {(eligible || frozen) && <>
        {!saved && <>
        {!eligible && frozen && <p className="form-message">This invoice no longer needs a reminder. Retrying only checks your earlier record; it cannot create a new record for a paid invoice.</p>}
        <fieldset className="reminder-tones" disabled={locked || loading || needsRefresh || stale}><legend>Choose a tone</legend>{tones.map((item) => <label key={item}><input type="radio" name={`${id}-tone`} value={item} checked={tone === item} onChange={() => { setTone(item); setConfirmed(false); if (edited) setPendingTone(item); else applyTemplate(item); }} />{item}</label>)}</fieldset>
        {current.due_on < context.now.slice(0, 10) && <fieldset className="reminder-tones" disabled={locked || loading || needsRefresh || stale}>
          <legend>Draft options</legend>
          <label>Language <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>{["English","Arabic","Malay"].map((name) => <option key={name}>{name}</option>)}</select></label>
          <label>Length <select value={length} onChange={(e) => setLength(e.target.value as Length)}>{["Short","Detailed"].map((name) => <option key={name}>{name}</option>)}</select></label>
          <button type="button" className="logout-button" onClick={() => void generate()}>{generated ? "Regenerate reminder" : "Generate AI reminder"}</button>
          <span>{sourceLabel} draft{edited ? " · generating replaces the current text" : ""}</span>
        </fieldset>}
        {pendingTone && <p className="form-message">Your edits are kept. <button type="button" className="text-link" disabled={locked || loading || needsRefresh || stale} onClick={() => applyTemplate(pendingTone)}>Use {pendingTone} template</button> to replace them.</p>}
        <div className="form-field"><label htmlFor={`${id}-subject`}>Subject <span className="reminder-limit">200 characters maximum</span></label><input id={`${id}-subject`} ref={subjectInput} value={subject} maxLength={400} readOnly={locked} disabled={loading} onChange={(e) => { setSubject(e.target.value); setEdited(true); setConfirmed(false); }} /></div>
        <div className="form-field"><label htmlFor={`${id}-body`}>Message <span className="reminder-limit">10,000 characters maximum</span></label><textarea id={`${id}-body`} ref={bodyInput} dir="auto" value={body} maxLength={20000} rows={11} readOnly={locked} disabled={loading} onChange={(e) => { setBody(e.target.value); setEdited(true); setConfirmed(false); }} /></div>
        {invalid && <p className="csv-warning">{invalid}</p>}
        <div className="workspace-actions reminder-copy-actions"><button type="button" className="primary-button" disabled={loading || !!invalid || !eligible || needsRefresh || stale} onClick={() => void copy("message")}><Copy size={16} aria-hidden="true" /> Copy message</button><button type="button" className="logout-button" disabled={loading || !subject || !eligible || needsRefresh || stale} onClick={() => void copy("subject")}>Copy subject</button>
          {!invalid && eligible && !loading && !needsRefresh && !stale && <a className="logout-button" target="_blank" rel="noopener noreferrer" href={"https://wa.me/?text=" + encodeURIComponent(body)}>Open WhatsApp draft</a>}
          {draft.href && !invalid && eligible && !needsRefresh && !stale && <a className="logout-button" href={draft.href}><Mail size={16} aria-hidden="true" /> Open email draft</a>}</div>
        <p className="reminder-helper">{draft.reason}</p>
        {!saved && <section className="reminder-record" aria-label="Confirm a manually sent reminder">
          <h3>Sent it yourself?</h3><p>Record it only after you’ve sent it. Copying or opening a draft does not count as sending.</p>
          <div className="form-field"><label htmlFor={`${id}-channel`}>How did you send it?</label><select id={`${id}-channel`} value={channel} disabled={locked || loading || needsRefresh || stale} onChange={(e) => { setChannel(e.target.value as "email" | "manual"); setConfirmed(false); }}><option value="email">Email</option><option value="manual">Another manual channel</option></select></div>
          <label className="paid-confirmation"><input type="checkbox" checked={confirmed} disabled={locked || loading || !!context.historyError || needsRefresh || stale} onChange={(e) => setConfirmed(e.target.checked)} />I confirm I sent this exact subject and message myself</label>
          {(!frozen || saving) && <button type="button" className="primary-button" disabled={saving || loading || !confirmed || !!context.historyError || needsRefresh || recoveryError || (stale && !frozen) || (!!invalid && !frozen)} onClick={() => void record()}>{saving ? "Recording…" : "Mark as sent"}</button>}
        </section>}
        </>}
        {saved && <p className="reminder-recorded"><Check size={17} aria-hidden="true" />Recorded {historyDate(saved.recorded_at)} (UK time). You can close this reminder.</p>}
        {saved && eligible && <button type="button" className="logout-button" disabled={loading || saving} onClick={() => { setSaved(null); frozenRef.current = null; requestId.current = null; setFrozen(false); setConfirmed(false); setError(""); setMessage(""); initialised.current = false; void refresh(); }}>Prepare another reminder</button>}
      </>}
      <details className="reminder-history" open={!eligible || !!saved}><summary>Recorded activity ({context.history.length}{context.next ? "+" : ""})</summary><p>UK time. These are manual records, not delivery confirmations.</p>
        {!context.history.length && !context.historyError && <p>No follow-ups recorded for this invoice.</p>}
        {context.history.map((row) => <details className="reminder-history-entry" key={row.id}><summary>{historyDate(row.recorded_at)} · {row.channel === "manual" ? "Manual channel" : row.channel === "email" ? "Email" : "Phone"} · {confirmedReminder(row) ? "Recorded as sent" : row.outcome === "sent" ? "Previously recorded as sent" : row.outcome === "failed" ? "Failed attempt" : "Recorded note"}</summary><h3>{row.subject ?? "Recorded note (no subject)"}</h3><p>{row.note}</p></details>)}
        {context.next && <button type="button" className="logout-button" disabled={loading || saving} onClick={() => void refresh(true)}>Load older activity</button>}
      </details>
    </>}
    <button type="button" className={`${saved ? "primary-button" : "logout-button"} reminder-done`} onClick={close}>Done</button>
  </dialog>;
}
