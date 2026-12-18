/**
 * Pure TypeScript Wesnoth WML (.cfg) [unit_type] Parser
 * Converts standard Wesnoth unit definition blocks into src/data/units.json schema.
 * (Strictly no Node fs / DOM dependencies so it is unit-testable in Vitest)
 */

import type {
  Alignment,
  DamageType,
  ResistanceMap,
  Weapon,
  WeaponRange,
} from './combat';

export interface ParsedWmlUnit {
  readonly typeId: string;
  readonly name: string;
  readonly level: number;
  readonly alignment: Alignment;
  readonly maxHp: number;
  readonly maxMoves: number;
  readonly weapons: readonly Weapon[];
  readonly resistances: ResistanceMap;
}

const VALID_ALIGNMENTS = new Set<string>(['lawful', 'neutral', 'chaotic']);
const VALID_RANGES = new Set<string>(['melee', 'ranged']);
const VALID_DAMAGE_TYPES = new Set<string>(['blade', 'pierce', 'impact']);

function stripWmlValue(raw: string): string {
  // Remove leading WML translation marker `_` and surrounding quotes
  const trimmed = raw.trim().replace(/^_\s*/, '');
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function slugifyId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseKeyValues(block: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line || line.startsWith('[')) {
      continue;
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) {
      continue;
    }
    const key = line.slice(0, eqIdx).trim();
    const val = stripWmlValue(line.slice(eqIdx + 1));
    result[key] = val;
  }
  return result;
}

function extractBlocks(source: string, tag: string): string[] {
  const regex = new RegExp(`\\[${tag}\\]([\\s\\S]*?)\\[\\/${tag}\\]`, 'g');
  const matches: string[] = [];
  let match: RegExpExecArray | null = regex.exec(source);
  while (match !== null) {
    matches.push(match[1]);
    match = regex.exec(source);
  }
  return matches;
}

function stripNestedBlocks(source: string): string {
  let out = source;
  // Iteratively remove inner [tag]...[/tag] blocks so top-level keys parse cleanly
  let prev = '';
  while (prev !== out) {
    prev = out;
    out = out.replace(/\[([a-zA-Z0-9_]+)\][\s\S]*?\[\/\1\]/g, '');
  }
  return out;
}

/**
 * Parse one or more `[unit_type]...[/unit_type]` blocks from Wesnoth WML `.cfg` text.
 */
export function parseWmlUnits(cfgContent: string): ParsedWmlUnit[] {
  const unitBlocks = extractBlocks(cfgContent, 'unit_type');
  const units: ParsedWmlUnit[] = [];

  for (const block of unitBlocks) {
    const topLevel = parseKeyValues(stripNestedBlocks(block));
    const rawId = topLevel.id ?? topLevel.name;
    if (!rawId) {
      continue;
    }

    const typeId = slugifyId(rawId);
    const name = topLevel.name ?? rawId;
    const level = Number.parseInt(topLevel.level ?? '1', 10) || 0;
    const maxHp = Number.parseInt(topLevel.hitpoints ?? '30', 10) || 30;
    const maxMoves = Number.parseInt(topLevel.movement ?? '5', 10) || 5;
    const alignment: Alignment = VALID_ALIGNMENTS.has(topLevel.alignment ?? '')
      ? (topLevel.alignment as Alignment)
      : 'neutral';

    // Parse [attack] blocks
    const attackBlocks = extractBlocks(block, 'attack');
    const weapons: Weapon[] = [];
    for (const atkBlock of attackBlocks) {
      const kv = parseKeyValues(stripNestedBlocks(atkBlock));
      const atkName = kv.description ?? kv.name;
      const damage = Number.parseInt(kv.damage ?? '0', 10);
      const strikes = Number.parseInt(kv.number ?? '0', 10);
      if (!atkName || damage <= 0 || strikes <= 0) {
        continue;
      }
      const range: WeaponRange = VALID_RANGES.has(kv.range ?? '')
        ? (kv.range as WeaponRange)
        : 'melee';
      const type: DamageType = VALID_DAMAGE_TYPES.has(kv.type ?? '')
        ? (kv.type as DamageType)
        : 'blade';

      weapons.push({
        id: slugifyId(kv.name ?? atkName),
        name: atkName,
        damage,
        strikes,
        range,
        type,
      });
    }

    // Parse [resistance] block: Wesnoth uses 100 = normal (0%), 80 = +20% resistant, 120 = -20% weak
    const resBlocks = extractBlocks(block, 'resistance');
    const resistances: Partial<Record<DamageType, number>> = {
      blade: 0,
      pierce: 0,
      impact: 0,
    };
    if (resBlocks.length > 0) {
      const resKv = parseKeyValues(resBlocks[0]);
      for (const dmgType of ['blade', 'pierce', 'impact'] as const) {
        if (resKv[dmgType] !== undefined) {
          const wmlValue = Number.parseInt(resKv[dmgType], 10);
          if (Number.isFinite(wmlValue)) {
            resistances[dmgType] = 100 - wmlValue;
          }
        }
      }
    }

    units.push({
      typeId,
      name,
      level,
      alignment,
      maxHp,
      maxMoves,
      weapons,
      resistances,
    });
  }

  return units;
}
