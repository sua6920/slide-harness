// Decks are saved in the browser's IndexedDB (images make them too large for
// localStorage). Nothing is uploaded to a server.
import { createStore, del, get, set, UseStore } from "idb-keyval";
import type { Deck } from "./types";

export interface DeckSummary {
  id: string;
  title: string;
  updatedAt: number;
  slideCount: number;
  mode: Deck["mode"];
  fileName: string;
}

let store: UseStore | null = null;
function db(): UseStore {
  if (!store) store = createStore("slide-harness", "decks");
  return store;
}

const INDEX = "index";

export async function listDecks(): Promise<DeckSummary[]> {
  const idx = ((await get(INDEX, db())) as DeckSummary[] | undefined) ?? [];
  return idx.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadDeck(id: string): Promise<Deck | undefined> {
  return (await get(`deck:${id}`, db())) as Deck | undefined;
}

/** Saves a deck and drops assets no layer or history entry refers to any more. */
export async function saveDeck(deck: Deck): Promise<void> {
  const used = new Set<string>();
  for (const s of deck.slides)
    for (const e of s.elements)
      if (e.kind === "image") {
        used.add(e.assetId);
        e.history.forEach((h) => used.add(h.assetId));
      }
  const assets = Object.fromEntries(Object.entries(deck.assets).filter(([id]) => used.has(id)));
  const clean: Deck = { ...deck, assets };
  await set(`deck:${deck.id}`, clean, db());
  const idx = (await listDecks()).filter((d) => d.id !== deck.id);
  idx.push({ id: deck.id, title: deck.title, updatedAt: deck.updatedAt, slideCount: deck.slides.length, mode: deck.mode, fileName: deck.source.fileName });
  await set(INDEX, idx, db());
}

export async function deleteDeck(id: string): Promise<void> {
  await del(`deck:${id}`, db());
  const idx = (await listDecks()).filter((d) => d.id !== id);
  await set(INDEX, idx, db());
}
