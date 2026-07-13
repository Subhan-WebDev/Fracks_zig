import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

const backendOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000").origin;
  } catch {
    return "http://localhost:4000";
  }
})();

const publicOrigin = (value: string, fallback: string) => {
  try {
    return new URL(value || fallback).origin;
  } catch {
    return new URL(fallback).origin;
  }
};

const zigchainRpcOrigin = publicOrigin(
  process.env.NEXT_PUBLIC_ZIGCHAIN_RPC || "",
  "https://public-zigchain-testnet-rpc.numia.xyz",
);
const zigchainRestOrigin = publicOrigin(
  process.env.NEXT_PUBLIC_ZIGCHAIN_REST || "",
  "https://public-zigchain-testnet-lcd.numia.xyz",
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: {
    root: frontendRoot,
  },
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        {
          key: "Content-Security-Policy",
          value: `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob: https:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'self' ${backendOrigin} ${zigchainRpcOrigin} ${zigchainRestOrigin} wss:;`,
        },
      ],
    }];
  },
  async rewrites() {
    return [
      {
        source: "/api/rpc/:path*",
        destination: "https://public-zigchain-testnet-rpc.numia.xyz/:path*",
      },
      {
        source: "/api/rest/:path*",
        destination: "https://public-zigchain-testnet-lcd.numia.xyz/:path*",
      },
    ];
  },
  env: {
    NEXT_PUBLIC_ZIGCHAIN_RPC:
      process.env.NEXT_PUBLIC_ZIGCHAIN_RPC || "/api/rpc", // Use proxy
    NEXT_PUBLIC_ZIGCHAIN_CHAIN_ID:
      process.env.NEXT_PUBLIC_ZIGCHAIN_CHAIN_ID || "zig-test-2",
    NEXT_PUBLIC_CONTRACT_ADDRESS: process.env.NEXT_PUBLIC_CONTRACT_ADDRESS,
    NEXT_PUBLIC_SITE_URL:
      process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  },
};

export default nextConfig;
