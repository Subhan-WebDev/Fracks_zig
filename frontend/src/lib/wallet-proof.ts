import { apiFetch } from "./backend";

type ArbitrarySigner = {
  signArbitrary: (
    chainId: string,
    signer: string,
    data: string,
  ) => Promise<{ pub_key: { value: string }; signature: string }>;
};

export async function verifyConnectedWallet(walletAddress: string) {
  const challenge = await apiFetch<{
    challengeId: string;
    message: string;
    expiresAt: string;
  }>("/auth/wallet/challenge", {
    method: "POST",
    body: JSON.stringify({ walletAddress }),
  });
  const browser = window as typeof window & {
    keplr?: ArbitrarySigner;
    leap?: ArbitrarySigner;
  };
  const signer = browser.keplr ?? browser.leap;
  if (!signer?.signArbitrary) {
    throw new Error("The connected wallet does not support ADR-36 ownership signatures");
  }
  const signed = await signer.signArbitrary(
    process.env.NEXT_PUBLIC_ZIGCHAIN_CHAIN_ID || "zig-test-2",
    walletAddress,
    challenge.message,
  );
  return apiFetch<{ verified: true; walletAddress: string }>("/auth/wallet/verify", {
    method: "POST",
    body: JSON.stringify({
      challengeId: challenge.challengeId,
      publicKey: signed.pub_key.value,
      signature: signed.signature,
    }),
  });
}
