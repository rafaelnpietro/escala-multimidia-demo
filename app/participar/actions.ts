"use server";

import { compare, hash } from "bcryptjs";
import { cookies } from "next/headers";
import { COOKIE, constantEqual, createPersonToken, digest, personSession, rateLimit, setSession, signature, validToken } from "@/lib/auth";
import { localDate, dbDate } from "@/lib/calendar";
import { db, write } from "@/lib/db";
import { FormError, go, messageFor } from "@/lib/form-result";
import { throughYear } from "@/lib/schedule-db";
import { volunteerDraft } from "@/lib/volunteer-edit";
import { saveAvailability } from "@/lib/save-availability";
import { recalculate } from "@/lib/recalculate";
import { erasePerson } from "@/lib/erase-person";
import { sendMagic } from "@/lib/magic-mail";
import { emailSchema, idSchema, parsePerson, passwordSchema } from "@/lib/validation";
import { readAreas } from "@/lib/sections";

const fakeHash = "$2b$12$KYdVvjmIFkQoKRiqhzUz6eMppimjijWkM84ZNgXJx2mkC4tZs2QU2";

async function hashNewPassword(form: FormData) {
  const password = passwordSchema.safeParse(form.get("password"));
  if (!password.success || password.data.length < 12) {
    throw new FormError("Escolha uma senha com pelo menos 12 caracteres e até 72 bytes.");
  }
  if (password.data !== form.get("confirmPassword")) throw new FormError("As senhas precisam ser iguais.");
  return hash(password.data, 12);
}

function checkDates(dates: string[], year: number, today = localDate()) {
  if (dates.some(date => date < today || date > year + "-12-31")) throw new FormError("Escolha domingos futuros dentro do período da escala.");
}

export async function register(form: FormData) {
  try {
    if (!(await rateLimit("cadastro", 8)) || form.get("website")) throw new FormError("Tente novamente em alguns minutos.");
    const values = parsePerson(form, (await readAreas(db)).map(area => area.key));
    const passwordHash = await hashNewPassword(form);
    await write(async tx => {
      const duplicate = await tx.person.findUnique({ where: { email: values.email } });
      if (duplicate) return;
      const now = new Date();
      checkDates(values.unavailable, await throughYear(tx));
      await tx.person.create({ data: {
        name: values.name, email: values.email, passwordHash, consentAt: now, active: false, pendingApproval: true,
        sections: { create: values.sections.map(section => ({ section })) },
        unavailable: { create: values.unavailable.map(date => ({ date: dbDate(date) })) },
      } });
    });
  } catch (error) {
    go("/participar", "error", messageFor(error));
  }
  go("/participar", "message", "Novos cadastros aguardam aprovação da administração. Se já tiver cadastro e precisar criar uma senha, solicite um link em “Criar ou redefinir senha”.");
}

export async function loginVolunteer(form: FormData) {
  try {
    if (!(await rateLimit("login-voluntario", 8)) || form.get("website")) throw new FormError("Tente novamente em alguns minutos.");
    const email = emailSchema.parse(form.get("email"));
    const password = passwordSchema.parse(form.get("password"));
    const person = await db.person.findUnique({ where: { email } });
    const valid = await compare(password, person?.passwordHash ?? fakeHash);
    if (!valid || !person?.passwordHash) throw new FormError("E-mail ou senha incorretos.");

    const session = await write(async tx => {
      const current = await tx.person.findUnique({ where: { id: person.id } });
      if (!current?.active || current.pendingApproval || !current.consentAt ||
          current.email !== email || current.passwordHash !== person.passwordHash) {
        throw new FormError("E-mail ou senha incorretos.");
      }
      return createPersonToken(tx, current.id, "SESSION");
    });
    await setSession(COOKIE.person, session.raw, session.expiresAt);
  } catch (error) {
    go("/participar", "error", messageFor(error));
  }
  go("/minha-escala", "message", "Acesso confirmado.");
}

export async function requestAccess(form: FormData) {
  try {
    if (!(await rateLimit("acesso", 5)) || form.get("website")) throw new FormError("Tente novamente em alguns minutos.");
    const email = emailSchema.parse(form.get("email"));
    const person = await db.person.findUnique({ where: { email } });
    if (person?.active && person.consentAt) await sendMagic(person.id, email);
  } catch (error) {
    go("/participar", "error", messageFor(error));
  }
  go("/participar", "message", "Se o cadastro estiver ativo, você receberá um link válido por 30 minutos.");
}

export async function savePassword(form: FormData) {
  const raw = String(form.get("token") || "");
  if (!validToken(raw)) go("/participar", "error", "Link inválido ou expirado.");
  try {
    if (!(await rateLimit("senha-voluntario", 8))) throw new FormError("Tente novamente em alguns minutos.");
    const passwordHash = await hashNewPassword(form);
    const session = await write(async tx => {
      const hash = digest(raw);
      const found = await tx.personToken.findUnique({ where: { hash }, include: { person: true } });
      if (!found || found.kind !== "EDIT" || found.expiresAt <= new Date() || !found.person.active ||
          found.person.pendingApproval || !found.person.email || !found.person.consentAt) {
        throw new FormError("Link usado ou expirado. Solicite outro.");
      }
      await tx.person.update({ where: { id: found.personId }, data: { passwordHash } });
      await tx.personToken.deleteMany({ where: { personId: found.personId } });
      return createPersonToken(tx, found.personId, "SESSION");
    });
    await setSession(COOKIE.person, session.raw, session.expiresAt);
  } catch (error) {
    go("/acesso/" + raw, "error", messageFor(error));
  }
  go("/minha-escala", "message", "Senha salva. Você já pode acessar sua escala.");
}

export async function updateAvailability(form: FormData) {
  let conflicts = 0;
  try {
    const session = await personSession(true);
    if (!session || !session.email) throw new FormError("Entre novamente em Minha escala.");
    const email = session.email;
    form.set("email", email);
    const activeAreas = (await readAreas(db)).map(area => area.key);
    const values = parsePerson(form, activeAreas);
    conflicts = await saveAvailability(async (tx, today) => {
      checkDates(values.unavailable, await throughYear(tx, today), today);
      const person = await tx.person.findUnique({ where: { id: session.id, email, active: true }, include: { sections: true, unavailable: true } });
      if (!person || volunteerDraft(person, today).version !== form.get("version")) {
        throw new FormError("Seu cadastro mudou. Reabra a edição para conferir os dados atuais.");
      }
      await tx.person.update({ where: { id: session.id, email, active: true }, data: { name: values.name,
        sections: { deleteMany: { section: { in: activeAreas } }, create: values.sections.map(section => ({ section })) },
        unavailable: { deleteMany: { date: { gte: dbDate(today) } }, create: values.unavailable.map(date => ({ date: dbDate(date) })) },
      } });
    });
  } catch (error) { go("/minha-escala", "error", messageFor(error)); }
  go("/minha-escala", "message", conflicts ? "Disponibilidade atualizada. O conflito ficou sinalizado para a administração." : "Disponibilidade atualizada.");
}

export async function removePerson(form: FormData) {
  try {
    const id = idSchema.parse(form.get("id"));
    const sign = String(form.get("signature") ?? "");
    const session = await personSession(true);
    if (session?.id !== id && !constantEqual(signature(id), sign)) throw new FormError("O link de descadastro é inválido.");
    await recalculate("Descadastro do voluntário", tx => erasePerson(tx, id), { profileChange: true });
    if (session?.id === id) (await cookies()).delete(COOKIE.person);
  } catch (error) { go("/participar", "error", messageFor(error)); }
  go("/participar", "message", "Seus dados pessoais foram removidos.");
}
