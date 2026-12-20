"use server";

import { after } from "next/server";
import { flushNotifications } from "@/lib/notifications";
import { scheduleWeekly } from "@/lib/weekly-db";
import { compare } from "bcryptjs";
import { cookies } from "next/headers";
import { z } from "zod";
import { adminSession, COOKIE, digest, expires, rateLimit, setSession, token } from "@/lib/auth";
import { dbDate, dateKey, formatDate, localDate } from "@/lib/calendar";
import { areaKeyFor, areaKeySchema, areaLabelSchema, MAX_AREAS, MAX_SLOTS, readAreas } from "@/lib/sections";
import { db, write, type Tx } from "@/lib/db";
import { erasePerson } from "@/lib/erase-person";
import { FormError, go, messageFor } from "@/lib/form-result";
import { saveAvailability } from "@/lib/save-availability";
import { volunteerDraft } from "@/lib/volunteer-edit";
import { recalculate, refreshSchedule, reviewSchedule } from "@/lib/recalculate";
import { eligible, slotKey, type Assignment } from "@/lib/schedule";
import { settingsFor, throughYear } from "@/lib/schedule-db";
import { dateSchema, emailSchema, idSchema, passwordSchema } from "@/lib/validation";

const fakeHash = "$2b$12$KYdVvjmIFkQoKRiqhzUz6eMppimjijWkM84ZNgXJx2mkC4tZs2QU2";
export async function login(form: FormData) {
  try {
    if (!(await rateLimit("admin", 6))) throw new FormError("Limite de tentativas. Aguarde alguns minutos.");
    const email = emailSchema.parse(form.get("email"));
    const password = passwordSchema.parse(form.get("password"));
    const admin = await db.admin.findUnique({ where: { email } });
    const valid = await compare(password, admin?.passwordHash ?? fakeHash);
    if (!admin || !valid) throw new FormError("E-mail ou senha incorretos.");
    const raw = token(), expiresAt = expires(12 * 60);
    await db.adminSession.create({ data: { hash: digest(raw), expiresAt, adminId: admin.id } });
    await setSession(COOKIE.admin, raw, expiresAt);
  } catch (error) { go("/admin", "error", messageFor(error)); }
  go("/admin", "message", "Sessão iniciada.");
}

export async function logout() {
  const jar = await cookies();
  const raw = jar.get(COOKIE.admin)?.value;
  if (raw) await db.adminSession.deleteMany({ where: { hash: digest(raw) } });
  jar.delete(COOKIE.admin);
  go("/admin", "message", "Você saiu do painel.");
}

async function apply(cause: string, action: (tx: Tx) => Promise<unknown>, message = "Nenhuma mudança na escala.", profileChange = false) {
  try {
    if (!await adminSession()) throw new FormError("Entre novamente no painel.");
    const staged = await recalculate(cause, action, { profileChange });
    if (staged) message = profileChange ? message + " A mudança na escala aguarda aprovação." : "Proposta registrada. Confira em Aprovações.";
  } catch (error) { go("/admin", "error", messageFor(error)); }
  go("/admin", "message", message);
}

const volunteerEdits = z.array(z.object({
  id: idSchema,
  version: z.string().regex(/^[0-9a-f]{64}$/),
  name: z.string().trim().min(2, "Informe um nome válido.").max(100),
  email: z.literal("").or(emailSchema),
  active: z.boolean(),
  consent: z.boolean(),
  sections: z.array(areaKeySchema).max(20),
  unavailable: z.array(dateSchema).max(106),
})).min(1).max(1000);

export async function saveVolunteers(input: unknown) {
  try {
    if (!await adminSession()) throw new FormError("Entre novamente no painel.");
    const edits = volunteerEdits.parse(input);
    const ids = edits.map(edit => edit.id);
    if (new Set(ids).size !== ids.length) throw new FormError("O mesmo voluntário aparece mais de uma vez.");
    const conflicts = await saveAvailability(async (tx, today) => {
      const end = (await throughYear(tx, today)) + "-12-31";
      const people = await tx.person.findMany({
        where: { id: { in: ids } }, include: { sections: true, unavailable: true },
      });
      const byId = new Map(people.map(person => [person.id, person]));
      const activeAreas = new Set((await readAreas(tx)).map(area => area.key));
      if (edits.some(edit => edit.sections.some(section => !activeAreas.has(section)))) {
        throw new FormError("Uma das áreas escolhidas não está mais disponível. Reabra a edição.");
      }
      const emails = edits.flatMap(edit => edit.email ? [edit.email] : []);
      if (new Set(emails).size !== emails.length || await tx.person.findFirst({
        where: { email: { in: emails }, id: { notIn: ids } },
      })) throw new FormError("Este e-mail já está vinculado a outra pessoa.");

      for (const edit of edits) {
        const person = byId.get(edit.id);
        if (!person || person.pendingApproval || (!person.active && !person.email && person.name === "Voluntário removido")
          || volunteerDraft(person, today).version !== edit.version) {
          throw new FormError(`O cadastro de ${edit.name} mudou. Reabra a edição para conferir os dados atuais.`);
        }
        if (edit.unavailable.some(date => date < today || date > end)) {
          throw new FormError(`Há um domingo fora do período da escala em ${edit.name}.`);
        }
        if (edit.email && !edit.consent) throw new FormError(`Confirme a autorização de ${edit.name} para usar o e-mail.`);
      }

      const changingEmail = edits.filter(edit => (edit.email || null) !== byId.get(edit.id)!.email);
      if (changingEmail.length) await tx.person.updateMany({
        where: { id: { in: changingEmail.map(edit => edit.id) } }, data: { email: null },
      });
      for (const { id, name, active, sections, unavailable, email: rawEmail } of edits) {
        const person = byId.get(id)!;
        const email = rawEmail || null;
        if (!active || email !== person.email) await tx.personToken.deleteMany({ where: { personId: id } });
        await tx.person.update({ where: { id }, data: {
          name, email, active,
          ...(email !== person.email && { passwordHash: null, canEditWorshipNotices: false, canEditWorshipSongs: false }),
          consentAt: email ? (email === person.email ? person.consentAt ?? new Date() : new Date()) : null,
          sections: { deleteMany: { section: { in: [...activeAreas] } }, create: [...new Set(sections)].map(section => ({ section })) },
          unavailable: { deleteMany: { date: { gte: dbDate(today) } }, create: sections.length ? [...new Set(unavailable)].map(date => ({ date: dbDate(date) })) : [] },
        } });
      }
    });
    return { message: conflicts
      ? "Alterações salvas. Confira a proposta em Aprovações."
      : "Alterações dos voluntários salvas." };
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function approveVolunteer(form: FormData) {
  return apply("Aprovação de voluntário", async tx => {
    const id = idSchema.parse(form.get("id"));
    const { count } = await tx.person.updateMany({
      where: { id, pendingApproval: true },
      data: { active: true, pendingApproval: false },
    });
    if (!count) throw new FormError("Este cadastro já foi analisado.");
  }, "Cadastro aprovado.", true);
}

export async function deleteVolunteer(form: FormData) {
  return apply("Exclusão administrativa de voluntário", tx => erasePerson(tx, idSchema.parse(form.get("id"))), "Cadastro excluído.", true);
}

const assignmentValue = z.object({ personId: idSchema, pinned: z.boolean(), source: z.enum(["AUTO", "MANUAL"]) });
const serviceEdits = z.array(z.object({
  date: dateSchema,
  note: z.object({ before: z.string(), after: z.string().trim().max(220) }).optional(),
  cancelled: z.object({ before: z.boolean(), after: z.boolean() }).optional(),
  assignments: z.array(z.object({
    section: areaKeySchema,
    slot: z.number().int().min(1).max(10),
    before: assignmentValue.nullable(),
    personId: idSchema,
    pinned: z.boolean(),
  })).max(30),
})).min(1).max(106);

export async function saveServices(input: unknown) {
  try {
    if (!await adminSession()) throw new FormError("Entre novamente no painel.");
    const edits = serviceEdits.parse(input);
    const staged = await recalculate("Edição de cultos", async tx => {
      const today = localDate();
      const end = (await throughYear(tx, today)) + "-12-31";
      if (new Set(edits.map(edit => edit.date)).size !== edits.length || edits.some(edit => edit.date < today || edit.date > end)) {
        throw new FormError("Selecione domingos válidos da escala futura.");
      }

      const ids = [...new Set(edits.flatMap(edit => edit.assignments.map(item => item.personId)))];
      const [services, settings, people] = await Promise.all([
        tx.service.findMany({ where: { date: { in: edits.map(edit => dbDate(edit.date)) } }, include: { assignments: true } }),
        settingsFor(tx),
        tx.person.findMany({ where: { id: { in: ids } }, include: { sections: true, unavailable: true } }),
      ]);
      const peopleById = new Map(people.map(person => [person.id, {
        ...person, sections: person.sections.map(row => row.section), unavailable: person.unavailable.map(row => dateKey(row.date)),
      }]));
      const servicesByDate = new Map(services.map(service => [dateKey(service.date), service]));
      const replacements: Assignment[] = [];

      for (const { date, note, cancelled, assignments } of edits) {
        const label = formatDate(date);
        const service = servicesByDate.get(date);
        if (!service || (note && note.before !== service.note) || (cancelled && cancelled.before !== service.cancelled)) {
          throw new FormError(`O culto de ${label} mudou. Reabra o painel para conferir a escala atual.`);
        }
        const isCancelled = cancelled?.after ?? service.cancelled;
        // Culto travado (lembrete de sexta já enviado) ainda aceita trocas manuais da administração.
        if (assignments.length && isCancelled) {
          throw new FormError(`O culto de ${label} está cancelado.`);
        }

        const current = new Map(service.assignments.map(item => [slotKey({ ...item, date }), item]));
        const changed = new Set<string>();
        const finalPeople = new Map([...current].map(([key, item]) => [key, item.personId]));
        for (const { section, slot, before, personId, pinned } of assignments) {
          const position = { date, section, slot };
          const key = slotKey(position);
          const prior = current.get(key);
          if (changed.has(key) || slot > (settings[section] ?? 0) || before?.personId !== prior?.personId ||
            before?.pinned !== prior?.pinned || before?.source !== prior?.source) {
            throw new FormError(`Uma vaga de ${label} mudou. Reabra o painel para conferir a escala atual.`);
          }
          if (!eligible(peopleById.get(personId), position)) {
            throw new FormError(`Há um voluntário indisponível para a função escolhida em ${label}.`);
          }
          changed.add(key);
          finalPeople.set(key, personId);
          replacements.push({ ...position, personId, pinned, source: "MANUAL" });
        }
        if (new Set(finalPeople.values()).size !== finalPeople.size) {
          throw new FormError(`Uma pessoa ficou em duas vagas em ${label}. Escolha uma pessoa diferente para uma delas.`);
        }

        if (note || cancelled) await tx.service.update({ where: { date: service.date }, data: {
          ...(note && { note: note.after }),
          ...(cancelled && { cancelled: cancelled.after }),
          ...(cancelled?.after && { locked: false, lockedSlots: [] }),
        } });
      }

      if (replacements.length) {
        await tx.assignment.deleteMany({ where: { OR: replacements.map(({ date, section, slot }) => ({
          serviceDate: dbDate(date), section, slot,
        })) } });
        await tx.assignment.createMany({ data: replacements.map(({ date, ...item }) => ({ ...item, serviceDate: dbDate(date) })) });
      }
    });
    return { message: staged ? "Proposta registrada. Confira em Aprovações." : "Nenhuma mudança na escala." };
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function saveSettings(form: FormData) {
  return apply("Configuração de vagas", async tx => {
    const current = await settingsFor(tx);
    const futureLocked = await tx.service.findFirst({ where: { date: { gte: dbDate(localDate()) }, locked: true, cancelled: false } });
    for (const section of Object.keys(current)) {
      const slots = z.coerce.number().int().min(0, "Use de 0 a 10 vagas.").max(MAX_SLOTS, "Use de 0 a 10 vagas.").parse(form.get("slots-" + section));
      if (futureLocked && slots !== current[section]) throw new FormError("Altere a quantidade de vagas após o próximo culto travado.");
      if (await tx.assignment.findFirst({ where: {
        section, slot: { gt: slots }, serviceDate: { gte: dbDate(localDate()) },
        OR: [{ source: "MANUAL" }, { pinned: true }, { service: { locked: true } }],
      } })) throw new FormError("A redução excluiria uma atribuição manual, fixa ou travada.");
      await tx.sectionSetting.update({ where: { section }, data: { slots } });
    }
  }, "Nenhuma mudança na escala.");
}

async function adminOnly(action: () => Promise<unknown>, success: string) {
  try {
    if (!await adminSession()) throw new FormError("Entre novamente no painel.");
    await action();
  } catch (error) { go("/admin", "error", messageFor(error)); }
  refreshSchedule();
  go("/admin", "message", success);
}

// Criar, renomear, reordenar e arquivar não mexem em ninguém da escala: valem na hora.
// Mudar vagas continua passando por proposta e aprovação (saveSettings).
export async function createArea(form: FormData) {
  const label = areaLabelSchema.safeParse(form.get("label"));
  return adminOnly(() => write(async tx => {
    if (!label.success) throw new FormError(label.error.issues[0].message);
    const all = await tx.sectionSetting.findMany();
    if (all.filter(area => !area.archived).length >= MAX_AREAS) throw new FormError(`Use no máximo ${MAX_AREAS} áreas ativas.`);
    if (all.some(area => !area.archived && area.label.localeCompare(label.data, "pt-BR", { sensitivity: "base" }) === 0)) {
      throw new FormError("Já existe uma área com esse nome.");
    }
    const position = Math.max(0, ...all.map(area => area.position)) + 1;
    // Começa sem vagas. A administração define as vagas depois, e a mudança passa pela aprovação.
    await tx.sectionSetting.create({ data: { section: areaKeyFor(label.data, all.map(area => area.section)), label: label.data, slots: 0, position } });
  }), "Área criada. Defina as vagas por domingo quando houver voluntários nela.");
}

export async function renameArea(form: FormData) {
  return adminOnly(() => write(async tx => {
    const section = areaKeySchema.parse(form.get("area"));
    const label = areaLabelSchema.parse(form.get("label"));
    const { count } = await tx.sectionSetting.updateMany({ where: { section, archived: false }, data: { label } });
    if (!count) throw new FormError("Esta área não está mais disponível.");
  }), "Nome da área salvo.");
}

export async function moveArea(form: FormData) {
  return adminOnly(() => write(async tx => {
    const section = areaKeySchema.parse(form.get("area"));
    const up = z.enum(["up", "down"]).parse(form.get("direction")) === "up";
    const areas = await readAreas(tx);
    const index = areas.findIndex(area => area.key === section);
    const target = index + (up ? -1 : 1);
    if (index < 0 || target < 0 || target >= areas.length) return;
    [areas[index], areas[target]] = [areas[target], areas[index]];
    for (const [position, area] of areas.entries()) {
      await tx.sectionSetting.update({ where: { section: area.key }, data: { position: position + 1 } });
    }
  }), "Ordem das áreas salva.");
}

export async function archiveArea(form: FormData) {
  return adminOnly(() => write(async tx => {
    const section = areaKeySchema.parse(form.get("area"));
    const area = await tx.sectionSetting.findUnique({ where: { section } });
    if (!area || area.archived) throw new FormError("Esta área já foi removida.");
    if (area.slots > 0) throw new FormError(`Antes de remover ${area.label}, mude as vagas para 0 e aprove a proposta.`);
    if (await tx.assignment.findFirst({ where: { section, serviceDate: { gte: dbDate(localDate()) } } })) {
      throw new FormError(`Ainda há pessoas escaladas em ${area.label} nos próximos cultos.`);
    }
    if ((await tx.sectionSetting.count({ where: { archived: false } })) <= 1) throw new FormError("Mantenha ao menos uma área.");
    await tx.sectionSetting.update({ where: { section }, data: { archived: true } });
  }), "Área removida. O histórico de quem serviu nela foi mantido.");
}

export async function restoreArea(form: FormData) {
  return adminOnly(() => write(async tx => {
    const section = areaKeySchema.parse(form.get("area"));
    if ((await tx.sectionSetting.count({ where: { archived: false } })) >= MAX_AREAS) throw new FormError(`Use no máximo ${MAX_AREAS} áreas ativas.`);
    const position = (await tx.sectionSetting.aggregate({ _max: { position: true } }))._max.position ?? 0;
    await tx.sectionSetting.update({ where: { section }, data: { archived: false, slots: 0, position: position + 1 } });
  }), "Área reativada, ainda sem vagas.");
}

export async function extendYear() {
  return apply("Extensão do calendário", async tx => {
    const today = localDate();
    if (today.slice(5, 7) < "11") throw new FormError("A extensão fica disponível a partir de novembro.");
    const throughYear = Number(today.slice(0, 4)) + 1;
    await tx.scheduleSetting.upsert({ where: { id: 1 }, create: { id: 1, throughYear }, update: { throughYear } });
  });
}

export async function regenerate() {
  let staged = false;
  try {
    if (!await adminSession()) throw new FormError("Entre novamente no painel.");
    staged = await recalculate("Geração administrativa", async () => {}, { manual: true });
  } catch (error) { go("/admin", "error", messageFor(error)); }
  go("/admin", "message", staged ? "Proposta registrada. Confira em Aprovações." : "Nenhuma mudança na escala.");
}

export async function decideScheduleProposal(form: FormData) {
  let approve = false;
  try {
    if (!await adminSession()) throw new FormError("Entre novamente no painel.");
    const id = idSchema.parse(form.get("id"));
    approve = z.enum(["approve", "reject"]).parse(form.get("decision")) === "approve";
    await reviewSchedule(id, approve);
  } catch (error) { go("/admin", "error", messageFor(error)); }
  go("/admin", "message", approve ? "Mudança publicada. Os avisos dos afetados foram liberados." : "Proposta rejeitada.");
}

export async function resendWeekly(form: FormData) {
  let queued: number;
  try {
    if (!await adminSession()) throw new FormError("Entre novamente no painel.");
    const date = dateSchema.parse(form.get("date"));
    if (date < localDate()) throw new FormError("Selecione um culto futuro.");
    const requestId = z.uuid().parse(form.get("requestId"));
    const result = await scheduleWeekly(date, new Date(), requestId);
    if (!result.valid) throw new FormError("O reenvio está disponível apenas após o travamento do culto.");
    queued = result.queued;
    if (queued) after(async () => { await flushNotifications({ urgent: true }); });
  } catch (error) { go("/admin", "error", messageFor(error)); }
  go("/admin", "message", queued === 0 ? "Nenhum novo aviso entrou na fila de e-mails." :
    queued === 1 ? "1 aviso entrou na fila de e-mails." : `${queued} avisos entraram na fila de e-mails.`);
}
