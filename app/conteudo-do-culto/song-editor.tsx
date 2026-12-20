"use client";

import { useActionState, useState, type ReactNode } from "react";
import { ActionButton } from "../action-button";
import { editSong } from "./actions";

type Song = { id: string; title: string; author: string; lyrics: string };

function EditSongForm({ date, song, onCancel, onSaved }: {
  date: string;
  song: Song;
  onCancel: () => void;
  onSaved: (song: Song) => void;
}) {
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(async (_previous, form) => {
    const result = await editSong(form);
    if (result.song) onSaved(result.song);
    return { error: result.error };
  }, {});
  const [title, setTitle] = useState(song.title);
  const [author, setAuthor] = useState(song.author);
  const [lyrics, setLyrics] = useState(song.lyrics);

  return <form action={action}>
    <fieldset className="worship-form worship-edit-fields" disabled={pending}>
      <legend className="sr-only">Editar música</legend>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="songId" value={song.id} />
      <label className="field">Título da música
        <input name="songTitle" required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} autoFocus />
      </label>
      <label className="field">Autor da música
        <input name="songAuthor" maxLength={250} value={author} onChange={event => setAuthor(event.target.value)} />
      </label>
      <label className="field">Letra
        <textarea name="songLyrics" rows={16} required maxLength={20000} value={lyrics}
          onChange={event => setLyrics(event.target.value)} />
      </label>
      <p className="worship-muted">A alteração vale para todos os cultos que usam esta música.</p>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <div className="actions">
        <ActionButton pendingLabel="Salvando…">Salvar alterações</ActionButton>
        <button type="button" className="secondary" onClick={onCancel}>Cancelar</button>
      </div>
    </fieldset>
  </form>;
}

export function SongEditor({ date, song, onSaved, children }: {
  date: string;
  song: Song;
  onSaved?: (song: Song) => void;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  if (editing) return <EditSongForm date={date} song={song} onCancel={() => setEditing(false)} onSaved={updated => {
    onSaved?.(updated);
    setSaved(true);
    setEditing(false);
  }} />;

  return <>
    <div className="actions">
      <button type="button" className="secondary" onClick={() => {
        setSaved(false);
        setEditing(true);
      }}>Editar música</button>
      {saved && <small role="status">Música atualizada.</small>}
    </div>
    {children}
  </>;
}
