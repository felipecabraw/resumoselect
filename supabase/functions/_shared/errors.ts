import { errorResponse } from "./http.ts";

const CLIENT_ERRORS = new Map<string, [number, string]>([
  ["invalid_body", [400, "Corpo da solicitação inválido."]],
  ["invalid_device_hash", [400, "Identificador do dispositivo inválido."]],
  ["invalid_display_name", [400, "Nome do dispositivo inválido."]],
  ["invalid_request_id", [400, "Identificador da solicitação inválido."]],
  ["missing_bearer_token", [401, "Autenticação necessária."]],
  ["invalid_user_token", [401, "Sessão inválida ou expirada."]],
  ["email_confirmation_required", [403, "Confirme o e-mail para continuar."]],
  ["access_inactive", [403, "O acesso não está ativo."]],
  ["device_limit_reached", [409, "O limite de dispositivos foi atingido."]],
  ["license_request_rate_limit_reached", [
    429,
    "Muitas solicitações de licença. Aguarde e tente novamente.",
  ]],
  ["license_rate_limit_reached", [
    429,
    "Muitas emissões de licença. Aguarde e tente novamente.",
  ]],
  ["idempotency_key_conflict", [
    409,
    "A solicitação já foi usada em outro contexto.",
  ]],
  ["payments_disabled", [
    503,
    "Os pagamentos ainda não estão disponíveis.",
  ]],
  ["lifetime_access_already_granted", [
    409,
    "Esta conta já possui acesso vitalício.",
  ]],
  ["checkout_order_not_found", [404, "Pedido de pagamento não encontrado."]],
  ["invalid_webhook_signature", [401, "Assinatura do webhook inválida."]],
  ["invalid_payment_notification", [400, "Notificação inválida."]],
]);

export function handledError(request: Request, error: unknown): Response {
  const message = error instanceof Error
    ? error.message
    : error && typeof error === "object" && "message" in error &&
        typeof error.message === "string"
    ? error.message
    : "internal_error";
  const code =
    [...CLIENT_ERRORS.keys()].find((candidate) =>
      message.includes(candidate)
    ) ?? "internal_error";
  const known = CLIENT_ERRORS.get(code);
  if (known) return errorResponse(request, known[0], code, known[1]);

  // Database and configuration details must stay in server logs.
  console.error("Commercial Edge Function failure", error);
  return errorResponse(
    request,
    500,
    "internal_error",
    "Não foi possível concluir a solicitação.",
  );
}
