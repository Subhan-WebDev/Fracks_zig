"use client";

import { useState } from "react";

export function QueryPanel({ title, defaultContract = "", defaultMessage = "{}" }: {
  title: string; defaultContract?: string; defaultMessage?: string;
}) {
  const [contract, setContract] = useState(defaultContract);
  const [message, setMessage] = useState(defaultMessage);
  const [result, setResult] = useState("");
  async function query() {
    try {
      const response = await fetch("/api/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contract, msg: JSON.parse(message) }),
      });
      const body = await response.json();
      setResult(JSON.stringify(body, null, 2));
    } catch (cause) {
      setResult(cause instanceof Error ? cause.message : "Query failed");
    }
  }
  return <div className="card stack">
    <div><h2>{title}</h2><p>Read directly from ZIGChain RPC. No indexer or database is used.</p></div>
    <label>Contract address<input className="input mono" value={contract} onChange={e => setContract(e.target.value)} placeholder="zig1…" /></label>
    <label>Query message<textarea className="textarea" value={message} onChange={e => setMessage(e.target.value)} /></label>
    <button className="button secondary" onClick={query}>Run chain query</button>
    {result && <pre className="textarea">{result}</pre>}
  </div>;
}
