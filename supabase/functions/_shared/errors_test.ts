import { assertEquals } from "jsr:@std/assert@1.0.14";

import { handledError } from "./errors.ts";

Deno.test("maps a live Mercado Pago credential in test mode to a safe setup error", async () => {
  const response = handledError(
    new Request("https://example.com"),
    new Error(
      "mercado_pago_payment_failed:401:unauthorized Unauthorized use of live credentials",
    ),
  );

  assertEquals(response.status, 503);
  assertEquals(await response.json(), {
    error: {
      code: "mercado_pago_test_credentials_required",
      message: "O Mercado Pago está usando uma credencial de produção no ambiente de teste. Configure as credenciais de teste.",
    },
  });
});

