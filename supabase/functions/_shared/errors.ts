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
  ["mercado_pago_monthly_plan_not_configured", [
    503,
    "O plano mensal ainda está sendo configurado para homologação.",
  ]],
  ["mercado_pago_monthly_plan_failed", [
    503,
    "O Mercado Pago não autorizou a preparação do plano mensal de homologação.",
  ]],
  ["mercado_pago_preference_failed", [
    502,
    "O Mercado Pago não autorizou a criação do checkout anual.",
  ]],
  ["mercado_pago_subscription_failed", [
    502,
    "O Mercado Pago não autorizou a criação da assinatura mensal.",
  ]],
  ["mercado_pago_subscription_fetch_failed", [
    502,
    "Não foi possível consultar a assinatura no Mercado Pago.",
  ]],
  ["mercado_pago_subscription_cancel_failed", [
    502,
    "O Mercado Pago não confirmou o cancelamento da renovação.",
  ]],
  ["mercado_pago_subscription_resume_failed", [
    502,
    "O Mercado Pago não confirmou a reativação da renovação.",
  ]],
  ["mercado_pago_test_payer_email_not_configured", [
    503,
    "O e-mail do comprador de teste ainda não foi configurado.",
  ]],
  ["mercado_pago_public_key_not_configured", [
    503,
    "A chave pública do Mercado Pago ainda não foi configurada.",
  ]],
  ["invalid_card_token", [
    400,
    "Os dados seguros do cartão precisam ser preenchidos novamente.",
  ]],
  ["invalid_payment_payer", [
    400,
    "Confira os dados de identificação do pagador.",
  ]],
  ["invalid_web_checkout", [
    400,
    "Este checkout web não está disponível para esse plano.",
  ]],
  ["mercado_pago_payment_failed", [
    502,
    "O Mercado Pago não autorizou este pagamento.",
  ]],
  ["mercado_pago_payment_rejected", [
    402,
    "O Mercado Pago não aprovou este pagamento. Nenhum acesso foi alterado.",
  ]],
  ["mercado_pago_test_credentials_required", [
    503,
    "O Mercado Pago está usando uma credencial de produção no ambiente de teste. Configure as credenciais de teste.",
  ]],
  ["mercado_pago_invalid_payment", [
    502,
    "O Mercado Pago retornou uma resposta de pagamento inválida.",
  ]],
  ["lifetime_access_already_granted", [
    409,
    "Esta conta já possui acesso vitalício.",
  ]],
  ["active_subscription_exists", [
    409,
    "Esta conta já possui uma assinatura mensal ativa.",
  ]],
  ["subscription_not_found", [404, "Assinatura mensal não encontrada."]],
  ["subscription_not_cancellable", [
    409,
    "Esta assinatura não pode mais ser cancelada.",
  ]],
  ["subscription_not_resumable", [
    409,
    "Esta assinatura não pode mais ser reativada neste período.",
  ]],
  ["subscription_provider_mismatch", [
    502,
    "Os dados da assinatura não coincidem com o plano contratado.",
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
  const code = message.includes("Unauthorized use of live credentials")
    ? "mercado_pago_test_credentials_required"
    : [...CLIENT_ERRORS.keys()].find((candidate) =>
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
