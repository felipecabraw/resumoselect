import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.14";
import { parseDeviceInput, parseLicenseInput } from "./input.ts";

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
    () => parseLicenseInput({ deviceHash: "../device" }),
    Error,
    "invalid_device_hash",
  );
});
