import { assertEquals } from "jsr:@std/assert@1.0.14";

import { corsHeaders } from "./http.ts";

Deno.test("allows the current HTTPS web portal origin by default", () => {
  const previous = Deno.env.get("COMMERCIAL_ALLOWED_ORIGINS");
  try {
    Deno.env.delete("COMMERCIAL_ALLOWED_ORIGINS");
    const headers = corsHeaders(new Request(
      "https://resumoselect.vercel.app/#/conta",
      { headers: { origin: "https://resumoselect.vercel.app" } },
    ));
    assertEquals(
      new Headers(headers).get("access-control-allow-origin"),
      "https://resumoselect.vercel.app",
    );
  } finally {
    if (previous === undefined) Deno.env.delete("COMMERCIAL_ALLOWED_ORIGINS");
    else Deno.env.set("COMMERCIAL_ALLOWED_ORIGINS", previous);
  }
});

Deno.test("allows the local Vite web portal origin by default", () => {
  const previous = Deno.env.get("COMMERCIAL_ALLOWED_ORIGINS");
  try {
    Deno.env.delete("COMMERCIAL_ALLOWED_ORIGINS");
    const headers = corsHeaders(new Request(
      "http://localhost:4173/auth/callback",
      { headers: { origin: "http://localhost:4173" } },
    ));
    assertEquals(
      new Headers(headers).get("access-control-allow-origin"),
      "http://localhost:4173",
    );
  } finally {
    if (previous === undefined) Deno.env.delete("COMMERCIAL_ALLOWED_ORIGINS");
    else Deno.env.set("COMMERCIAL_ALLOWED_ORIGINS", previous);
  }
});
