import { NextRequest, NextResponse } from "next/server";
import { buildIntent } from "@/lib/intent";

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await params;
    const input = await request.json() as Record<string, unknown>;
    return NextResponse.json({ intent: buildIntent(action, input) });
  } catch (cause) {
    return NextResponse.json(
      { error: cause instanceof Error ? cause.message : "Could not build transaction" },
      { status: 400 },
    );
  }
}
