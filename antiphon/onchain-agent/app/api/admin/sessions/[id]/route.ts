import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth/is-admin";
import { prisma } from "@/lib/prisma.client";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;

  const session = await prisma.sessionLog.findUnique({
    where: { id },
    select: {
      id: true,
      conversationId: true,
      agentSlug: true,
      releaseId: true,
      sentryTraceId: true,
      entireCheckpointId: true,
      entireOriginUrl: true,
      events: true,
      metrics: true,
      createdAt: true,
    },
  });

  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json(session);
}
