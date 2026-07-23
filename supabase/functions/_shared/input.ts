export interface DeviceInput {
  deviceHash: string;
  displayName: string;
}

export function parseDeviceInput(value: unknown): DeviceInput {
  if (!value || typeof value !== "object") throw new Error("invalid_body");

  const body = value as Record<string, unknown>;
  const deviceHash = typeof body.deviceHash === "string"
    ? body.deviceHash.toLowerCase()
    : "";
  const displayName = typeof body.displayName === "string"
    ? body.displayName.trim()
    : "";

  if (!/^[0-9a-f]{64}$/.test(deviceHash)) {
    throw new Error("invalid_device_hash");
  }
  if (displayName.length < 1 || displayName.length > 100) {
    throw new Error("invalid_display_name");
  }

  return { deviceHash, displayName };
}

export function parseLicenseInput(
  value: unknown,
): Pick<DeviceInput, "deviceHash"> {
  if (!value || typeof value !== "object") throw new Error("invalid_body");
  const body = value as Record<string, unknown>;
  const deviceHash = typeof body.deviceHash === "string"
    ? body.deviceHash.toLowerCase()
    : "";

  if (!/^[0-9a-f]{64}$/.test(deviceHash)) {
    throw new Error("invalid_device_hash");
  }
  return { deviceHash };
}
