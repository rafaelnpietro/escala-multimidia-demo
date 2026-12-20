import { z } from "zod";
import { dbDate, dateKey } from "./calendar";
import { areaKeySchema } from "./sections";
import { FormError } from "./form-result";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z.string().min(1).max(72)
  .refine(value => Buffer.byteLength(value) <= 72, "A senha pode ter até 72 bytes.");
export const idSchema = z.string().cuid();
export const dateSchema = z.iso.date().refine(date => {
  const parsed = dbDate(date);
  return Number.isFinite(+parsed) && dateKey(parsed) === date && parsed.getUTCDay() === 0;
}, "Escolha um domingo válido.");
export const personSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(100),
  email: emailSchema,
  sections: z.array(areaKeySchema).max(20),
  unavailable: z.array(dateSchema).max(106),
  consent: z.literal("on", { error: "Confirme o consentimento para participar." }),
});
/** `areas` são as chaves das áreas ativas que a pessoa pode escolher. */
export function parsePerson(form: FormData, areas: string[]) {
  const participation = z.enum(["team", "viewer"]).nullable().parse(form.get("participation"));
  const sections = participation === "viewer" ? [] : [...new Set(form.getAll("sections"))];
  if (participation === "team") z.array(z.string()).min(1, "Escolha ao menos uma área da equipe.").parse(sections);
  if (sections.some(section => typeof section !== "string" || !areas.includes(section))) {
    throw new FormError("Uma das áreas escolhidas não está mais disponível. Recarregue a página.");
  }
  return personSchema.parse({
    name: form.get("name"), email: form.get("email"), sections,
    unavailable: sections.length ? [...new Set(form.getAll("unavailable"))] : [], consent: form.get("consent"),
  });
}
