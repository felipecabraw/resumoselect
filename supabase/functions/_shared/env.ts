export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function supabasePublishableKey(): string {
  const keysJson = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")?.trim();
  if (keysJson) {
    const keys = JSON.parse(keysJson) as Record<string, unknown>;
    const preferred = keys.default;
    if (typeof preferred === "string" && preferred.trim()) {
      return preferred.trim();
    }
    const first = Object.values(keys).find(
      (value): value is string =>
        typeof value === "string" && Boolean(value.trim()),
    );
    if (first) return first.trim();
  }

  const key = Deno.env.get("SUPABASE_PUBLISHABLE_KEY")?.trim() ??
    Deno.env.get("SUPABASE_ANON_KEY")?.trim();
  if (!key) {
    throw new Error("Missing Supabase publishable key");
  }
  return key;
}

export function supabaseSecretKey(): string {
  const keysJson = Deno.env.get("SUPABASE_SECRET_KEYS")?.trim();
  if (keysJson) {
    const keys = JSON.parse(keysJson) as Record<string, unknown>;
    const preferred = keys.default;
    if (typeof preferred === "string" && preferred.trim()) {
      return preferred.trim();
    }
    const first = Object.values(keys).find(
      (value): value is string =>
        typeof value === "string" && Boolean(value.trim()),
    );
    if (first) return first.trim();
  }

  const key = Deno.env.get("SUPABASE_SECRET_KEY")?.trim() ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  if (!key) throw new Error("Missing Supabase secret key");
  return key;
}
