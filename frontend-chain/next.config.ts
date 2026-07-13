import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID ?? "zig-test-2",
    NEXT_PUBLIC_RPC_ENDPOINT:
      process.env.NEXT_PUBLIC_RPC_ENDPOINT ??
      "https://public-zigchain-testnet-rpc.numia.xyz/",
    NEXT_PUBLIC_DENOM: process.env.NEXT_PUBLIC_DENOM ?? "uzig",
  },
};

export default nextConfig;
