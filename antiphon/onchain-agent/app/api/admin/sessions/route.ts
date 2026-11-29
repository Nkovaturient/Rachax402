import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth/is-admin";
import { prisma } from "@/lib/prisma.client";

export async function GET(req: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const agentSlug = url.searchParams.get("agentSlug");
  const limit = parseInt(url.searchParams.get("limit") || "20", 10);
  const offset = parseInt(url.searchParams.get("offset") || "0", 10);

  const where = agentSlug ? { agentSlug } : {};

  const [sessions, total] = await Promise.all([
    prisma.sessionLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
      select: {
        id: true,
        conversationId: true,
        agentSlug: true,
        releaseId: true,
        sentryTraceId: true,
        entireCheckpointId: true,
        entireOriginUrl: true,
        metrics: true,
        createdAt: true,
      },
    }),
    prisma.sessionLog.count({ where }),
  ]);

  return NextResponse.json({
    sessions,
    total,
    limit,
    offset,
    hasMore: offset + limit < total,
  });
}
