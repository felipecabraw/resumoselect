import {
  assertEquals,
  assertThrows,
} from "jsr:@std/assert@1.0.14";

import { parseCheckoutInput, parseWebPaymentInput } from "./input.ts";

const requestId = "10000000-0000-4000-8000-000000000001";

Deno.test("checkout input accepts an ephemeral Mercado Pago card token", () => {
  assertEquals(parseCheckoutInput({
    requestId,
    plan: "monthly",
    cardTokenId: "card-token-1234567890abcdef",
  }), {
    requestId,
    plan: "monthly",
    cardTokenId: "card-token-1234567890abcdef",
  });
});

Deno.test("checkout input normalizes a missing card token to null", () => {
  assertEquals(parseCheckoutInput({ requestId, plan: "annual" }), {
    requestId,
    plan: "annual",
    cardTokenId: null,
  });
});

Deno.test("checkout input rejects malformed card tokens", () => {
  assertThrows(
    () => parseCheckoutInput({ requestId, plan: "monthly", cardTokenId: "short" }),
    Error,
    "invalid_card_token",
  );
});

Deno.test("web payment input accepts the Payment Brick card payload", () => {
  assertEquals(parseWebPaymentInput({
    requestId,
    token: "card-token-1234567890abcdef",
    paymentMethodId: "master",
    issuerId: "123",
    installments: 12,
    identificationType: "CPF",
    identificationNumber: "123.456.789-09",
  }), {
    requestId,
    token: "card-token-1234567890abcdef",
    paymentMethodId: "master",
    issuerId: "123",
    installments: 12,
    identificationType: "CPF",
    identificationNumber: "12345678909",
  });
});

Deno.test("web payment input rejects an invalid identification number", () => {
  assertThrows(
    () => parseWebPaymentInput({
      requestId,
      token: "card-token-1234567890abcdef",
      paymentMethodId: "master",
      installments: 1,
      identificationType: "CPF",
      identificationNumber: "123",
    }),
    Error,
    "invalid_payment_payer",
  );
});
