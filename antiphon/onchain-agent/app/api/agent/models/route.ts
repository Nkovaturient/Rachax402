import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { publicModelOptions } from "@/lib/models/catalog";
import { isHostedModelConfigured } from "@/lib/models/provider";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    models: publicModelOptions(isHostedModelConfigured("claude-sonnet-4-6")),
  });
}
