import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import { requiredEnv, supabaseSecretKey } from "./env.ts";

export function createAdminClient(): SupabaseClient {
  return createClient(requiredEnv("SUPABASE_URL"), supabaseSecretKey(), {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

function bearerToken(request: Request): string {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) throw new Error("missing_bearer_token");
  return match[1];
}

export async function requireUser(
  request: Request,
  admin: SupabaseClient,
): Promise<User> {
  const token = bearerToken(request);
  const { data, error } = await admin.auth.getUser(token);

  if (error || !data.user || data.user.is_anonymous) {
    throw new Error("invalid_user_token");
  }

  return data.user;
}
