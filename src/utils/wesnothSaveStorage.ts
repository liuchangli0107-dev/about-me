import {
  createSavePayload,
  parseGameSave,
  serializeGameSave,
  type SideControlMap,
  type WesnothSavePayload,
} from '../core/save';
import type { GameState } from '../core/state';

export type SaveSlotId = 'autosave' | 'slot-1' | 'slot-2' | 'slot-3';

export const MANUAL_SAVE_SLOTS: readonly {
  readonly id: Exclude<SaveSlotId, 'autosave'>;
  readonly title: string;
}[] = [
  { id: 'slot-1', title: '存檔槽 1' },
  { id: 'slot-2', title: '存檔槽 2' },
  { id: 'slot-3', title: '存檔槽 3' },
] as const;

const STORAGE_PREFIX = 'wesnoth_web_save_v1_';

function storageKey(slotId: SaveSlotId): string {
  return `${STORAGE_PREFIX}${slotId}`;
}

export function saveToSlot(
  slotId: SaveSlotId,
  state: GameState,
  sideControl: SideControlMap | boolean,
  customLabel?: string,
): WesnothSavePayload | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const payload = createSavePayload(state, sideControl, customLabel);
    const json = JSON.stringify(payload);
    window.localStorage.setItem(storageKey(slotId), json);
    const parsed = parseGameSave(json);
    return parsed.ok ? parsed.payload : null;
  } catch (err) {
    console.error('儲存六角戰棋存檔失敗', err);
    return null;
  }
}

export function loadFromSlot(slotId: SaveSlotId): WesnothSavePayload | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const raw = window.localStorage.getItem(storageKey(slotId));
  if (!raw) {
    return null;
  }
  const parsed = parseGameSave(raw);
  if (!parsed.ok) {
    return null;
  }
  return parsed.payload;
}

export function deleteSlot(slotId: SaveSlotId): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.removeItem(storageKey(slotId));
}

export function listAllSaves(): Record<SaveSlotId, WesnothSavePayload | null> {
  return {
    autosave: loadFromSlot('autosave'),
    'slot-1': loadFromSlot('slot-1'),
    'slot-2': loadFromSlot('slot-2'),
    'slot-3': loadFromSlot('slot-3'),
  };
}

export function downloadSaveFile(
  state: GameState,
  sideControl: SideControlMap | boolean,
): void {
  const json = serializeGameSave(state, sideControl);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const link = document.createElement('a');
  link.href = url;
  link.download = `wesnoth-turn${state.turn}-${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
