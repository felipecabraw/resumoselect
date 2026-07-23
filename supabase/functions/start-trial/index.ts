import { createAdminClient, requireUser } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const admin = createAdminClient();
    const user = await requireUser(request, admin);
    const { data, error } = await admin
      .schema("commercial")
      .rpc("start_trial", { p_user_id: user.id });

    if (error) throw error;
    return jsonResponse(request, data);
  } catch (error) {
    return handledError(request, error);
  }
});
