import { cookies } from "next/headers";
import { AUTH_SESSION_COOKIE } from "./auth-session-cookie";
import { isDeveloperEmail, isOwnerEmail } from "./owner";
import {
  syllabusTier,
  type SyllabusTier,
} from "./syllabus";
import {
  createSupabaseUserClient,
  getRequestUser,
  getUserPlanFromProfile,
  type RequestUser,
} from "./supabase/server";

/**
 * Syllabus access for the signed-in session.
 * No token, an unverified token, or a plan we cannot read becomes guest or free.
 * Locked chapters stay closed in those cases. The first chapter does not need this.
 */
export async function syllabusTierForUser(auth: RequestUser | null): Promise<SyllabusTier> {
  if (!auth) {
    return "guest";
  }

  const owner = isOwnerEmail(auth.user.email) || isDeveloperEmail(auth.user.email);

  if (owner) {
    return "pro";
  }

  const plan = await getUserPlanFromProfile(auth.supabase, auth.user.id);
  return syllabusTier({ signedIn: true, owner: false, plan });
}

async function tierForToken(token: string | null | undefined): Promise<SyllabusTier> {
  if (!token) {
    return "guest";
  }

  const supabase = createSupabaseUserClient(token);

  if (!supabase) {
    return "guest";
  }

  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    return "guest";
  }

  return syllabusTierForUser({ user: data.user, token, supabase });
}

/** Page render: the httpOnly session cookie, never a plan sent by the browser. */
export async function readSyllabusTier(): Promise<SyllabusTier> {
  const cookieStore = await cookies();
  return tierForToken(cookieStore.get(AUTH_SESSION_COOKIE)?.value);
}

/** API render: bearer token or the same session cookie. */
export async function readSyllabusTierFromRequest(request: Request): Promise<SyllabusTier> {
  return syllabusTierForUser(await getRequestUser(request));
}
