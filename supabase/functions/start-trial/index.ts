import { createRequestClient, requireUser } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const client = createRequestClient(request);
    await requireUser(request, client);
    const { data, error } = await client
      .schema("commercial")
      .rpc("start_trial");

    if (error) throw error;
    return jsonResponse(request, data);
  } catch (error) {
    return handledError(request, error);
  }
});
