"use client";

import { SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { GasPrice } from "@cosmjs/stargate";
import { chainConfig } from "@/lib/config";
import type { ChainIntent } from "@/lib/intent";

declare global {
  interface Window {
    keplr?: { enable: (chainId: string) => Promise<void>; getOfflineSigner: (chainId: string) => Promise<unknown> };
  }
}

export async function connectWallet() {
  if (!window.keplr) throw new Error("Keplr extension was not found.");
  await window.keplr.enable(chainConfig.chainId);
  const signer = window.keplr.getOfflineSigner(chainConfig.chainId) as unknown as Parameters<typeof SigningCosmWasmClient.connectWithSigner>[1];
  const [account] = await signer.getAccounts();
  const client = await SigningCosmWasmClient.connectWithSigner(chainConfig.rpcEndpoint, signer, {
    gasPrice: GasPrice.fromString(`0.025${chainConfig.denom}`),
  });
  return { client, address: account.address };
}

export async function signIntent(intent: ChainIntent) {
  const { client, address } = await connectWallet();
  if (intent.kind === "instantiate") {
    return client.instantiate(address, intent.codeId, intent.msg, intent.label, "auto");
  }
  return client.execute(address, intent.contract, intent.msg, "auto");
}
