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

export function optionalBooleanEnv(name: string, fallback = false): boolean {
  const value = Deno.env.get(name)?.trim().toLowerCase();
  if (!value) return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Invalid boolean environment variable: ${name}`);
}

export function optionalIntegerEnv(
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = Deno.env.get(name)?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`Invalid integer environment variable: ${name}`);
  }
  return value;
}
