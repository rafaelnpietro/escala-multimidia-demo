"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { normalizeSongText } from "@/lib/worship-songs";
import { ActionButton } from "../action-button";
import { addSong } from "./actions";
import { SongEditor } from "./song-editor";

type SongOption = { id: string; title: string; author: string; inRepertoire: boolean };
type Preview = { id: string; lyrics: string | null };
type SearchResult = { query: string; ids: Set<string> | null };
const alphabet = new Intl.Collator("pt-BR", { sensitivity: "base" });

function PickerFields({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return <fieldset className="worship-picker-fields" disabled={pending}>{children}</fieldset>;
}

export function SongPicker({ date, songs }: { date: string; songs: SongOption[] }) {
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState("");
  const [queued, setQueued] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null);
  const catalog = useMemo(() => [...songs].sort((a, b) =>
    alphabet.compare(a.title, b.title) || alphabet.compare(a.author, b.author)), [songs]);
  const query = normalizeSongText(search);
  const currentSearch = searchResult?.query === query ? searchResult : null;
  const results = query ? catalog.filter(song => currentSearch?.ids?.has(song.id)) : catalog;
  const selected = catalog.find(song => song.id === selection);
  const selectedId = selected?.id;
  const currentPreview = preview?.id === selectedId ? preview : null;

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/conteudo-do-culto/musicas?" + new URLSearchParams({ q: query }), {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const { ids } = await response.json() as { ids: string[] };
        if (!controller.signal.aborted) setSearchResult({ query, ids: new Set(ids) });
      } catch {
        if (!controller.signal.aborted) setSearchResult({ query, ids: null });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, songs]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    fetch("/conteudo-do-culto/musicas/" + selectedId, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { lyrics } = await response.json() as { lyrics: string };
        if (!controller.signal.aborted) setPreview({ id: selectedId, lyrics });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreview({ id: selectedId, lyrics: null });
      });
    return () => controller.abort();
  }, [selectedId, songs]);

  if (!songs.length) return <p className="worship-empty">A biblioteca está vazia. Use Cadastrar nova música para incluir a primeira.</p>;

  return <div className="worship-picker">
    <form action={addSong} className="worship-picker-browser">
    <PickerFields>
    <input type="hidden" name="date" value={date} />
      <label className="field">Buscar música
        <input type="search" value={search} placeholder="Título, autor ou trecho da letra" maxLength={250}
          onChange={event => setSearch(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
      </label>
      {query && !currentSearch ? <small role="status">Buscando músicas…</small>
        : query && currentSearch?.ids === null ? <p className="error" role="status">Não foi possível buscar músicas. Altere a busca para tentar de novo.</p>
        : <small role="status">{results.length === 1 ? "1 música" : results.length.toLocaleString("pt-BR") + " músicas"}</small>}
      {results.length ? <fieldset className="worship-picker-list">
        <legend className="sr-only">Músicas da biblioteca</legend>
        <ul key={query}>
          {results.map(song => <li key={song.id}>
            <div className="worship-picker-option">
              <input type="checkbox" aria-label={"Selecionar " + song.title}
                checked={song.inRepertoire || queued.includes(song.id)} disabled={song.inRepertoire}
                onChange={event => {
                  const checked = event.target.checked;
                  setSelection(song.id);
                  setQueued(ids => checked ? [...ids, song.id] : ids.filter(id => id !== song.id));
                }} />
              <button type="button" className="worship-preview-link" onClick={() => setSelection(song.id)}>
                <strong>{song.title}</strong><small>{song.author}</small>
              </button>
              {song.inRepertoire && <small className="worship-picker-added">No repertório</small>}
            </div>
          </li>)}
        </ul>
      </fieldset> : currentSearch?.ids && <p className="worship-empty">Nenhuma música encontrada para essa busca.</p>}
      <div className="worship-selection">
        {queued.length > 0 && <ol aria-label="Ordem das músicas selecionadas">
          {queued.map(id => {
            const song = catalog.find(option => option.id === id)!;
            return <li key={id}>
              <input type="hidden" name="songId" value={id} />
              {song.title} <button type="button" className="worship-preview-link"
                aria-label={"Retirar " + song.title + " da seleção"}
                onClick={() => setQueued(ids => ids.filter(value => value !== id))}>Retirar</button>
            </li>;
          })}
        </ol>}
        <ActionButton pendingLabel="Adicionando ao culto…" disabled={!queued.length}>
          {queued.length ? `Adicionar ${queued.length} ${queued.length === 1 ? "música" : "músicas"} ao culto` : "Adicionar ao culto"}
        </ActionButton>
      </div>
    </PickerFields>
    </form>
    <section className="worship-picker-preview" aria-label="Prévia da música">
      {!selected ? <p className="worship-empty">Selecione uma música para ver o autor e a letra.</p> : <>
        <header>
          <div>
            <h3>{selected.title}</h3>
            {selected.author && <small>Autor · {selected.author}</small>}
          </div>
        </header>
        {!currentPreview ? <p className="worship-empty" role="status">Carregando letra…</p>
          : currentPreview.lyrics === null ? <p className="error" role="status">Não foi possível carregar a letra.</p>
          : <SongEditor key={selected.id} date={date} song={{ ...selected, lyrics: currentPreview.lyrics }}
              onSaved={updated => setPreview(current => current?.id === updated.id ? { id: updated.id, lyrics: updated.lyrics } : current)}>
              <div className="worship-text worship-picker-lyrics" role="region" aria-label="Letra">{currentPreview.lyrics}</div>
            </SongEditor>}
      </>}
    </section>
  </div>;
}
