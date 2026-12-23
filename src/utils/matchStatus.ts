import { Match, PhaseMatchEvent } from '../types/index.js';
import { LIGUILLA } from './constants.js';
import {
  getPhaseEvents,
  hasDecisivePenaltyScore,
  sortMatchEvents,
} from './functionUtils.js';

export const MATCH_PHASE_LABELS: Record<PhaseMatchEvent['phase'], string> = {
  start: 'Inicio del partido',
  halftime: 'Medio tiempo',
  secondHalf: 'Inicio del segundo tiempo',
  regulationEnd: 'Fin del tiempo reglamentario',
  extraTimeFirstHalf: 'Inicio del primer tiempo extra',
  extraTimeHalftime: 'Descanso de tiempo extra',
  extraTimeSecondHalf: 'Inicio del segundo tiempo extra',
  penalties: 'Fin del tiempo extra · Tanda de penales',
  fulltime: 'Fin del partido',
};

const LIVE_PERIOD_LABELS: Record<PhaseMatchEvent['phase'], string | null> = {
  start: '1T',
  halftime: 'Descanso',
  secondHalf: '2T',
  regulationEnd: MATCH_PHASE_LABELS.regulationEnd,
  extraTimeFirstHalf: 'Primer tiempo extra',
  extraTimeHalftime: MATCH_PHASE_LABELS.extraTimeHalftime,
  extraTimeSecondHalf: 'Segundo tiempo extra',
  penalties: 'Tanda de penales',
  fulltime: null,
};

export type ResolvedMatchStatus =
  | 'scheduled'
  | 'live'
  | 'finished'
  | 'postponed'
  | 'cancelled';

export function resolveMatchStatus(match: Match): ResolvedMatchStatus {
  if (match.status === 'postponed' || match.status === 'cancelled')
    return match.status;
  if (hasMatchEnded(match)) return 'finished';
  if (hasMatchStarted(match)) return 'live';
  return 'scheduled';
}

export function hasMatchStarted(match: Match): boolean {
  return getPhaseEvents(match.events || []).some(
    event => event.phase === 'start',
  );
}

export function hasMatchEnded(match: Match): boolean {
  const phase = getLatestMatchPhase(match.events);
  if (phase?.phase !== 'fulltime') return false;
  return (
    !isRegulationEndBeforeRecordedExtraTime(match, phase) ||
    hasDecisivePenaltyScore(match)
  );
}

export function getLatestMatchPhase(events: Match['events'] = []) {
  const phases = sortMatchEvents(getPhaseEvents(events));
  return phases[phases.length - 1];
}

export function getRecordedExtraTimePeriod(events: Match['events'] = []) {
  if (events.some(event => event.period === '2TE')) return '2TE';
  if (events.some(event => event.period === '1TE')) return '1TE';
  return null;
}

export function isRegulationEndBeforeRecordedExtraTime(
  match: Match,
  phase: PhaseMatchEvent,
): boolean {
  return (
    match.idMatch === LIGUILLA.final.vuelta.id &&
    phase.phase === 'fulltime' &&
    phase.period === '2T' &&
    getRecordedExtraTimePeriod(match.events || []) !== null
  );
}

export function getActiveExtraTimePeriod(match: Match) {
  const phase = getLatestMatchPhase(match.events);
  if (phase?.phase === 'extraTimeFirstHalf') return '1TE';
  if (phase?.phase === 'extraTimeSecondHalf') return '2TE';
  if (phase && isRegulationEndBeforeRecordedExtraTime(match, phase))
    return getRecordedExtraTimePeriod(match.events);
  return null;
}

export function isMatchLive(match: Match): boolean {
  return resolveMatchStatus(match) === 'live';
}

export function getLiveMatchPeriodLabel(match: Match): string | null {
  if (!isMatchLive(match)) return null;

  const latestPhase = getLatestMatchPhase(match.events);
  if (latestPhase && isRegulationEndBeforeRecordedExtraTime(match, latestPhase)) {
    return getRecordedExtraTimePeriod(match.events) === '2TE'
      ? LIVE_PERIOD_LABELS.extraTimeSecondHalf
      : LIVE_PERIOD_LABELS.extraTimeFirstHalf;
  }
  return latestPhase ? LIVE_PERIOD_LABELS[latestPhase.phase] ?? null : '1T';
}

export function lineupsReadyBeforeKickoff(match: Match): boolean {
  if (hasMatchStarted(match)) return false;
  return (
    countStarters(match.lineupLocal || []) === 11 &&
    countStarters(match.lineupVisitor || []) === 11
  );
}

function countStarters(lineup: Match['lineupLocal']): number {
  return lineup.filter(player => player.titular).length;
}
