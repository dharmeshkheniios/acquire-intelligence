"use client";

import { useId, useState } from "react";
import { Sparkles } from "lucide-react";
import { initialProperties, money, type Property } from "./data";
import { evaluateResearchProperty, useWorkspace } from "./lib/cloud";
import type { PropertyAssessment as Review } from "./lib/property-assessment";

export default function PropertyAssessment({ property }: { property: Property }) {
  const { mode, verifiedEmail } = useWorkspace();
  const title = useId();
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const eligible = initialProperties.some(item => item.id === property.id && item.address === property.address);
  if (mode === "demo" || !eligible) return null;

  async function evaluate() {
    setBusy(true);
    setMessage("");
    try {
      const result = await evaluateResearchProperty(property.id);
      if (result.status === "ready") {
        setReview(result.assessment);
      } else {
        setMessage(result.status === "pending" ? "An assessment is in progress. Try again shortly." : "Gemini is temporarily unavailable. Try again in a minute.");
      }
    } catch {
      setMessage("The assessment could not be loaded. Check your sign-in and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel mb-4" aria-labelledby={title}>
      <div className="panelhead">
        <h2 id={title}>Gemini property assessment</h2>
        <button className="btn" type="button" disabled={busy || !verifiedEmail} onClick={() => void evaluate()}>
          <Sparkles size={17} aria-hidden="true"/> {busy ? "Assessing…" : review ? "Check assessment" : "Assess with Gemini"}
        </button>
      </div>
      <div className="panelbody stack">
        <p className="muted m-0">Gemini reviews Acquire’s matched sales, listing evidence and NSW market data.</p>
        {!verifiedEmail && <p className="note m-0">Sign in with Google or a verified Firebase account to assess this property.</p>}
        <div role="status">{busy ? "Reviewing property evidence…" : message}</div>
        {review && <div className="stack">
          <div className="callout">
            <strong>{review.evidenceConfidence}</strong> · {review.comparableSales} reviewed comparable sales
            {review.localPriceIndication && <p className="mt-2 mb-0"><b>{money(review.localPriceIndication.low)} to {money(review.localPriceIndication.high)}</b> · indicative as-is screening range</p>}
          </div>
          <p className="m-0">{review.summary}</p>
          <div><h3>Pricing evidence</h3><p className="m-0">{review.pricing}</p></div>
          <div><h3>What to verify</h3>
            <ul className="list-disc pl-5">{review.dueDiligence.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </div>
          <div><h3>Source figures</h3>
            {review.sources.filter(source => review.sourceIds.includes(source.id)).map(source => (
              <div className="costline" key={source.id}>
                <span>{source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.label} ↗</a> : source.label} · {source.observed}</span>
                <strong>{money(source.amount)}{source.id === "postcode-rent" ? "/week" : ""}</strong>
              </div>
            ))}
          </div>
          <p className="note m-0">AI evidence review · {review.model} · {new Intl.DateTimeFormat("en-AU", {
            dateStyle: "medium", timeStyle: "short", timeZone: "Australia/Sydney",
          }).format(new Date(review.assessedAt))} Sydney time</p>
        </div>}
      </div>
    </section>
  );
}
