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
): Pick<DeviceInput, "deviceHash"> & { requestId: string } {
  if (!value || typeof value !== "object") throw new Error("invalid_body");
  const body = value as Record<string, unknown>;
  const deviceHash = typeof body.deviceHash === "string"
    ? body.deviceHash.toLowerCase()
    : "";
  const requestId = typeof body.requestId === "string"
    ? body.requestId.toLowerCase()
    : "";

  if (!/^[0-9a-f]{64}$/.test(deviceHash)) {
    throw new Error("invalid_device_hash");
  }
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      .test(requestId)
  ) {
    throw new Error("invalid_request_id");
  }
  return { deviceHash, requestId };
}

export type CommercialPlan = "monthly" | "annual";

function requestIdFrom(value: unknown): string {
  if (!value || typeof value !== "object") throw new Error("invalid_body");
  const raw = (value as Record<string, unknown>).requestId;
  const requestId = typeof raw === "string" ? raw.toLowerCase() : "";
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      .test(requestId)
  ) {
    throw new Error("invalid_request_id");
  }
  return requestId;
}

export function parseCheckoutInput(
  value: unknown,
): { requestId: string; plan: CommercialPlan; cardTokenId: string | null } {
  if (!value || typeof value !== "object") throw new Error("invalid_body");
  const body = value as Record<string, unknown>;
  const requestId = requestIdFrom(value);
  const plan = body.plan;
  if (plan !== "monthly" && plan !== "annual") {
    throw new Error("invalid_commercial_plan");
  }
  const rawCardTokenId = body.cardTokenId;
  const cardTokenId = typeof rawCardTokenId === "string"
    ? rawCardTokenId.trim()
    : null;
  if (
    cardTokenId !== null &&
    !/^[A-Za-z0-9_-]{16,128}$/.test(cardTokenId)
  ) {
    throw new Error("invalid_card_token");
  }
  return { requestId, plan, cardTokenId };
}

export function parseCheckoutStatusInput(value: unknown): { requestId: string } {
  return { requestId: requestIdFrom(value) };
}

export type WebPaymentInput = {
  requestId: string;
  token: string;
  paymentMethodId: string;
  issuerId: string | null;
  installments: number;
  identificationType: "CPF" | "CNPJ";
  identificationNumber: string;
};

export function parseWebPaymentInput(value: unknown): WebPaymentInput {
  if (!value || typeof value !== "object") throw new Error("invalid_body");
  const body = value as Record<string, unknown>;
  const requestId = requestIdFrom(value);
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const paymentMethodId = typeof body.paymentMethodId === "string"
    ? body.paymentMethodId.trim()
    : "";
  const rawIssuerId = body.issuerId;
  const issuerId = rawIssuerId === null || rawIssuerId === undefined || rawIssuerId === ""
    ? null
    : typeof rawIssuerId === "string" ? rawIssuerId.trim() : "";
  const installments = typeof body.installments === "number"
    ? body.installments
    : Number.NaN;
  const identificationType = body.identificationType;
  const identificationNumber = typeof body.identificationNumber === "string"
    ? body.identificationNumber.replace(/\D/g, "")
    : "";
  if (
    !/^[A-Za-z0-9_-]{16,128}$/.test(token) ||
    !/^[A-Za-z0-9_-]{2,50}$/.test(paymentMethodId) ||
    (issuerId !== null && !/^[A-Za-z0-9_-]{1,50}$/.test(issuerId)) ||
    !Number.isInteger(installments) || installments < 1 || installments > 12 ||
    (identificationType !== "CPF" && identificationType !== "CNPJ") ||
    (identificationType === "CPF" && !/^\d{11}$/.test(identificationNumber)) ||
    (identificationType === "CNPJ" && !/^\d{14}$/.test(identificationNumber))
  ) {
    throw new Error("invalid_payment_payer");
  }
  return {
    requestId,
    token,
    paymentMethodId,
    issuerId,
    installments,
    identificationType,
    identificationNumber,
  };
}
