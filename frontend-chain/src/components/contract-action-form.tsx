"use client";

import { useMemo, useState } from "react";
import { signIntent } from "@/lib/wallet";
import type { ChainIntent } from "@/lib/intent";

type Field = { key: string; label: string; placeholder?: string; value?: string; type?: "text" | "number" | "json" };

export function ContractActionForm({ title, action, fields, note }: {
  title: string; action: string; fields: Field[]; note?: string;
}) {
  const defaults = useMemo(() => Object.fromEntries(fields.map(field => [field.key, field.value ?? ""])), [fields]);
  const [values, setValues] = useState<Record<string, string>>(defaults);
  const [status, setStatus] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      setStatus("Preparing message…");
      const payload: Record<string, unknown> = {};
      for (const field of fields) {
        const raw = values[field.key] ?? "";
        payload[field.key] = field.type === "json" && raw ? JSON.parse(raw) : raw;
      }
      const response = await fetch(`/api/intents/${action}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to build transaction");
      setStatus("Requesting wallet signature…");
      const tx = await signIntent(body.intent as ChainIntent);
      const result = tx as { transactionHash?: string; contractAddress?: string };
      setStatus(result.transactionHash ? `Confirmed: ${result.transactionHash}` : `Created: ${result.contractAddress ?? "contract"}`);
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : "Transaction failed");
    }
  }
  return <form className="card stack" onSubmit={submit}>
    <div><h2>{title}</h2>{note && <p>{note}</p>}</div>
    {fields.map(field => <label key={field.key}>{field.label}
      {field.type === "json"
        ? <textarea className="textarea" value={values[field.key] ?? ""} placeholder={field.placeholder} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} />
        : <input className="input" type={field.type === "number" ? "number" : "text"} value={values[field.key] ?? ""} placeholder={field.placeholder} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} />}
    </label>)}
    <button className="button" type="submit">{title}</button>
    {status && <span className="mono">{status}</span>}
  </form>;
}
