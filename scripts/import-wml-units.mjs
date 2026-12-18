#!/usr/bin/env node
/**
 * Standalone Wesnoth WML (.cfg) -> JSON Unit Importer
 * Usage:
 *   node scripts/import-wml-units.mjs <input.cfg> [output.json]
 *
 * Parses [unit_type] blocks from a Wesnoth .cfg file and merges them into JSON.
 */

import fs from 'node:fs';
import path from 'node:path';

const VALID_ALIGNMENTS = new Set(['lawful', 'neutral', 'chaotic']);
const VALID_RANGES = new Set(['melee', 'ranged']);
const VALID_DAMAGE_TYPES = new Set(['blade', 'pierce', 'impact']);

function stripWmlValue(raw) {
  const trimmed = raw.trim().replace(/^_\s*/, '');
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function slugifyId(raw) {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseKeyValues(block) {
  const result = {};
  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line || line.startsWith('[')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    result[line.slice(0, eqIdx).trim()] = stripWmlValue(line.slice(eqIdx + 1));
  }
  return result;
}

function extractBlocks(source, tag) {
  const regex = new RegExp(`\\[${tag}\\]([\\s\\S]*?)\\[\\/${tag}\\]`, 'g');
  const matches = [];
  let match = regex.exec(source);
  while (match !== null) {
    matches.push(match[1]);
    match = regex.exec(source);
  }
  return matches;
}

function stripNestedBlocks(source) {
  let out = source;
  let prev = '';
  while (prev !== out) {
    prev = out;
    out = out.replace(/\[([a-zA-Z0-9_]+)\][\s\S]*?\[\/\1\]/g, '');
  }
  return out;
}

function parseWmlUnits(cfgContent) {
  return extractBlocks(cfgContent, 'unit_type')
    .map((block) => {
      const top = parseKeyValues(stripNestedBlocks(block));
      const rawId = top.id ?? top.name;
      if (!rawId) return null;

      const weapons = extractBlocks(block, 'attack')
        .map((atkBlock) => {
          const kv = parseKeyValues(stripNestedBlocks(atkBlock));
          const atkName = kv.description ?? kv.name;
          const damage = Number.parseInt(kv.damage ?? '0', 10);
          const strikes = Number.parseInt(kv.number ?? '0', 10);
          if (!atkName || damage <= 0 || strikes <= 0) return null;
          return {
            id: slugifyId(kv.name ?? atkName),
            name: atkName,
            damage,
            strikes,
            range: VALID_RANGES.has(kv.range ?? '') ? kv.range : 'melee',
            type: VALID_DAMAGE_TYPES.has(kv.type ?? '') ? kv.type : 'blade',
          };
        })
        .filter(Boolean);

      const resistances = { blade: 0, pierce: 0, impact: 0 };
      const resBlocks = extractBlocks(block, 'resistance');
      if (resBlocks.length > 0) {
        const resKv = parseKeyValues(resBlocks[0]);
        for (const t of ['blade', 'pierce', 'impact']) {
          if (resKv[t] !== undefined) {
            const val = Number.parseInt(resKv[t], 10);
            if (Number.isFinite(val)) resistances[t] = 100 - val;
          }
        }
      }

      return {
        typeId: slugifyId(rawId),
        name: top.name ?? rawId,
        level: Number.parseInt(top.level ?? '1', 10) || 0,
        alignment: VALID_ALIGNMENTS.has(top.alignment ?? '')
          ? top.alignment
          : 'neutral',
        maxHp: Number.parseInt(top.hitpoints ?? '30', 10) || 30,
        maxMoves: Number.parseInt(top.movement ?? '5', 10) || 5,
        weapons,
        resistances,
      };
    })
    .filter(Boolean);
}

const [, , inputPath, outputPath = 'src/data/units.json'] = process.argv;
if (!inputPath) {
  console.error('Usage: node scripts/import-wml-units.mjs <input.cfg> [output.json]');
  process.exit(1);
}

const cfgText = fs.readFileSync(path.resolve(inputPath), 'utf8');
const parsed = parseWmlUnits(cfgText);
if (parsed.length === 0) {
  console.error('No [unit_type] blocks found in', inputPath);
  process.exit(1);
}

const resolvedOut = path.resolve(outputPath);
const existing = fs.existsSync(resolvedOut)
  ? JSON.parse(fs.readFileSync(resolvedOut, 'utf8'))
  : {};

for (const unit of parsed) {
  existing[unit.typeId] = unit;
}

fs.writeFileSync(resolvedOut, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
console.log(`Imported ${parsed.length} unit(s) into ${outputPath}:`, parsed.map((u) => u.typeId).join(', '));
