import { createClient } from "@/lib/supabase/server";
import { upsertUser } from "@/lib/auth/upsert-user";
import { prisma } from "@/lib/prisma.client";

export async function getSessionUser(options?: { touch?: boolean }) {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  if (options?.touch === false) {
    const existing = await prisma.user.findUnique({ where: { supabaseId: user.id } });
    if (existing) return { supabaseUser: user, dbUser: existing };
  }

  const dbUser = await upsertUser(user);
  return { supabaseUser: user, dbUser };
}
