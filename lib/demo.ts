import { hash } from "bcryptjs";
import { addDays, dbDate, localDate, sundays } from "./calendar";
import { db, type Tx } from "./db";
import { compute } from "./schedule-db";
import { songCatalogKey } from "./worship-songs";

/** Modo demonstração: dados fictícios, e-mail só em prévia e entrada com um clique. */
export const demoMode = process.env.DEMO_MODE === "true";

// Contas públicas de demonstração. Não são segredos: aparecem na própria tela.
export const DEMO_ADMIN = { email: "admin@demo.exemplo", password: "demo-admin-2026" };
export const DEMO_VOLUNTEER = { email: "ana@demo.exemplo", password: "demo-voluntario", seedKey: "demo-ana" };

const areas = [
  ["SOM", "Som", 1], ["TRANSMISSAO", "Transmissão", 2], ["DATA_SHOW", "Data show", 1], ["ILUMINACAO", "Iluminação", 1],
] as const;

// Nomes inventados. Qualquer semelhança é coincidência.
const team: [key: string, name: string, areas: string[]][] = [
  ["demo-ana", "Ana Ribeiro", ["TRANSMISSAO", "DATA_SHOW"]],
  ["demo-bruno", "Bruno Tavares", ["SOM"]],
  ["demo-carla", "Carla Mendes", ["DATA_SHOW"]],
  ["demo-diego", "Diego Farias", ["TRANSMISSAO"]],
  ["demo-elisa", "Elisa Prado", ["SOM", "ILUMINACAO"]],
  ["demo-felipe", "Felipe Nunes", ["TRANSMISSAO", "ILUMINACAO"]],
  ["demo-gabi", "Gabriela Rocha", ["DATA_SHOW"]],
  ["demo-hugo", "Hugo Lima", ["SOM"]],
  ["demo-iris", "Íris Campos", ["ILUMINACAO", "DATA_SHOW"]],
  ["demo-joao", "João Vieira", ["TRANSMISSAO"]],
  ["demo-lara", "Lara Duarte", ["SOM", "TRANSMISSAO"]],
  ["demo-mateus", "Mateus Alves", ["DATA_SHOW", "TRANSMISSAO"]],
];

const songs = [
  { title: "Manhã de Domingo", author: "Coral Exemplo", lyrics: "Abre o dia, canta a voz\nTodo o povo junto a nós\n\nÉ domingo, é recomeço\nCada passo um novo apreço" },
  { title: "Caminho de Luz", author: "Banda Exemplo", lyrics: "Pela estrada vou seguir\nCom a luz a me guiar\n\nCaminho de luz, caminho de paz\nNa tua mão eu vou" },
  { title: "Canção da Esperança", author: "Autor Fictício", lyrics: "Quando a noite quer ficar\nUma canção vem me lembrar\n\nHá esperança no amanhã\nHá um novo amanhecer" },
  { title: "Juntos", author: "Coral Exemplo", lyrics: "Somos muitos, somos um\nNinguém fica sem lugar\n\nJuntos, juntos\nVamos celebrar" },
];

/** Apaga tudo e recria o cenário fictício da demonstração. */
export async function resetDemo(tx: Tx, today = localDate()) {
  const tables = await tx.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await tx.$executeRawUnsafe(`TRUNCATE ${tables.map(row => `"${row.tablename}"`).join(", ")} CASCADE`);

  const year = Number(today.slice(0, 4));
  await tx.scheduleSetting.create({ data: { id: 1, throughYear: year + 1 } });
  await tx.sectionSetting.createMany({ data: areas.map(([section, label, slots], position) => ({ section, label, slots, position: position + 1 })) });
  await tx.seedMarker.create({ data: { key: "initial-team" } });
  await tx.admin.create({ data: { email: DEMO_ADMIN.email, passwordHash: await hash(DEMO_ADMIN.password, 10), alerts: true } });

  const upcoming = sundays(today, addDays(today, 7 * 26));
  const volunteerHash = await hash(DEMO_VOLUNTEER.password, 10);
  for (const [index, [seedKey, name, sections]] of team.entries()) {
    const first = name.split(" ")[0].normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    // Cada pessoa fica indisponível em alguns domingos, de forma determinística.
    const off = upcoming.filter((_, n) => (n + index * 3) % 7 === 0).slice(0, 4);
    await tx.person.create({ data: {
      seedKey, name, email: `${first}@demo.exemplo`, consentAt: new Date(),
      passwordHash: seedKey === DEMO_VOLUNTEER.seedKey ? volunteerHash : null,
      canEditWorshipNotices: seedKey === DEMO_VOLUNTEER.seedKey,
      canEditWorshipSongs: seedKey === DEMO_VOLUNTEER.seedKey,
      sections: { create: sections.map(section => ({ section })) },
      unavailable: { create: off.map(date => ({ date: dbDate(date) })) },
    } });
  }
  // Um cadastro pendente para mostrar o fluxo de aprovação.
  await tx.person.create({ data: {
    seedKey: "demo-pendente", name: "Rafaela Costa", email: "rafaela@demo.exemplo", consentAt: new Date(),
    pendingApproval: true, active: false, sections: { create: [{ section: "SOM" }] },
  } });

  await compute(tx, today);

  const [next, following] = upcoming;
  if (next) {
    await tx.service.update({ where: { date: dbDate(next) }, data: { note: "Ensaio da equipe às 8h30. Culto com Santa Ceia." } });
    await tx.worshipNotice.create({ data: { serviceDate: dbDate(next), title: "Avisos do culto",
      body: "Boas-vindas aos visitantes.\nReunião de jovens no sábado às 19h.\nCampanha do agasalho até o fim do mês." } });
    const created = [];
    for (const song of songs) {
      created.push(await tx.worshipSong.create({ data: { ...song, catalogKey: songCatalogKey(song.title, song.author) } }));
    }
    await tx.worshipSetSong.createMany({ data: created.slice(0, 3).map((song, position) => ({ serviceDate: dbDate(next), songId: song.id, position })) });
    if (following) await tx.worshipSetSong.create({ data: { serviceDate: dbDate(following), songId: created[3].id, position: 0 } });
  }
}

/** Executa o reset numa transação própria, com o mesmo lock das gravações do app. */
export function runDemoReset() {
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(61317, 1)`;
    await resetDemo(tx);
  }, { timeout: 60_000, maxWait: 10_000 });
}

/** Banco vazio (primeiro deploy ou reset que falhou): recria o cenário na hora. */
export async function ensureDemoData() {
  if (!demoMode || await db.admin.count()) return;
  await runDemoReset();
}
