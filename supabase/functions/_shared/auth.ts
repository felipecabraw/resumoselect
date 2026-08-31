import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import {
  requiredEnv,
  supabasePublishableKey,
  supabaseSecretKey,
} from "./env.ts";

export function createRequestClient(request: Request): SupabaseClient {
  const token = bearerToken(request);
  return createClient(
    requiredEnv("SUPABASE_URL"),
    supabasePublishableKey(),
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
      global: {
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  );
}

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
  client: SupabaseClient,
): Promise<User> {
  const token = bearerToken(request);
  const { data, error } = await client.auth.getUser(token);

  if (error || !data.user || data.user.is_anonymous) {
    throw new Error("invalid_user_token");
  }

  return data.user;
}
