import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { loadCurrentTranscript } from "@/lib/conversations";
import { prisma } from "@/lib/prisma.client";
import { AGENTA_SLUG } from "@/lib/data/registry";

export const dynamic = "force-dynamic";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  const session = await getSessionUser({ touch: false });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: PRIVATE_NO_STORE });
  }

  const { searchParams } = new URL(req.url);
  const agentSlug = searchParams.get("agentSlug") || AGENTA_SLUG;

  const transcript = await loadCurrentTranscript(session.dbUser.id, agentSlug);

  return NextResponse.json(
    {
      conversationId: transcript.id,
      agentSlug: transcript.agentSlug,
      messages: transcript.messages.map((m) => ({
        role: m.role,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      })),
    },
    { headers: PRIVATE_NO_STORE },
  );
}

export async function DELETE(req: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const agentSlug = searchParams.get("agentSlug") || AGENTA_SLUG;

  const conversation = await prisma.conversation.create({
    data: { userId: session.dbUser.id, agentSlug },
  });

  return NextResponse.json({
    conversationId: conversation.id,
    agentSlug: conversation.agentSlug,
  });
}
