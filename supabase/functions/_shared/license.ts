import { requiredEnv } from "./env.ts";

export interface PreparedLicense {
  license_id: string;
  user_id: string;
  device_id: string;
  device_hash: string;
  state: string;
  issued_at: string;
  expires_at: string;
}

export type LicenseSource =
  | "trial"
  | "subscription"
  | "founder"
  | "launch"
  | "owner"
  | "support";

export interface LicenseClaims {
  v: 1;
  kid: string;
  jti: string;
  sub: string;
  device_id: string;
  product: "resumoselect-pro";
  source: LicenseSource;
  features: ["pro"];
  iat: number;
  nbf: number;
  exp: number;
  server_time: number;
}

function epochSeconds(value: string): number {
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) throw new Error("invalid_license_date");
  return Math.floor(milliseconds / 1000);
}

export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(normalized);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function licenseSource(prepared: PreparedLicense): LicenseSource {
  switch (prepared.state) {
    case "trialing":
      return "trial";
    case "active":
    case "grace_period":
      return "subscription";
    case "founder":
      return "founder";
    case "launch_free":
      return "launch";
    case "owner":
      return "owner";
    case "support":
      return "support";
    default:
      throw new Error("invalid_license_state");
  }
}

export function buildLicenseClaims(
  prepared: PreparedLicense,
  keyId: string,
): LicenseClaims {
  const issuedAt = epochSeconds(prepared.issued_at);
  const expiresAt = epochSeconds(prepared.expires_at);
  if (expiresAt <= issuedAt) throw new Error("invalid_license_period");

  return {
    v: 1,
    kid: keyId,
    jti: prepared.license_id,
    sub: prepared.user_id,
    // The desktop verifier knows only the installation hash. The internal
    // database UUID never leaves the server-side preparation record.
    device_id: prepared.device_hash,
    product: "resumoselect-pro",
    source: licenseSource(prepared),
    features: ["pro"],
    iat: issuedAt,
    nbf: issuedAt,
    exp: expiresAt,
    server_time: issuedAt,
  };
}

export async function signLicense(prepared: PreparedLicense): Promise<{
  payload: string;
  signature: string;
}> {
  const claims = buildLicenseClaims(
    prepared,
    requiredEnv("LICENSE_SIGNING_KEY_ID"),
  );
  // These exact bytes are both signed and returned. The Rust verifier decodes
  // the payload field and verifies the signature before deserializing claims.
  const payloadBytes = new TextEncoder().encode(JSON.stringify(claims));
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    decodeBase64(requiredEnv("LICENSE_SIGNING_PRIVATE_KEY")),
    { name: "Ed25519" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "Ed25519",
    privateKey,
    payloadBytes,
  );

  return {
    payload: base64Url(payloadBytes),
    signature: base64Url(new Uint8Array(signature)),
  };
}
