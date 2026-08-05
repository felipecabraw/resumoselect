import { createRequestClient, requireUser } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseCheckoutStatusInput } from "../_shared/input.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const client = createRequestClient(request);
    await requireUser(request, client);
    const input = parseCheckoutStatusInput(await request.json());
    const { data, error } = await client
      .schema("commercial")
      .from("payment_orders")
      .select(
        "id,status,product_code,expected_amount_cents,currency,approved_at,access_until,updated_at",
      )
      .eq("id", input.requestId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("checkout_order_not_found");
    return jsonResponse(request, { order: data });
  } catch (error) {
    return handledError(request, error);
  }
});
