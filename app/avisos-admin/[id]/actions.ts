"use server";
import { constantEqual, signature } from "@/lib/auth";
import { write } from "@/lib/db";
import { FormError, go, messageFor } from "@/lib/form-result";
import { idSchema } from "@/lib/validation";

export async function stopAdminAlerts(form: FormData) {
  try {
    const id = idSchema.parse(form.get("id"));
    if (!constantEqual(signature("admin/" + id), String(form.get("signature") ?? ""))) throw new FormError("Link inválido.");
    await write(async tx => {
      const admin = await tx.admin.update({ where: { id }, data: { alerts: false } });
      await tx.notificationLog.deleteMany({ where: { personId: null, recipient: admin.email } });
    });
  } catch (error) { go("/", "error", messageFor(error)); }
  go("/admin", "message", "Avisos administrativos desativados.");
}
