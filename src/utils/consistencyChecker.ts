import { GoalMatchEvent, Match, PlayerTeam } from '../types/index.js';
import { formatDate } from './dateUtils.js';
import { LIGUILLA } from './constants.js';
import { resolveMatchStatus } from './matchStatus.js';

export type ConsistencyIssueKind =
  | 'invalid-schedule'
  | 'missing-lineup'
  | 'invalid-official-id'
  | 'duplicate-official-id'
  | 'duplicate-lineup-jersey'
  | 'too-many-starters'
  | 'duplicate-jersey'
  | 'score-event-mismatch'
  | 'incomplete-playoff';

export interface ConsistencyIssue {
  id: string;
  kind: ConsistencyIssueKind;
  title: string;
  detail: string;
  href: string;
}

function matchHref(match: Match): string {
  return `?tab=Calendario&match=${encodeURIComponent(String(match.idMatch))}`;
}

// RTDB omits empty arrays and can return sparse collections as objects.
function values<T>(collection: T[] | null | undefined): T[] {
  return Object.values(collection || {}).filter(item => item != null);
}

export function rosterProgress(teams: string[], players: PlayerTeam) {
  const rows = [...new Set(teams.filter(team => team.trim()))].map(team => ({
    team,
    count: values(players.get(team.replaceAll('.', ''))).filter(player => !player.historical).length,
    href: `?tab=Tabla%20General&team=${encodeURIComponent(team)}`,
  }));
  return { rows, loaded: rows.filter(row => row.count > 0).length, total: rows.length };
}

function scheduledDate(match: Match): Date | null {
  const date = formatDate(match.fecha, match.hora);
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
}

function addMatchIssues(issues: ConsistencyIssue[], matches: Match[], now: Date) {
  const ids = new Map<number, Match[]>();
  for (const original of matches) {
    if (!hasTeams(original)) continue;
    const match = {
      ...original,
      events: values(original.events),
      lineupLocal: values(original.lineupLocal),
      lineupVisitor: values(original.lineupVisitor),
    };
    const status = resolveMatchStatus(match);
    const date = scheduledDate(match);
    const id = match.ligaMxMatchId;
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
      const group = ids.get(id) || [];
      group.push(match);
      ids.set(id, group);
    } else if (status !== 'cancelled') {
      issues.push({
        id: `official-id-${match.idMatch}`,
        kind: 'invalid-official-id',
        title: id == null ? 'ID oficial sin registrar' : 'ID oficial inválido',
        detail: `${match.local} vs ${match.visitante}: registra el idPartido oficial como entero positivo.`,
        href: matchHref(match),
      });
    }
    if (status === 'cancelled' || status === 'postponed') continue;
    if (!date) {
      issues.push({
        id: `schedule-${match.idMatch}`,
        kind: 'invalid-schedule',
        title: 'Fecha u horario inválido',
        detail: `${match.local} vs ${match.visitante} no tiene una fecha y hora CDMX válidas.`,
        href: matchHref(match),
      });
    }
    const offset = date ? date.getTime() - now.getTime() : Infinity;
    const actionable = status === 'live' || status === 'finished' ||
      (offset >= -3 * 60 * 60 * 1000 && offset <= 60 * 60 * 1000);
    for (const [side, lineup] of [
      ['Local', match.lineupLocal],
      ['Visitante', match.lineupVisitor],
    ] as const) {
      const starters = lineup.filter(player => player.titular).length;
      if (starters > 11) {
        issues.push({
          id: `starters-${match.idMatch}-${side}`,
          kind: 'too-many-starters',
          title: 'Más de once titulares',
          detail: `${match.local} vs ${match.visitante}: ${side.toLowerCase()} tiene ${starters} titulares.`,
          href: matchHref(match),
        });
      } else if (actionable && starters < 11) {
        issues.push({
          id: `missing-lineup-${match.idMatch}-${side}`,
          kind: 'missing-lineup',
          title: 'Alineación pendiente o incompleta',
          detail: `${match.local} vs ${match.visitante}: ${side.toLowerCase()} tiene ${starters} de 11 titulares.`,
          href: matchHref(match),
        });
      }
      const numbers = lineup.map(player => player.number);
      if (new Set(numbers).size !== numbers.length) {
        issues.push({
          id: `lineup-jersey-${match.idMatch}-${side}`,
          kind: 'duplicate-lineup-jersey',
          title: 'Dorsal repetido en alineación',
          detail: `${match.local} vs ${match.visitante}: dorsal repetido en ${side.toLowerCase()}.`,
          href: matchHref(match),
        });
      }
    }

    const goals = match.events.filter(
      (event): event is GoalMatchEvent => event.type === 'goal' && event.period !== 'PEN',
    );
    if (
      (goals.length > 0 || status === 'finished') &&
      typeof match.golLocal === 'number' &&
      typeof match.golVisitante === 'number'
    ) {
      const fromEvents = goals.reduce(
        (score, goal) => {
          if (goal.team === 'local') score.local += 1;
          else if (goal.team === 'visitor') score.visitante += 1;
          return score;
        },
        { local: 0, visitante: 0 },
      );
      if (
        fromEvents.local !== match.golLocal ||
        fromEvents.visitante !== match.golVisitante
      ) {
        issues.push({
          id: `goals-${match.idMatch}`,
          kind: 'score-event-mismatch',
          title: 'Marcador y eventos no coinciden',
          detail: `${match.local} vs ${match.visitante}: marcador ${match.golLocal}-${match.golVisitante}; eventos ${fromEvents.local}-${fromEvents.visitante}.`,
          href: matchHref(match),
        });
      }
    }
  }
  for (const [id, group] of ids) {
    if (group.length < 2) continue;
    for (const match of group) {
      issues.push({
        id: `duplicate-official-id-${match.idMatch}`,
        kind: 'duplicate-official-id',
        title: 'ID oficial duplicado',
        detail: `${match.local} vs ${match.visitante}: el ID ${id} se usa en ${group.length} partidos.`,
        href: matchHref(match),
      });
    }
  }
}

function addDuplicateJerseys(issues: ConsistencyIssue[], players: PlayerTeam) {
  players.forEach((roster, team) => {
    const numbers = new Map<number, number>();
    values(roster).filter(player => !player.historical).forEach(player => {
      numbers.set(player.number, (numbers.get(player.number) || 0) + 1);
    });
    numbers.forEach((count, number) => {
      if (count > 1) {
        issues.push({
          id: `jersey-${team}-${number}`,
          kind: 'duplicate-jersey',
          title: 'Dorsal duplicado',
          detail: `${team} tiene ${count} jugadores activos con el dorsal ${number}.`,
          href: `?tab=Tabla%20General&team=${encodeURIComponent(team)}`,
        });
      }
    });
  });
}

function hasTeams(match: Match | undefined): boolean {
  return Boolean(match?.local?.trim() && match.visitante?.trim());
}

function addPlayoffIssues(issues: ConsistencyIssue[], matches: Match[]) {
  const series = [
    LIGUILLA.quarter1,
    LIGUILLA.quarter2,
    LIGUILLA.quarter3,
    LIGUILLA.quarter4,
    LIGUILLA.semi1,
    LIGUILLA.semi2,
    LIGUILLA.final,
  ];
  for (const current of series) {
    const ida = matches.find(match => match.idMatch === current.ida.id);
    const vuelta = matches.find(match => match.idMatch === current.vuelta.id);
    const idaReady = hasTeams(ida);
    const vueltaReady = hasTeams(vuelta);
    const inconsistentTeams =
      idaReady &&
      vueltaReady &&
      (ida!.local !== vuelta!.visitante || ida!.visitante !== vuelta!.local);
    if (idaReady !== vueltaReady || inconsistentTeams) {
      const target = ida || vuelta;
      if (!target) continue;
      issues.push({
        id: `playoff-${current.ida.id}`,
        kind: 'incomplete-playoff',
        title: 'Serie de liguilla incompleta',
        detail: `La serie ${current.ida.id}/${current.vuelta.id} no tiene participantes coherentes en ida y vuelta.`,
        href: matchHref(target),
      });
    }
  }
}

/** Pure, read-only diagnostic used by the admin consistency center. */
export function analyzeConsistency(
  matches: Match[],
  players: PlayerTeam,
  now = new Date(),
): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = [];
  addMatchIssues(issues, matches, now);
  addDuplicateJerseys(issues, players);
  addPlayoffIssues(issues, matches);
  return issues;
}
