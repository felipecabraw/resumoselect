import { errorResponse } from "./http.ts";

const CLIENT_ERRORS = new Map<string, [number, string]>([
  ["invalid_body", [400, "Corpo da solicitação inválido."]],
  ["invalid_device_hash", [400, "Identificador do dispositivo inválido."]],
  ["invalid_display_name", [400, "Nome do dispositivo inválido."]],
  ["missing_bearer_token", [401, "Autenticação necessária."]],
  ["invalid_user_token", [401, "Sessão inválida ou expirada."]],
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
    "A solicitação de licença já foi usada em outro contexto.",
  ]],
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
