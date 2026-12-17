"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveDeck } from "@/lib/store";
import type { Asset, Deck, Slide, Theme } from "@/lib/types";

type Snapshot = { slides: Slide[]; theme: Theme; title: string };
const LIMIT = 80;

const snap = (d: Deck): Snapshot => ({ slides: structuredClone(d.slides), theme: { ...d.theme }, title: d.title });

/**
 * Deck state with undo/redo. Assets are append-only, so history snapshots stay
 * small (they hold layer data only, never image bytes). Autosaves to IndexedDB.
 */
export function useDeckState(initial: Deck) {
  const [deck, setDeck] = useState<Deck>(initial);
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const [, force] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const deckRef = useRef(deck);
  deckRef.current = deck;

  const checkpoint = useCallback(() => {
    past.current.push(snap(deckRef.current));
    if (past.current.length > LIMIT) past.current.shift();
    future.current = [];
    force((n) => n + 1);
  }, []);

  /** Applies a change. record=false is for live drags; call checkpoint() before those start. */
  const update = useCallback((fn: (d: Deck) => void, opts: { record?: boolean } = {}) => {
    if (opts.record !== false) checkpoint();
    setDeck((prev) => {
      const next: Deck = { ...prev, slides: structuredClone(prev.slides), theme: { ...prev.theme }, assets: { ...prev.assets } };
      fn(next);
      next.updatedAt = Date.now();
      return next;
    });
  }, [checkpoint]);

  const addAsset = useCallback((a: Asset) => {
    setDeck((prev) => ({ ...prev, assets: { ...prev.assets, [a.id]: a } }));
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(snap(deckRef.current));
    setDeck((d) => ({ ...d, ...prev, slides: prev.slides, updatedAt: Date.now() }));
    force((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(snap(deckRef.current));
    setDeck((d) => ({ ...d, ...next, slides: next.slides, updatedAt: Date.now() }));
    force((n) => n + 1);
  }, []);

  // Debounced autosave.
  useEffect(() => {
    setSaveState("saving");
    const t = setTimeout(() => {
      saveDeck(deck).then(
        () => setSaveState("saved"),
        () => setSaveState("error"),
      );
    }, 600);
    return () => clearTimeout(t);
  }, [deck]);

  return {
    deck, update, addAsset, checkpoint, undo, redo, saveState,
    canUndo: past.current.length > 0, canRedo: future.current.length > 0,
  };
}
