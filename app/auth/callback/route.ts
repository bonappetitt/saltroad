import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { siteUrl } from "@/lib/env";
import { safePath } from "@/lib/safe-path";
import { supabaseServer } from "@/lib/supabase/server";

/** Where links in Supabase's confirmation and password-reset emails land. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams, db = await supabaseServer();
  const code = p.get("code"), token_hash = p.get("token_hash"), type = p.get("type") as EmailOtpType | null;
  const { error } = code ? await db.auth.exchangeCodeForSession(code)
    : token_hash && type ? await db.auth.verifyOtp({ token_hash, type }) : { error: new Error("no code") };
  return NextResponse.redirect(`${siteUrl()}${error ? "/login?link=expired" : safePath(p.get("next"))}`);
}
