import { redirect } from "next/navigation";
import { z } from "zod";
export class FormError extends Error {}
export function messageFor(error: unknown) {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Confira os dados informados.";
  if (error instanceof FormError) return error.message;
  console.error("Falha na operação", error instanceof Error ? error.name : "desconhecida");
  return "Não foi possível concluir a operação. Tente novamente.";
}
export function go(path: string, type: "message" | "error", message: string): never {
  redirect(path + (path.includes("?") ? "&" : "?") + type + "=" + encodeURIComponent(message));
}
