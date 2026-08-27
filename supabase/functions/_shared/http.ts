const DEFAULT_ALLOWED_ORIGINS = [
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
  "http://localhost:1420",
  "http://127.0.0.1:1420",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "https://resumoselect-frnszy9vp-felipecabraws-projects.vercel.app",
  "https://resumoselect-2ifxwbybm-felipecabraws-projects.vercel.app",
  "https://resumoselect-e9lwuji20-felipecabraws-projects.vercel.app",
  "https://resumoselect-xi6vzbtsb-felipecabraws-projects.vercel.app",
  "https://resumoselect.vercel.app",
];

function allowedOrigins(): string[] {
  const configured = Deno.env.get("COMMERCIAL_ALLOWED_ORIGINS");
  if (!configured) return DEFAULT_ALLOWED_ORIGINS;

  return configured
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function corsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("origin");
  const allowed = allowedOrigins();
  const selectedOrigin = origin && allowed.includes(origin)
    ? origin
    : allowed[0];

  return {
    "access-control-allow-origin": selectedOrigin,
    "access-control-allow-headers":
      "authorization, apikey, content-type, x-client-info",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
}

export function jsonResponse(
  request: Request,
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export function preflightResponse(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export function errorResponse(
  request: Request,
  status: number,
  code: string,
  message: string,
): Response {
  return jsonResponse(request, { error: { code, message } }, status);
}

export function methodGuard(request: Request): Response | null {
  if (request.method === "OPTIONS") return preflightResponse(request);
  if (request.method !== "POST") {
    return errorResponse(request, 405, "method_not_allowed", "Use POST.");
  }
  return null;
}
