import type { Match, PlayerGame, TeamSide } from '../types/index.js';
import { getCardEvents, getSubstitutionEvents } from './functionUtils.js';
import {
  getLatestMatchPhase,
  isRegulationEndBeforeRecordedExtraTime,
  resolveMatchStatus,
} from './matchStatus.js';
import { formatDate, formatDateDDMMYYYY } from './dateUtils.js';
import {
  JORNADA_LIGUILLA,
  REGULAR_SEASON_LAST_JORNADA,
} from './tournamentRules.js';

export interface PlayerAppearance {
  match: Match;
  minutes: number;
  starter: boolean | undefined;
}

/** Devuelve null si el suplente de la alineación no registró participación. */
export function getLineupPlayerMinutes(
  player: PlayerGame,
  match: Match,
  side: TeamSide,
): number | null {
  // Los registros históricos sin titularidad explícita conservan sus minutos.
  const listedSubstitute = player.titular === false;
  const substitutions = getSubstitutionEvents(match.events);
  const entry =
    listedSubstitute || player.entroDeCambio
      ? substitutions.find(
          event => event.team === side && event.playerIn === player.number,
        )
      : undefined;
  const exit =
    listedSubstitute || player.salioDeCambio
      ? substitutions.find(
          event => event.team === side && event.playerOut === player.number,
        )
      : undefined;
  if (
    listedSubstitute &&
    !player.entroDeCambio &&
    !player.salioDeCambio &&
    !entry &&
    !exit
  ) {
    return null;
  }

  const lastPhase = getLatestMatchPhase(match.events);
  const playedExtraTime = lastPhase && (
    ['1TE', '2TE', 'PEN'].includes(lastPhase.period) ||
    isRegulationEndBeforeRecordedExtraTime(match, lastPhase)
  );
  const endMinute = playedExtraTime ? 120 : 90;
  const inMinute = entry?.minute ?? 0;
  const outMinute =
    exit || player.salioDeCambio
      ? (exit?.minute ?? endMinute)
      : (getCardEvents(match.events).find(
          event =>
            event.team === side &&
            event.player === player.number &&
            event.cardType === 'red',
        )?.minute ?? endMinute);
  return outMinute - inMinute;
}

export function appearanceDate(match: Match): Date | null {
  const date =
    match.fecha instanceof Date
      ? match.fecha
      : formatDate(match.fecha, match.hora || '00:00');
  return date instanceof Date && Number.isFinite(date.getTime()) ? date : null;
}

export function appearanceDateLabel(match: Match): string {
  const date = appearanceDate(match);
  return date ? formatDateDDMMYYYY(date) : '—';
}

export function appearancePhase(match: Match): string {
  if (match.jornada >= 1 && match.jornada <= REGULAR_SEASON_LAST_JORNADA)
    return 'Fase regular';
  return (
    JORNADA_LIGUILLA.find(phase => phase.id === match.jornada)?.descripcion ??
    '—'
  );
}

/** Solo participaciones del equipo consultado; también alimentan los totales PJ/Min. */
export function getTeamPlayerAppearances(
  matches: Match[],
  team: string,
): Map<number, PlayerAppearance[]> {
  const appearances = new Map<number, PlayerAppearance[]>();
  for (const match of matches) {
    if (resolveMatchStatus(match) !== 'finished') continue;
    if (match.local !== team && match.visitante !== team) continue;
    const side = match.local === team ? 'local' : 'visitor';
    const lineup = side === 'local' ? match.lineupLocal : match.lineupVisitor;
    for (const player of lineup || []) {
      const minutes = getLineupPlayerMinutes(player, match, side);
      if (minutes === null) continue;
      const rows = appearances.get(player.number) ?? [];
      rows.push({
        match,
        minutes,
        starter: player.titular ?? (player.entroDeCambio ? false : undefined),
      });
      appearances.set(player.number, rows);
    }
  }
  for (const rows of appearances.values()) {
    rows.sort(
      (a, b) =>
        (appearanceDate(a.match)?.getTime() ?? 0) -
          (appearanceDate(b.match)?.getTime() ?? 0) ||
        a.match.idMatch - b.match.idMatch,
    );
  }
  return appearances;
}
