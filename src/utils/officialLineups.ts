import type { Match, Player, PlayerGame, TeamSide } from '../types/index.js';

export const lineupSides = ['local', 'visitor'] as const;

export interface OfficialLineupPlayer {
  number: number;
  name: string;
  titular: boolean;
  playerId?: number;
  position?: string;
}

export type OfficialLineups = Record<TeamSide, OfficialLineupPlayer[]>;

export function isLigaMxMatchId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export interface OfficialLineupsResult {
  match: Pick<Match, 'ligaMxMatchId' | 'local' | 'visitante'>;
  lineups: OfficialLineups;
}

function normalizeName(value?: string | null) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

type Resolution =
  { player: Player } | { reason: 'missing' | 'conflict' | 'ambiguous' };

function namesFor(player: Player) {
  return [player.fullName, player.name].map(name => normalizeName(name));
}

export function playerIdentity(player: Player) {
  return player.id || JSON.stringify([player.number, ...namesFor(player)]);
}

export function uniqueJerseys(players: Player[]) {
  return players.filter(
    player =>
      players.filter(other => other.number === player.number).length === 1,
  );
}

export function reconcileOfficialLineups(
  rows: OfficialLineupPlayer[],
  players: Player[],
  choices: ReadonlyMap<OfficialLineupPlayer, string>,
) {
  const available = uniqueJerseys(players);
  const resolutions = rows.map((row): Resolution => {
    const choice = choices.get(row);
    if (choice) {
      const selected = available.filter(
        player => playerIdentity(player) === choice,
      );
      return selected.length === 1
        ? { player: selected[0] }
        : { reason: 'conflict' };
    }
    if (rows.some(other => other !== row && other.number === row.number)) {
      return { reason: 'ambiguous' };
    }
    const byNumber = players.filter(player => player.number === row.number);
    const byName = players.filter(player =>
      namesFor(player).includes(normalizeName(row.name)),
    );
    if (byNumber.length > 1 || byName.length > 1)
      return { reason: 'ambiguous' };
    if (byNumber.length === 0 && byName.length === 0)
      return { reason: 'missing' };
    if (byNumber[0] && byNumber[0] === byName[0])
      return { player: byNumber[0] };
    return { reason: 'conflict' };
  });
  return rows.map((row, index) => {
    const resolution = resolutions[index];
    const duplicate =
      'player' in resolution &&
      resolutions.some(
        (other, otherIndex) =>
          index !== otherIndex &&
          'player' in other &&
          resolution.player.number === other.player.number,
      );
    return {
      row,
      resolution: duplicate ? ({ reason: 'ambiguous' } as const) : resolution,
      choice: choices.get(row) || '',
    };
  });
}

export function buildImportedLineup(
  reviewed: ReturnType<typeof reconcileOfficialLineups>,
  previous: PlayerGame[],
): PlayerGame[] {
  return reviewed.flatMap(({ row, resolution }) => {
    if (!('player' in resolution)) return [];
    const { number } = resolution.player;
    const existing = previous.find(player => player.number === number);
    return [{ ...existing, number, titular: row.titular }];
  });
}
