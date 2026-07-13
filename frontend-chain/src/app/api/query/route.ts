import { NextRequest, NextResponse } from "next/server";
import { CosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { chainConfig } from "@/lib/config";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { contract?: string; msg?: Record<string, unknown> };
    if (!body.contract || !body.msg) {
      return NextResponse.json({ error: "contract and msg are required" }, { status: 400 });
    }
    const client = await CosmWasmClient.connect(chainConfig.rpcEndpoint);
    const result = await client.queryContractSmart(body.contract, body.msg);
    return NextResponse.json({ result });
  } catch (cause) {
    return NextResponse.json(
      { error: cause instanceof Error ? cause.message : "Query failed" },
      { status: 500 },
    );
  }
}
