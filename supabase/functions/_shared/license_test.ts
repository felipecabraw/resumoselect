import { assert, assertEquals } from "jsr:@std/assert@1.0.14";
import {
  base64Url,
  buildLicenseClaims,
  type PreparedLicense,
  signLicense,
} from "./license.ts";

Deno.test("base64Url produces an unpadded URL-safe value", () => {
  assertEquals(base64Url(new Uint8Array([251, 255, 239])), "-__v");
});

function preparedLicense(state = "trialing"): PreparedLicense {
  return {
    license_id: "10000000-0000-0000-0000-000000000001",
    user_id: "20000000-0000-0000-0000-000000000002",
    device_id: "30000000-0000-0000-0000-000000000003",
    device_hash: "a".repeat(64),
    state,
    issued_at: "2026-01-01T00:00:00Z",
    expires_at: "2026-01-08T00:00:00Z",
  };
}

Deno.test("buildLicenseClaims matches the Rust license contract", () => {
  assertEquals(buildLicenseClaims(preparedLicense(), "test-key"), {
    v: 1,
    kid: "test-key",
    jti: "10000000-0000-0000-0000-000000000001",
    sub: "20000000-0000-0000-0000-000000000002",
    device_id: "a".repeat(64),
    product: "resumoselect-pro",
    source: "trial",
    features: ["pro"],
    iat: 1767225600,
    nbf: 1767225600,
    exp: 1767830400,
    server_time: 1767225600,
  });
});

Deno.test("maps every entitlement state to a supported license source", () => {
  assertEquals(
    buildLicenseClaims(preparedLicense("trialing"), "key").source,
    "trial",
  );
  assertEquals(
    buildLicenseClaims(preparedLicense("active"), "key").source,
    "subscription",
  );
  assertEquals(
    buildLicenseClaims(preparedLicense("grace_period"), "key").source,
    "subscription",
  );
  assertEquals(
    buildLicenseClaims(preparedLicense("owner"), "key").source,
    "owner",
  );
  assertEquals(
    buildLicenseClaims(preparedLicense("founder"), "key").source,
    "founder",
  );
  assertEquals(
    buildLicenseClaims(preparedLicense("launch_free"), "key").source,
    "launch",
  );
  assertEquals(
    buildLicenseClaims(preparedLicense("support"), "key").source,
    "support",
  );
});

Deno.test("signLicense returns only a payload and verifiable signature", async () => {
  const keyPair = await crypto.subtle.generateKey(
    { name: "Ed25519" },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", keyPair.privateKey),
  );
  let binary = "";
  for (const byte of pkcs8) binary += String.fromCharCode(byte);

  Deno.env.set("LICENSE_SIGNING_PRIVATE_KEY", btoa(binary));
  Deno.env.set("LICENSE_SIGNING_KEY_ID", "test-key");

  const envelope = await signLicense(preparedLicense());
  assertEquals(Object.keys(envelope).sort(), ["payload", "signature"]);

  const signaturePadded = envelope.signature
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(envelope.signature.length / 4) * 4, "=");
  const signature = Uint8Array.from(
    atob(signaturePadded),
    (character) => character.charCodeAt(0),
  );
  const payloadPadded = envelope.payload
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(envelope.payload.length / 4) * 4, "=");
  const payloadBytes = Uint8Array.from(
    atob(payloadPadded),
    (character) => character.charCodeAt(0),
  );
  const claims = JSON.parse(new TextDecoder().decode(payloadBytes));

  assertEquals(claims.kid, "test-key");
  assertEquals(claims.product, "resumoselect-pro");
  assertEquals(claims.source, "trial");
  assert(
    await crypto.subtle.verify(
      "Ed25519",
      keyPair.publicKey,
      signature,
      payloadBytes,
    ),
  );
});
