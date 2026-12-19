/**
 * Browser localStorage persistence & .json download helpers for Custom Hex Maps.
 * Kept strictly in src/utils/ so src/core/ remains pure & DOM-free.
 */

import type { GameMap } from '../core/map';
import {
  parseCustomMap,
  serializeCustomMap,
  type CustomMapPayload,
} from '../core/mapEditor';

const STORAGE_KEY = 'wesnoth_custom_maps_v1';
const MAX_SAVED_CUSTOM_MAPS = 12;

export interface SavedCustomMapEntry {
  readonly id: string;
  readonly payload: CustomMapPayload;
}

export function loadSavedCustomMaps(): readonly SavedCustomMapEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const results: SavedCustomMapEntry[] = [];
    for (const item of arr) {
      if (
        typeof item !== 'object' ||
        item === null ||
        typeof (item as Record<string, unknown>).id !== 'string'
      ) {
        continue;
      }
      const parsed = parseCustomMap(
        JSON.stringify((item as Record<string, unknown>).payload),
      );
      if (parsed.ok) {
        results.push({
          id: (item as { id: string }).id,
          payload: parsed.payload,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

export function saveCustomMapEntry(
  name: string,
  map: GameMap,
  description?: string,
): readonly SavedCustomMapEntry[] {
  const existing = loadSavedCustomMaps();
  const serialized = serializeCustomMap(map, name, description);
  const parsed = parseCustomMap(serialized);
  if (!parsed.ok) {
    return existing;
  }
  const cleanName = parsed.payload.name;
  const filtered = existing.filter((e) => e.payload.name !== cleanName);
  const entry: SavedCustomMapEntry = {
    id: `cmap-${Date.now()}`,
    payload: parsed.payload,
  };
  const next = [entry, ...filtered].slice(0, MAX_SAVED_CUSTOM_MAPS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteCustomMapEntry(id: string): readonly SavedCustomMapEntry[] {
  const next = loadSavedCustomMaps().filter((e) => e.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function downloadCustomMapJson(
  name: string,
  map: GameMap,
  description?: string,
): void {
  const json = serializeCustomMap(map, name, description);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName = (name.trim() || 'custom-map').replace(/[\\/:*?"<>|\s]+/g, '-');
  const a = document.createElement('a');
  a.href = url;
  a.download = `wesnoth-map-${safeName}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
