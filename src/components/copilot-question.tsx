"use client";
import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { collectionQuestions } from "@/lib/collection";
import { classifyCollectionQuestion } from "@/lib/workspace/copilot-actions";

export function CopilotQuestion() {
  const [result, action, pending] = useActionState(classifyCollectionQuestion, null);
  const id = useId();
  const [question, setQuestion] = useState("");
  return <form action={action} className="panel collection-panel copilot-question" aria-busy={pending}>
    <label htmlFor={id}>Ask Copilot</label>
    <p id={id + "-hint"}>Try “How are you?”, “What’s new?” or “What should we do today?” Leave out names and invoice identifiers.</p>
    <div>
      <input id={id} name="question" aria-describedby={id + "-hint"} maxLength={300} value={question} onChange={event => setQuestion(event.target.value)} disabled={pending} required />
      <button type="submit" className="primary-button" disabled={pending}>{pending ? "Finding an answer…" : "Ask Copilot"}</button>
    </div>
    <div className="copilot-reply" role="status" aria-atomic="true">
      {result && ("error" in result ? result.error : <>
        <p className="copilot-reply-text">{result.reply}</p>
        {result.intent && <p>{result.source && <span>{result.source} · </span>}<Link className="auth-link" href={`/copilot?question=${result.intent}`}>{collectionQuestions[result.intent]}</Link></p>}
      </>)}
    </div>
  </form>;
}
