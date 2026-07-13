"use client";

import { useState } from "react";
import { connectWallet } from "@/lib/wallet";

export function WalletButton() {
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  async function connect() {
    try {
      setError("");
      const wallet = await connectWallet();
      setAddress(wallet.address);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Wallet connection failed");
    }
  }
  return <div className="row">
    {error && <span className="badge bad">{error}</span>}
    <button className="button secondary" onClick={connect}>
      {address ? `${address.slice(0, 10)}…${address.slice(-5)}` : "Connect Keplr"}
    </button>
  </div>;
}
