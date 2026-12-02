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
    <label htmlFor={id}>Ask in English, Arabic or Malay</label>
    <p id={id + "-hint"}>Ask about your collections. Leave out names and invoice identifiers.</p>
    <div>
      <input id={id} name="question" dir="auto" aria-describedby={id + "-hint"} maxLength={300} value={question} onChange={event => setQuestion(event.target.value)} disabled={pending} required />
      <button type="submit" className="primary-button" disabled={pending}>{pending ? "Finding an answer…" : "Ask Copilot"}</button>
    </div>
    <div role="status">
      {result && ("error" in result ? result.error : <>
        <span>{result.source} · </span>
        <Link className="auth-link" href={`/copilot?question=${result.intent}`}>{collectionQuestions[result.intent]}</Link>
      </>)}
    </div>
  </form>;
}
