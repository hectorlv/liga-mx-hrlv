import type { Player } from '../types/index.js';
import type { RosterEntry } from '../services/firebaseService.js';

export interface Candidate extends RosterEntry {
  fullName?: string;
  birthDate?: string;
  nationality?: string;
  photo?: Blob;
}

export function hasOfficialId(row: Candidate) {
  return Number.isSafeInteger(row.playerId) && row.playerId > 0;
}

export function validateRoster(rows: Candidate[]) {
  const numbers = new Set<number>();
  const ids = new Set<number>();
  for (const row of rows) {
    if (!hasOfficialId(row)) continue;
    if (
      !Number.isSafeInteger(row.number) ||
      row.number <= 0 ||
      typeof row.name !== 'string' ||
      !row.name.trim() ||
      !['Portero', 'Defensa', 'Medio', 'Delantero'].includes(row.position)
    )
      throw new Error('Hay fichas con datos inválidos.');
    if (numbers.has(row.number) || ids.has(row.playerId))
      throw new Error('Hay dorsales o jugadores repetidos.');
    numbers.add(row.number);
    ids.add(row.playerId);
  }
}

export function readScriptRows(
  data: Record<string, unknown>,
  team: string,
  files: Map<string, File>,
): Candidate[] {
  const rows = data[team.replaceAll('.', '')];
  if (rows == null) return [];
  if (!Array.isArray(rows)) throw new Error('Plantilla inválida.');
  return rows.map(row => {
    const playerId = Number(
      String(row.profileUrl).match(
        /^(?:https:\/\/(?:www\.)?ligamx\.net)?\/cancha\/jugador\/(\d+)(?:\/|$)/,
      )?.[1],
    );
    const filename = String(row.imgSrc).split('?')[0].split('/').pop();
    const text = (value: unknown) =>
      typeof value === 'string' ? value.trim() : '';
    return {
      playerId,
      number: row.number,
      name: text(row.name),
      position: text(row.position),
      fullName: text(row.fullName),
      nationality: text(row.nationality),
      birthDate: text(row.birthDate),
      photo:
        filename && filename.startsWith(`${playerId}.`)
          ? files.get(filename)
          : undefined,
    };
  });
}

export function officialId(player: Player) {
  return (
    player.ligaMxPlayerId ?? Number(player.id?.match(/^ligamx-(\d+)$/)?.[1])
  );
}

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export interface Change {
  row: Candidate;
  player: Player;
  original?: Player;
  action: 'Alta' | 'Completar' | 'Vincular';
  confirmed: boolean;
}

export function planRoster(
  existing: Player[],
  rows: Candidate[],
  blocked = new Set<number>(),
) {
  validateRoster(rows);
  const additions: Change[] = [];
  const skipped: Candidate[] = [];
  const unchanged: Candidate[] = [];
  const valid = rows.filter(hasOfficialId);
  const missing =
    valid.length && valid.length === rows.length
      ? existing.filter(
          p =>
            !p.historical &&
            officialId(p) &&
            !valid.some(row => row.playerId === officialId(p)),
        )
      : [];
  for (const row of rows) {
    if (!hasOfficialId(row) || blocked.has(row.playerId)) {
      skipped.push(row);
      continue;
    }
    const byId = existing.find(p => officialId(p) === row.playerId);
    const candidates = existing.filter(
      p =>
        p.number === row.number ||
        [p.name, p.fullName].some(
          name =>
            name &&
            [row.name, row.fullName].some(
              value => value && normalize(name) === normalize(value),
            ),
        ),
    );
    const original = byId ?? (candidates.length ? candidates[0] : undefined);
    // No cambiar dorsales ni permitir que dos fichas se vinculen al mismo registro.
    if (
      original &&
      (original.historical ||
        (byId && byId.number !== row.number) ||
        (!byId && (officialId(original) || candidates.length > 1)) ||
        existing.some(p => p !== original && p.number === row.number))
    ) {
      skipped.push(row);
      continue;
    }
    const player: Player = {
      ...original,
      id: original?.id ?? `ligamx-${row.playerId}`,
      name: original?.name || row.name,
      position: original?.position || row.position,
      number: original?.number ?? row.number,
      ligaMxPlayerId: row.playerId,
      fullName: original?.fullName || row.fullName || '',
      nationality: original?.nationality || row.nationality || '',
      birthDate: original?.birthDate || row.birthDate || '',
      imgSrc: original?.imgSrc || '',
    };
    if (
      byId &&
      player.fullName === byId.fullName &&
      player.nationality === byId.nationality &&
      player.birthDate === byId.birthDate &&
      (byId.imgSrc || !row.photo)
    ) {
      unchanged.push(row);
      continue;
    }
    additions.push({
      row,
      original,
      player,
      action: byId ? 'Completar' : original ? 'Vincular' : 'Alta',
      confirmed: !!byId || !original,
    });
  }
  const safe = additions.filter(change => {
    if (
      !change.original ||
      !additions.some(
        other => other !== change && other.original === change.original,
      )
    )
      return true;
    skipped.push(change.row);
    return false;
  });
  return { additions: safe, skipped, missing, unchanged };
}

export function compareLeague(
  players: Map<string, Player[]>,
  teams: Map<string, Candidate[]>,
) {
  const seen = new Set<number>();
  const duplicates = new Set<number>();
  for (const rows of teams.values())
    for (const row of rows) {
      if (seen.has(row.playerId)) duplicates.add(row.playerId);
      seen.add(row.playerId);
    }
  const plans = new Map<string, ReturnType<typeof planRoster>>();
  teams.forEach((rows, key) => {
    const blocked = new Set(duplicates);
    players.forEach((roster, other) => {
      if (other !== key)
        for (const player of roster)
          if (!player.historical) blocked.add(officialId(player));
    });
    plans.set(key, planRoster(players.get(key) ?? [], rows, blocked));
  });
  return plans;
}
