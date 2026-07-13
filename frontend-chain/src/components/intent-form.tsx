"use client";

import { useState } from "react";
import { signIntent } from "@/lib/wallet";
import type { ChainIntent } from "@/lib/intent";

export function IntentButton({ intent, children }: { intent: ChainIntent; children: React.ReactNode }) {
  const [status, setStatus] = useState("");
  async function submit() {
    try {
      setStatus("Requesting wallet signature…");
      const tx = await signIntent(intent);
      const result = tx as { transactionHash?: string; contractAddress?: string };
      const hash = result.transactionHash ?? result.contractAddress ?? "confirmed";
      setStatus(`Confirmed: ${hash}`);
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : "Transaction failed");
    }
  }
  return <div className="stack">
    <button className="button" onClick={submit}>{children}</button>
    {status && <span className="mono">{status}</span>}
  </div>;
}
