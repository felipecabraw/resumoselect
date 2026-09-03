import {
  createAdminClient,
  createRequestClient,
  requireUser,
} from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseCheckoutInput } from "../_shared/input.ts";
import {
  COMMERCIAL_PLANS,
  mercadoPagoConfig,
  payerEmailForCheckout,
} from "../_shared/mercado_pago.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const config = mercadoPagoConfig();
    if (!config.enabled) throw new Error("payments_disabled");
    const requestClient = createRequestClient(request);
    const user = await requireUser(request, requestClient);
    if (!user.email) throw new Error("email_confirmation_required");
    const input = parseCheckoutInput(await request.json());
    if (input.plan !== "annual" || input.cardTokenId) {
      throw new Error("invalid_web_checkout");
    }
    const payerEmail = payerEmailForCheckout(config, user.email);
    const plan = COMMERCIAL_PLANS.annual;
    const admin = createAdminClient();
    const { data, error } = await admin
      .schema("commercial")
      .rpc("create_checkout_order", {
        p_user_id: user.id,
        p_order_id: input.requestId,
        p_product_code: plan.productCode,
        p_expected_amount_cents: plan.amountCents,
        p_access_days: plan.accessDays,
        p_environment: config.environment,
      });
    if (error) throw error;
    const order = data as Record<string, unknown>;
    return jsonResponse(request, {
      order_id: order.order_id,
      checkout_type: "payment",
      public_key: config.publicKey,
      environment: config.environment,
      payer_email: payerEmail,
      status: "card_required",
    }, 201);
  } catch (error) {
    return handledError(request, error);
  }
});
