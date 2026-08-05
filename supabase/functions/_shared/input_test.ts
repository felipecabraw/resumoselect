import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.14";
import {
  parseCheckoutInput,
  parseDeviceInput,
  parseLicenseInput,
} from "./input.ts";

Deno.test("normalizes a valid device payload", () => {
  const hash = "A".repeat(64);
  assertEquals(
    parseDeviceInput({
      deviceHash: hash,
      displayName: "  Meu computador  ",
    }),
    {
      deviceHash: hash.toLowerCase(),
      displayName: "Meu computador",
    },
  );
});

Deno.test("rejects malformed hashes and blank device names", () => {
  assertThrows(
    () => parseDeviceInput({ deviceHash: "unsafe", displayName: "PC" }),
    Error,
    "invalid_device_hash",
  );
  assertThrows(
    () => parseDeviceInput({ deviceHash: "a".repeat(64), displayName: " " }),
    Error,
    "invalid_display_name",
  );
  assertThrows(
    () =>
      parseLicenseInput({
        deviceHash: "../device",
        requestId: "10000000-0000-4000-8000-000000000001",
      }),
    Error,
    "invalid_device_hash",
  );
  assertThrows(
    () =>
      parseLicenseInput({
        deviceHash: "a".repeat(64),
        requestId: "not-a-uuid",
      }),
    Error,
    "invalid_request_id",
  );
});

Deno.test("accepts an idempotent license request identifier", () => {
  assertEquals(
    parseLicenseInput({
      deviceHash: "A".repeat(64),
      requestId: "10000000-0000-4000-8000-000000000001",
    }),
    {
      deviceHash: "a".repeat(64),
      requestId: "10000000-0000-4000-8000-000000000001",
    },
  );
});

Deno.test("requires a UUID idempotency key for checkout creation", () => {
  assertEquals(
    parseCheckoutInput({
      requestId: "10000000-0000-4000-8000-000000000001",
      plan: "annual",
    }),
    {
      requestId: "10000000-0000-4000-8000-000000000001",
      plan: "annual",
    },
  );
  assertThrows(
    () => parseCheckoutInput({ requestId: "reutilizavel" }),
    Error,
    "invalid_request_id",
  );
  assertThrows(
    () =>
      parseCheckoutInput({
        requestId: "10000000-0000-4000-8000-000000000001",
        plan: "custom",
      }),
    Error,
    "invalid_commercial_plan",
  );
});
