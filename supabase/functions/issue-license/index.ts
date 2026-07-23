import { createAdminClient, requireUser } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseLicenseInput } from "../_shared/input.ts";
import { type PreparedLicense, signLicense } from "../_shared/license.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const admin = createAdminClient();
    const user = await requireUser(request, admin);
    const input = parseLicenseInput(await request.json());
    const { data, error } = await admin
      .schema("commercial")
      .rpc("prepare_license", {
        p_user_id: user.id,
        p_device_hash: input.deviceHash,
      });

    if (error) throw error;
    const license = await signLicense(data as PreparedLicense);
    return jsonResponse(request, license);
  } catch (error) {
    return handledError(request, error);
  }
});
