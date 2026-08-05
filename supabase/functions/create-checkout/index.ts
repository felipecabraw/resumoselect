import {
  createAdminClient,
  createRequestClient,
  requireUser,
} from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseCheckoutInput } from "../_shared/input.ts";
import {
  type CheckoutOrder,
  COMMERCIAL_PLANS,
  createPreference,
  mercadoPagoConfig,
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
    const plan = COMMERCIAL_PLANS[input.plan];
    const admin = createAdminClient();

    const { data: orderData, error: orderError } = await admin
      .schema("commercial")
      .rpc("create_checkout_order", {
        p_user_id: user.id,
        p_order_id: input.requestId,
        p_product_code: plan.productCode,
        p_expected_amount_cents: plan.amountCents,
        p_access_days: plan.accessDays,
        p_environment: config.environment,
      });
    if (orderError) throw orderError;

    try {
      const order = orderData as CheckoutOrder;
      const preference = await createPreference(order, user.email, config);
      const { data, error } = await admin
        .schema("commercial")
        .rpc("attach_checkout_preference", {
          p_user_id: user.id,
          p_order_id: input.requestId,
          p_preference_id: preference.id,
          p_checkout_url: preference.checkoutUrl,
        });
      if (error) throw error;
      return jsonResponse(request, data, 201);
    } catch (error) {
      await admin.schema("commercial").rpc("fail_checkout_order", {
        p_user_id: user.id,
        p_order_id: input.requestId,
        p_reason: error instanceof Error ? error.message : "provider_error",
      });
      throw error;
    }
  } catch (error) {
    return handledError(request, error);
  }
});
