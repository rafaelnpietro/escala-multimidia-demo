import Link from "next/link";
import { dateKey, formatDate, localDate } from "@/lib/calendar";
import { db } from "@/lib/db";
import { worshipAccess } from "@/lib/worship-access";
import { NoticeControls } from "./notice-controls";
import { firstRetainedService } from "@/lib/worship-retention";
import { NoticeFileInput } from "./notice-file-input";
import { maxNoticeBytes, maxWorshipFiles, noticeFileAccept } from "@/lib/worship-files";
import { ActionButton } from "../action-button";
import { Feedback } from "../feedback";
import { changeSongOrder, createSong, saveNotice } from "./actions";
import { ServiceDatePicker } from "./service-date-picker";
import { SongPicker } from "./song-picker";
import { SongEditor } from "./song-editor";
import "./worship.css";

export const metadata = { title: "Conteúdo do culto" };

function NoticeForm({ date, notice }: {
  date: string;
  notice?: { id: string; title: string; body: string; attachments: { id: string; filename: string }[] };
}) {
  return <form action={saveNotice} className="worship-form">
    <input type="hidden" name="date" value={date} />
    {notice && <input type="hidden" name="noticeId" value={notice.id} />}
    <label className="field">Título do aviso
      <input name="noticeTitle" required maxLength={140} defaultValue={notice?.title} />
    </label>
    <label className="field">Texto do aviso <span className="worship-muted">(opcional)</span>
      <textarea name="noticeBody" rows={3} maxLength={4000} defaultValue={notice?.body} />
    </label>
    {!!notice?.attachments.length && <fieldset>
      <legend>Remover anexos existentes</legend>
      {notice.attachments.map(file => <label className="worship-checkbox" key={file.id}>
        <input type="checkbox" name="removeAttachment" value={file.id} />{file.filename}
      </label>)}
    </fieldset>}
    <label className="field">{notice ? "Adicionar anexos" : "Anexos"}
      <NoticeFileInput accept={noticeFileAccept} limit={maxNoticeBytes} maxFiles={maxWorshipFiles} />
      <small>PDF, Word, PowerPoint ou imagens. Até 5 arquivos por aviso, 4 MB no total.</small>
    </label>
    <ActionButton pendingLabel="Salvando.">{notice ? "Salvar alterações" : "Publicar aviso"}</ActionButton>
  </form>;
}

export default async function WorshipPage({ searchParams }: {
  searchParams: Promise<{ culto?: string; message?: string; error?: string }>;
}) {
  const [access, query] = await Promise.all([worshipAccess(), searchParams]);
  if (!access) return <section className="card auth-panel">
    <h1>Conteúdo do culto</h1>
    <Feedback error={query.error} />
    <p>Entre com sua conta para consultar avisos, anexos e músicas.</p>
    <div className="actions"><Link href="/participar" className="button">Entrar ou criar conta</Link></div>
  </section>;

  const services = await db.service.findMany({
    where: { date: { gte: firstRetainedService() } }, orderBy: { date: "asc" }, select: { date: true, cancelled: true },
  });
  const today = localDate();
  const selected = services.find(service => dateKey(service.date) === query.culto)
    ?? services.find(service => !service.cancelled && dateKey(service.date) >= today)
    ?? services.at(-1);
  const date = selected ? dateKey(selected.date) : "";
  const editNotices = !!selected && !selected.cancelled && access.notices;
  const editSongs = !!selected && !selected.cancelled && access.songs;
  const [notices, repertoire, library] = selected ? await Promise.all([
    db.worshipNotice.findMany({ where: { serviceDate: selected.date }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { attachments: { orderBy: { id: "asc" }, select: { id: true, filename: true, size: true } } } }),
    db.worshipSetSong.findMany({ where: { serviceDate: selected.date }, orderBy: { position: "asc" },
      select: { song: { select: { id: true, title: true, author: true, lyrics: true } } } }),
    editSongs ? db.worshipSong.findMany({ select: { id: true, title: true, author: true } }) : [],
  ]) : [[], [], []];
  const activeSongs = new Set(repertoire.map(({ song }) => song.id));

  return <>
    <div className="worship-heading page-intro">
      <div><h1>Conteúdo do culto</h1><p>Organize os avisos e o repertório de cada domingo.</p></div>
      {access.admin && <Link href="/admin/conteudo-do-culto" className="button secondary">Gerenciar acessos e importação</Link>}
    </div>
    <Feedback {...query} />
    {!selected ? <p className="card">Nenhum culto disponível. O conteúdo fica disponível até o fim do dia seguinte ao culto.</p> : <>
      <section className="card worship-date">
        <div>
          <span className="worship-muted">Culto selecionado</span>
          <h2>{formatDate(date)}{selected.cancelled && " · Cancelado"}</h2>
        </div>
        <ServiceDatePicker key={date} date={date}>
          {services.map(service => {
            const key = dateKey(service.date);
            return <option key={key} value={key}>{formatDate(key)}{service.cancelled && " · Cancelado"}</option>;
          })}
        </ServiceDatePicker>
      </section>
      {editSongs && <div className="worship-song-menus">
        <details className="card worship-song-menu" name="worship-song-tools">
          <summary>Selecionar da biblioteca</summary>
          <SongPicker key={[date, ...activeSongs].join(":")} date={date} songs={library.map(song => ({
            ...song, inRepertoire: activeSongs.has(song.id),
          }))} />
        </details>
        <details className="card worship-song-menu" name="worship-song-tools">
          <summary>Cadastrar nova música</summary>
          <form action={createSong} className="worship-form worship-song-create">
            <input type="hidden" name="date" value={date} />
            <label className="field">Título da música<input name="songTitle" required maxLength={200} /></label>
            <label className="field">Autor da música<input name="songAuthor" required maxLength={250} /></label>
            <label className="field">Letra<textarea name="songLyrics" rows={7} required maxLength={20000} /></label>
            <ActionButton pendingLabel="Cadastrando.">Salvar e adicionar ao culto</ActionButton>
          </form>
        </details>
      </div>}
      <div className="worship-grid">
        <section className="card worship-panel" aria-labelledby="avisos">
          <h2 id="avisos">Avisos e anexos</h2>
          {notices.length ? <ul className="worship-list">
            {notices.map(notice => <li key={notice.id}>
              <h3>{notice.title}</h3>
              {notice.body && <p className="worship-text">{notice.body}</p>}
              {!!notice.attachments.length && <ul className="worship-files">
                {notice.attachments.map(file => <li key={file.id}>
                  <a href={"/conteudo-do-culto/arquivos/" + file.id} download>{file.filename}</a>
                  <small>{file.size < 1024 ? file.size + " B" : Math.ceil(file.size / 1024).toLocaleString("pt-BR") + " KB"}</small>
                </li>)}
              </ul>}
              {editNotices && <NoticeControls date={date} noticeId={notice.id}>
                <NoticeForm date={date} notice={notice} />
              </NoticeControls>}
            </li>)}
          </ul> : <p className="worship-empty">Nenhum aviso para este culto.</p>}
          {editNotices && <details className="worship-disclosure" open={!notices.length}>
            <summary>Novo aviso</summary>
            <NoticeForm date={date} />
          </details>}
        </section>
        <section className="card worship-panel" aria-labelledby="repertorio">
          <h2 id="repertorio">Repertório do louvor</h2>
          {repertoire.length ? <ol className="worship-list worship-setlist">
            {repertoire.map(({ song }, index) => <li key={song.id}>
              <details className="worship-song">
                <summary><strong>{song.title}</strong><small>{song.author}</small></summary>
                {editSongs ? <SongEditor key={date} date={date} song={song}>
                  <p className="worship-text">{song.lyrics}</p>
                </SongEditor> : <p className="worship-text">{song.lyrics}</p>}
                {editSongs && <form action={changeSongOrder} className="actions">
                  <input type="hidden" name="date" value={date} /><input type="hidden" name="songId" value={song.id} />
                  <ActionButton className="secondary" name="operation" value="up" disabled={index === 0} pendingLabel="Movendo.">Subir</ActionButton>
                  <ActionButton className="secondary" name="operation" value="down" disabled={index === repertoire.length - 1} pendingLabel="Movendo.">Descer</ActionButton>
                  <ActionButton className="secondary" name="operation" value="remove" pendingLabel="Removendo.">Remover do culto</ActionButton>
                </form>}
              </details>
            </li>)}
          </ol> : <p className="worship-empty">Nenhuma música escolhida para este culto.</p>}
        </section>
      </div>
    </>}
  </>;
}
