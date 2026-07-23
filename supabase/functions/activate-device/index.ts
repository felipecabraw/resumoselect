import { createAdminClient, requireUser } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseDeviceInput } from "../_shared/input.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const admin = createAdminClient();
    const user = await requireUser(request, admin);
    const input = parseDeviceInput(await request.json());
    const { data, error } = await admin
      .schema("commercial")
      .rpc("activate_device", {
        p_user_id: user.id,
        p_device_hash: input.deviceHash,
        p_display_name: input.displayName,
      });

    if (error) throw error;
    return jsonResponse(request, data);
  } catch (error) {
    return handledError(request, error);
  }
});
