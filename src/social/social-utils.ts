import { Match, PlayerTeam, TableEntry } from '../types/index.js';
import { EDITORIAL_TOURNAMENT } from '../utils/tournamentRules.js';
import { comparePlayersByPositionAndNumber } from '../utils/playerOrder.js';
import { formatMatchMinute, getGoalEvents } from '../utils/functionUtils.js';
import {
  hasMatchEnded,
  hasMatchStarted,
  resolveMatchStatus,
  type ResolvedMatchStatus,
} from '../utils/matchStatus.js';
import {
  DailyMatchesVariant,
  SOCIAL_CONFIG,
  SocialPresentationOptions,
  StandingsRange,
  TemplateId,
} from './social-config.js';
export { type JourneyResultsVariant } from './social-config.js';

export type { DailyMatchesVariant, SocialPresentationOptions, StandingsRange };

export type SocialPlatform = 'instagram' | 'x';
export type SocialCopyTone = 'informative' | 'rhythm' | 'data' | 'conversation';
export type { ResolvedMatchStatus } from '../utils/matchStatus.js';

export interface SocialImageInput {
  template: TemplateId;
  matches: Match[];
  standings: TableEntry[];
  jornada?: number;
  dateKey?: string;
  matchId?: number;
  players?: PlayerTeam;
  presentation?: SocialPresentationOptions;
}

export interface SocialXThreadCopy {
  post: string;
  reply: string;
}

export interface SocialCopyOptions {
  includeLink?: boolean;
  tone?: SocialCopyTone;
}

export interface SocialScorer {
  name: string;
  ownGoal: boolean;
  minute: string;
}

export interface SocialRenderResult {
  alt: string;
  errors: string[];
  filename: string;
}

export interface FittedText {
  lines: string[];
  fontSize: number;
  truncated: boolean;
  accessibleText: string;
}

export { resolveMatchStatus } from '../utils/matchStatus.js';

const PLAYOFF_ROUNDS: Partial<
  Record<number, { label: string; article: 'los' | 'las' | 'la' }>
> = {
  20: { label: 'Cuartos de final', article: 'los' },
  21: { label: 'Semifinales', article: 'las' },
  22: { label: 'Final', article: 'la' },
};

export function formatSocialRound(jornada?: number): string {
  if (jornada === undefined) return 'Jornada';
  return PLAYOFF_ROUNDS[jornada]?.label ?? `Jornada ${jornada}`;
}

function socialRoundPhrase(jornada?: number): string {
  if (jornada === undefined) return 'la jornada';
  const phase = PLAYOFF_ROUNDS[jornada];
  return phase
    ? `${phase.article} ${phase.label.toLowerCase()}`
    : `la ${formatSocialRound(jornada)}`;
}

/** Última jornada con actividad real; conserva el contexto editorial de la tabla. */
export function latestPlayedJornada(matches: Match[]): number | undefined {
  const jornadas = matches
    .filter(
      match =>
        hasMatchStarted(match) ||
        hasMatchEnded(match) ||
        (Number.isFinite(match.golLocal) &&
          Number.isFinite(match.golVisitante)),
    )
    .map(match => match.jornada)
    .filter(Number.isFinite);
  return jornadas.length ? Math.max(...jornadas) : undefined;
}

/** Jornada editorial actual: la próxima con actividad, o la última que ya se jugó. */
export function defaultSocialJornada(
  matches: Match[],
  now = new Date(),
): number | undefined {
  const datedMatches = sortAndDeduplicateMatches(matches)
    .map(match => ({ match, date: toValidDate(match.fecha) }))
    .filter(
      (entry): entry is { match: Match; date: Date } =>
        entry.date !== undefined,
    )
    .sort((first, second) => first.date.getTime() - second.date.getTime());
  const upcoming = datedMatches.find(
    entry => entry.date.getTime() >= now.getTime(),
  );
  if (upcoming) return upcoming.match.jornada;

  const played = latestPlayedJornada(matches);
  if (played !== undefined) return played;

  const jornadas = [...new Set(matches.map(match => match.jornada))]
    .filter(Number.isFinite)
    .sort((first, second) => first - second);
  return datedMatches[datedMatches.length - 1]?.match.jornada ?? jornadas[0];
}

export function dateKey(value: string | Date): string {
  const date = toValidDate(value);
  if (!date) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SOCIAL_CONFIG.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts
      .filter(part => part.type !== 'literal')
      .map(part => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export function formatSocialDate(value: string | Date): string {
  const date = toValidDate(value);
  if (!date) return 'Fecha pendiente';
  return new Intl.DateTimeFormat(SOCIAL_CONFIG.locale, {
    timeZone: SOCIAL_CONFIG.timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

export function formatShortSocialDate(value: string | Date): string {
  const date = toValidDate(value);
  if (!date) return 'Fecha pendiente';
  return new Intl.DateTimeFormat(SOCIAL_CONFIG.locale, {
    timeZone: SOCIAL_CONFIG.timezone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(date)
    .replace('.', '');
}

function toValidDate(value: string | Date): Date | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

export function formatKickoff(time: string): string {
  const [rawHours, rawMinutes] = time.split(':');
  const hours = Number(rawHours);
  const minutes = Number(rawMinutes);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes))
    return 'HORARIO PENDIENTE';
  const period = hours >= 12 ? 'p. m.' : 'a. m.';
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${period}`;
}

/** Horario editorial de 24 horas en la zona del calendario (CDMX). */
export function formatGraphicKickoff(time: string): string {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : 'POR DEFINIR';
}

export function formatMatchCount(count: number): string {
  return `${count} ${count === 1 ? 'PARTIDO' : 'PARTIDOS'}`;
}

export function statusLabel(status: ResolvedMatchStatus): string {
  const labels: Record<ResolvedMatchStatus, string> = {
    scheduled: 'programado',
    live: 'en vivo',
    finished: 'finalizado',
    postponed: 'pospuesto',
    cancelled: 'cancelado',
  };
  return labels[status];
}

export function sortAndDeduplicateMatches(matches: Match[]): Match[] {
  const unique = new Map<number, Match>();
  matches.forEach(match => unique.set(match.idMatch, match));
  return [...unique.values()].sort((first, second) => {
    const firstDate = dateKey(first.fecha) || '9999-12-31';
    const secondDate = dateKey(second.fecha) || '9999-12-31';
    const byDate = firstDate.localeCompare(secondDate);
    return byDate || (first.hora || '').localeCompare(second.hora || '');
  });
}

export function selectTemplateMatches(input: SocialImageInput): Match[] {
  const selected = sortAndDeduplicateMatches(input.matches).filter(match =>
    input.jornada == null ? true : match.jornada === input.jornada,
  );
  const dated = input.dateKey
    ? selected.filter(match => dateKey(match.fecha) === input.dateKey)
    : selected;
  if (input.template === 'match-summary' || input.template === 'match-preview')
    return dated.filter(match => match.idMatch === input.matchId);
  return dated;
}

export function resolveSocialLineup(
  match: Match,
  side: 'local' | 'visitor',
  players?: PlayerTeam,
) {
  const team = side === 'local' ? match.local : match.visitante;
  const roster = players?.get(team.replaceAll('.', '')) || [];
  const lineup = side === 'local' ? match.lineupLocal : match.lineupVisitor;
  return (lineup || [])
    .filter(player => player.titular)
    .map(({ number }) => {
      const player = roster.find(candidate => candidate.number === number);
      return {
        number,
        name: player?.name?.trim() || `Jugador #${number}`,
        position: player?.position,
      };
    })
    .sort(comparePlayersByPositionAndNumber);
}

export function socialLineupErrors(match: Match): string[] {
  return (['local', 'visitor'] as const).flatMap(side => {
    const lineup = resolveSocialLineup(match, side);
    const team = side === 'local' ? match.local : match.visitante;
    const unique = new Set(lineup.map(player => player.number)).size;
    if (lineup.length !== 11 || unique !== 11)
      return [
        `${team}: ${unique}/11 titulares con dorsal distinto${unique !== lineup.length ? ' (hay dorsales duplicados)' : ''}.`,
      ];
    if (
      lineup.some(
        player => !Number.isInteger(player.number) || player.number < 0,
      )
    )
      return [`${team}: revisa los dorsales de los titulares.`];
    return [];
  });
}

export interface SocialMatchDayGroup {
  dateKey: string;
  label: string;
  matches: Match[];
}

export function groupMatchesByDay(matches: Match[]): SocialMatchDayGroup[] {
  const groups = new Map<string, Match[]>();
  sortAndDeduplicateMatches(matches).forEach(match => {
    const key = dateKey(match.fecha) || 'pending';
    const current = groups.get(key) || [];
    current.push(match);
    groups.set(key, current);
  });
  return [...groups.entries()].map(([key, dayMatches]) => ({
    dateKey: key,
    label:
      key === 'pending'
        ? 'FECHA PENDIENTE'
        : formatSocialDate(`${key}T12:00:00`).toLocaleUpperCase(
            SOCIAL_CONFIG.locale,
          ),
    matches: dayMatches,
  }));
}

export function dailyMatchesVariant(matches: Match[]): DailyMatchesVariant {
  if (matches.length <= 1) return 'one-match';
  if (matches.length === 2) return 'two-matches';
  if (matches.length === 3) return 'three-matches';
  return 'four-matches';
}

export function selectStandingsRange(
  standings: TableEntry[],
  range: StandingsRange,
): Array<{ entry: TableEntry; position: number }> {
  const ordered = [...standings]
    .sort(
      (first, second) =>
        second.pts - first.pts || second.dg - first.dg || second.gf - first.gf,
    )
    .map((entry, index) => ({ entry, position: index + 1 }));
  if (range === 'top') return ordered.slice(0, 8);
  if (range === 'bottom') return ordered.slice(8, 18);
  return ordered.slice(0, 18);
}

export function validateSocialInput(input: SocialImageInput): string[] {
  if (input.template === 'standings') {
    return input.standings.length
      ? []
      : ['No hay posiciones para generar la tabla.'];
  }
  const matches = selectTemplateMatches(input);
  if (!matches.length) return ['No hay partidos para la selección actual.'];
  const isResults =
    input.template === 'day-results' ||
    input.template === 'round-results' ||
    input.template === 'match-summary';
  return matches.flatMap(match => {
    if (!match.local?.trim() || !match.visitante?.trim()) {
      return [`El partido ${match.idMatch} no tiene ambos equipos.`];
    }
    if (!isResults && (!dateKey(match.fecha) || !match.hora)) {
      return [`El partido ${match.idMatch} no tiene fecha u hora.`];
    }
    if (input.template === 'match-preview') return socialLineupErrors(match);
    const status = resolveMatchStatus(match);
    const hasScore =
      Number.isFinite(match.golLocal) && Number.isFinite(match.golVisitante);
    if (
      input.template === 'match-summary' &&
      (!hasScore || status !== 'finished')
    ) {
      return [
        `El partido ${match.idMatch} debe estar finalizado y tener marcador.`,
      ];
    }
    if (isResults && !hasScore && status === 'live') {
      return [
        `El partido ${match.idMatch} no tiene marcador o estado editorial.`,
      ];
    }
    return [];
  });
}

export function buildAltText(input: SocialImageInput): string {
  if (input.template === 'match-preview') {
    const match = selectTemplateMatches(input)[0];
    if (!match) return 'Previa de partido: selecciona un partido.';
    const lineups = (['local', 'visitor'] as const).map(side => {
      const team = side === 'local' ? match.local : match.visitante;
      const names = resolveSocialLineup(match, side, input.players)
        .map(player => `${player.number}. ${player.name}`)
        .join('; ');
      return `${team}: ${names || 'titulares pendientes'}.`;
    });
    const title = socialLineupErrors(match).length
      ? 'Alineaciones pendientes'
      : 'Alineaciones confirmadas';
    return `${title}. ${match.local} contra ${match.visitante}. ${formatSocialRound(match.jornada)}, ${formatSocialDate(match.fecha)}, ${formatKickoff(match.hora)} (CDMX), ${match.estadio || 'estadio pendiente'}. ${lineups.join(' ')}`;
  }
  if (input.template === 'standings') {
    const rows = selectStandingsRange(
      input.standings,
      input.presentation?.standingsRange || 'all',
    )
      .map(
        ({ entry, position }) =>
          `${position}. ${entry.equipo}, ${entry.pts} puntos`,
      )
      .join('. ');
    return `Tabla general de Liga MX HRLV · ${EDITORIAL_TOURNAMENT.label}. ${input.jornada == null ? 'Inicio del torneo' : formatSocialRound(input.jornada)}. ${rows}`;
  }
  const matches = selectTemplateMatches(input)
    .map(match => {
      const status = resolveMatchStatus(match);
      const score =
        Number.isFinite(match.golLocal) && Number.isFinite(match.golVisitante)
          ? `, ${match.golLocal} a ${match.golVisitante}`
          : '';
      const preview =
        input.template === 'round-preview' || input.template === 'day-preview';
      const schedule = preview
        ? `, ${formatSocialDate(match.fecha)}, ${formatGraphicKickoff(match.hora)} (CDMX)${input.template === 'day-preview' ? `, ${match.estadio?.trim() || 'estadio pendiente'}` : ''}`
        : '';
      return `${match.local} contra ${match.visitante}${score}, ${statusLabel(status)}${schedule}`;
    })
    .join('. ');
  const phase = input.jornada && PLAYOFF_ROUNDS[input.jornada];
  return `${templateLabel(input.template)} de Liga MX HRLV · ${EDITORIAL_TOURNAMENT.label}${phase ? ` · ${phase.label}` : ''}. ${matches}`;
}

export function templateLabel(template: TemplateId): string {
  const labels: Record<TemplateId, string> = {
    'round-preview': 'Previa de jornada',
    'day-preview': 'Partidos del día',
    'day-results': 'Resultados del día',
    standings: 'Tabla general',
    'round-results': 'Resultados completos de jornada',
    'match-summary': 'Resumen final de partido',
    'match-preview': 'Previa con alineaciones · X',
  };
  return labels[template];
}

export function buildSocialCopy(
  input: SocialImageInput,
  platform: SocialPlatform,
  options: SocialCopyOptions = {},
): string {
  const { includeLink = true, tone = 'informative' } = options;
  const isInstagram = platform === 'instagram';
  const url = buildTrackingUrl(input, platform);
  const callToAction = !includeLink
    ? ''
    : isInstagram
      ? 'Consulta los detalles en el enlace de la bio.'
      : `Consulta los detalles en: ${url}`;
  const phase = input.jornada && PLAYOFF_ROUNDS[input.jornada];
  const round = input.jornada
    ? `${phase ? ' · ' : ' '}${formatSocialRound(input.jornada)}`
    : '';
  const roundPhrase = socialRoundPhrase(input.jornada);
  const roundSubject = `${roundPhrase[0].toUpperCase()}${roundPhrase.slice(1)}`;
  const plural = phase && phase.article !== 'la';
  const matches = selectTemplateMatches(input);
  const summary = matches
    .slice(0, input.template === 'round-results' ? 9 : 5)
    .map(match => {
      const hasScore =
        Number.isFinite(match.golLocal) && Number.isFinite(match.golVisitante);
      return hasScore
        ? `${socialTeamMention(match.local, platform)} ${match.golLocal}–${match.golVisitante} ${socialTeamMention(match.visitante, platform)}`
        : `${socialTeamMention(match.local, platform)} vs ${socialTeamMention(match.visitante, platform)}`;
    })
    .join('\n');
  const withCallToAction = (body: string, hashtags: string) =>
    [body, callToAction, hashtags].filter(Boolean).join('\n\n');
  const previewMatch =
    input.template === 'match-preview' ? matches[0] : undefined;
  const previewPair = previewMatch
    ? `${socialTeamMention(previewMatch.local, 'x')} vs ${socialTeamMention(previewMatch.visitante, 'x')}`
    : 'Partido por seleccionar';
  const previewCopy = (lead: string) =>
    withCallToAction(
      `${lead}\n${previewPair}${previewMatch ? `\n${formatKickoff(previewMatch.hora)} · ${formatSocialRound(previewMatch.jornada)}` : ''}`,
      '#LigaMX',
    );
  const previewTitle =
    previewMatch && !socialLineupErrors(previewMatch).length
      ? 'Alineaciones confirmadas'
      : 'Alineaciones pendientes';
  const informative: Record<TemplateId, string> = {
    'match-preview': previewCopy(`⚽ ${previewTitle}.`),
    'round-preview': withCallToAction(
      `⚽ Todo listo para ${roundPhrase} de Liga MX HRLV.\n\nPartidos, fechas y horarios para no perderte nada.`,
      '#LigaMX #FutbolMexicano #LigaMXHRLV',
    ),
    'day-preview': withCallToAction(
      `⚽ Partidos de hoy${input.dateKey ? `, ${formatSocialDate(`${input.dateKey}T12:00:00`)}` : ''}.\n\n${summary}`,
      '#LigaMX #FutbolMexicano',
    ),
    'day-results': withCallToAction(
      `📊 Resultados del día${round}.\n\n${summary}`,
      '#LigaMX #Resultados',
    ),
    standings: withCallToAction(
      `📈 Así marcha la tabla general${round ? ` después de ${roundPhrase}` : ''}.`,
      '#LigaMX #TablaGeneral',
    ),
    'round-results': withCallToAction(
      `🏁 Resultados completos de ${roundPhrase}.\n\n${summary}`,
      '#LigaMX #Resultados',
    ),
    'match-summary': withCallToAction(
      `🏁 Marcador final${round}.\n\n${summary}`,
      '#LigaMX #Resultados',
    ),
  };
  const count = matches.length;
  const leader = input.standings.reduce<TableEntry | undefined>(
    (current, entry) => (!current || entry.pts > current.pts ? entry : current),
    undefined,
  );
  const copies: Record<SocialCopyTone, Record<TemplateId, string>> = {
    informative,
    rhythm: {
      'match-preview': previewCopy(
        `⚽ Se acerca el silbatazo. ${previewTitle}.`,
      ),
      'round-preview': withCallToAction(
        `⚽ ${roundSubject} se ${plural ? 'acercan' : 'acerca'}. Revisa los cruces, fechas y horarios antes del silbatazo inicial.`,
        '#LigaMX #FutbolMexicano #LigaMXHRLV',
      ),
      'day-preview': withCallToAction(
        `⚽ Hoy hay actividad${input.dateKey ? `, ${formatSocialDate(`${input.dateKey}T12:00:00`)}` : ''}. Estos son los partidos en el calendario.\n\n${summary}`,
        '#LigaMX #FutbolMexicano',
      ),
      'day-results': withCallToAction(
        `🏁 Así cerró la actividad${round ? ` de ${roundPhrase}` : ''}.\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
      standings: withCallToAction(
        `📈 Este es el corte actual de la tabla${round ? ` tras ${roundPhrase}` : ''}.`,
        '#LigaMX #TablaGeneral',
      ),
      'round-results': withCallToAction(
        `🏁 ${roundSubject} ${plural ? 'cerraron' : 'cerró'} con estos marcadores.\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
      'match-summary': withCallToAction(
        `🏁 El partido quedó definido con este marcador${round}.\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
    },
    data: {
      'match-preview': previewCopy(
        previewTitle === 'Alineaciones confirmadas'
          ? '📋 Los 22 titulares del partido.'
          : '📋 Registro de titulares pendiente.',
      ),
      'round-preview': withCallToAction(
        `📅 ${formatSocialRound(input.jornada)} en números: ${count} ${count === 1 ? 'partido programado' : 'partidos programados'}.`,
        '#LigaMX #FutbolMexicano #LigaMXHRLV',
      ),
      'day-preview': withCallToAction(
        `📅 ${count} ${count === 1 ? 'partido programado' : 'partidos programados'} para hoy${input.dateKey ? `, ${formatSocialDate(`${input.dateKey}T12:00:00`)}` : ''}.\n\n${summary}`,
        '#LigaMX #FutbolMexicano',
      ),
      'day-results': withCallToAction(
        `📊 ${count} ${count === 1 ? 'resultado registrado' : 'resultados registrados'}${round}.\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
      standings: withCallToAction(
        `📈 Corte de tabla${round ? ` después de ${roundPhrase}` : ''}${leader ? `: ${socialTeamMention(leader.equipo, platform)} suma ${leader.pts} puntos` : ''}.`,
        '#LigaMX #TablaGeneral',
      ),
      'round-results': withCallToAction(
        `📊 ${count} ${count === 1 ? 'marcador final' : 'marcadores finales'} de ${roundPhrase}.\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
      'match-summary': withCallToAction(
        `📊 Marcador final${round}.\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
    },
    conversation: {
      'match-preview': previewCopy(`⚽ ${previewTitle}. ¿Qué duelo seguirás?`),
      'round-preview': withCallToAction(
        `⚽ ¿Qué partido de ${roundPhrase} tienes marcado en el calendario?`,
        '#LigaMX #FutbolMexicano #LigaMXHRLV',
      ),
      'day-preview': withCallToAction(
        `⚽ ¿Qué partido seguirás hoy${input.dateKey ? `, ${formatSocialDate(`${input.dateKey}T12:00:00`)}` : ''}?\n\n${summary}`,
        '#LigaMX #FutbolMexicano',
      ),
      'day-results': withCallToAction(
        `🏁 ¿Qué resultado del día te llamó más la atención?\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
      standings: withCallToAction(
        `📈 ¿Cómo lees este corte de la tabla${round ? ` después de ${roundPhrase}` : ''}?`,
        '#LigaMX #TablaGeneral',
      ),
      'round-results': withCallToAction(
        `🏁 ¿Qué marcador de ${roundPhrase} te llamó más la atención?\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
      'match-summary': withCallToAction(
        `🏁 ¿Qué lectura haces de este marcador final${round}?\n\n${summary}`,
        '#LigaMX #Resultados',
      ),
    },
  };
  return copies[tone][input.template];
}

const CLASSIC_PAIRS = [
  ['América', 'Guadalajara'],
  ['América', 'Cruz Azul'],
  ['América', 'Universidad Nacional'],
  ['Monterrey', 'Tigres de la U.A.N.L.'],
] as const;

function isClassic(match: Match): boolean {
  return CLASSIC_PAIRS.some(
    ([first, second]) =>
      (match.local === first && match.visitante === second) ||
      (match.local === second && match.visitante === first),
  );
}

function resultLine(match: Match): string {
  return `${socialTeamMention(match.local, 'x')} ${match.golLocal}–${match.golVisitante} ${socialTeamMention(match.visitante, 'x')}`;
}

/** Copy listo para publicar manualmente como un hilo de dos posts en X. */
export function buildXRoundResultsThread(
  input: SocialImageInput,
  tone: SocialCopyTone = 'informative',
): SocialXThreadCopy {
  const matches = selectTemplateMatches({
    ...input,
    matchId: undefined,
  }).filter(
    match =>
      resolveMatchStatus(match) === 'finished' &&
      Number.isFinite(match.golLocal) &&
      Number.isFinite(match.golVisitante),
  );
  const ranked = matches
    .map((match, index) => ({ match, index }))
    .sort((first, second) => {
      const classicOrder =
        Number(isClassic(second.match)) - Number(isClassic(first.match));
      if (classicOrder) return classicOrder;
      const firstGoals =
        (first.match.golLocal || 0) + (first.match.golVisitante || 0);
      const secondGoals =
        (second.match.golLocal || 0) + (second.match.golVisitante || 0);
      if (secondGoals !== firstGoals) return secondGoals - firstGoals;
      const firstDifference = Math.abs(
        (first.match.golLocal || 0) - (first.match.golVisitante || 0),
      );
      const secondDifference = Math.abs(
        (second.match.golLocal || 0) - (second.match.golVisitante || 0),
      );
      return secondDifference - firstDifference || first.index - second.index;
    });
  const phase = input.jornada && PLAYOFF_ROUNDS[input.jornada];
  const shortRound = `J${input.jornada || ''}`;
  const roundLabel = phase ? `· ${phase.label}` : shortRound;
  const roundPhrase = socialRoundPhrase(input.jornada);
  const plural = phase && phase.article !== 'la';
  const headers: Record<SocialCopyTone, string> = {
    informative: `🏁 Resultados ${roundLabel}`,
    rhythm: `🏁 Así ${plural ? 'cerraron' : 'cerró'} ${phase ? roundPhrase : `la ${shortRound}`}`,
    data: `📊 Marcadores ${roundLabel}`,
    conversation: `🏁 Lo que ${plural ? 'dejaron' : 'dejó'} ${phase ? roundPhrase : shortRound}`,
  };
  const header = headers[tone].trim();
  const suffix = '#LigaMX #Resultados';
  const lines: string[] = [];
  for (const { match } of ranked) {
    const next = [...lines, resultLine(match)];
    const candidate = `${header}\n\n${next.join('\n')}\n\n${suffix}`;
    if (candidate.length <= 280) lines.push(resultLine(match));
  }
  return {
    post: `${header}\n\n${lines.join('\n')}\n\n${suffix}`,
    reply: `Consulta marcadores, fichas y detalles de ${roundPhrase}:\n${buildTrackingUrl(input, 'x')}`,
  };
}

/**
 * Hilo manual de X: la publicación principal lleva sólo copy e imagen, y el
 * enlace siempre queda reservado para la respuesta que se pega después.
 */
export function buildXThreadCopy(
  input: SocialImageInput,
  tone: SocialCopyTone = 'informative',
): SocialXThreadCopy {
  if (input.template === 'round-results')
    return buildXRoundResultsThread(input, tone);
  return {
    post: buildSocialCopy(input, 'x', { includeLink: false, tone }),
    reply: `Consulta los detalles de ${input.jornada ? socialRoundPhrase(input.jornada) : 'Liga MX HRLV'}:\n${buildTrackingUrl(input, 'x')}`,
  };
}

export function resolveMatchScorers(
  match: Match,
  players: PlayerTeam,
): { local: SocialScorer[]; visitor: SocialScorer[] } {
  const resolve = (team: string, number: number) =>
    players
      .get(team.replaceAll('.', ''))
      ?.find(player => player.number === number)?.name || `Jugador #${number}`;
  const scorers = {
    local: [] as SocialScorer[],
    visitor: [] as SocialScorer[],
  };
  getGoalEvents(match.events || []).forEach(goal => {
    const creditedTeam = goal.team === 'local' ? match.local : match.visitante;
    const playerTeam = goal.ownGoal
      ? goal.team === 'local'
        ? match.visitante
        : match.local
      : creditedTeam;
    const side = goal.team === 'local' ? 'local' : 'visitor';
    scorers[side].push({
      name: resolve(playerTeam, goal.player),
      ownGoal: Boolean(goal.ownGoal),
      minute: formatMatchMinute(goal.minute, goal.addedTime),
    });
  });
  return scorers;
}

const SOCIAL_CAMPAIGN = EDITORIAL_TOURNAMENT.label
  .toLocaleLowerCase(SOCIAL_CONFIG.locale)
  .replace(/\s+/g, '_');

const TRACKING_CONTENT: Record<TemplateId, string> = {
  'round-preview': 'previa',
  'day-preview': 'previa_dia',
  'day-results': 'resultados_dia',
  standings: 'tabla',
  'round-results': 'cierre',
  'match-preview': 'alineaciones',
  'match-summary': 'resultado_partido',
};

function tagSocialUrl(
  url: URL,
  platform: SocialPlatform,
  content: string,
): string {
  url.searchParams.set('utm_source', platform);
  url.searchParams.set('utm_medium', 'social');
  url.searchParams.set('utm_campaign', SOCIAL_CAMPAIGN);
  url.searchParams.set('utm_content', content);
  return url.toString();
}

/** La bio es un enlace permanente: no se atribuye a una pieza concreta. */
export function buildSocialBioUrl(): string {
  return tagSocialUrl(new URL(SOCIAL_CONFIG.siteUrl), 'instagram', 'bio');
}

/** Las piezas de Instagram usan este enlace sólo en Stories clicables. */
export function buildTrackingUrl(
  input: SocialImageInput,
  platform: SocialPlatform,
): string {
  const url = new URL(SOCIAL_CONFIG.siteUrl);
  const match =
    input.template === 'match-preview' || input.template === 'match-summary'
      ? selectTemplateMatches(input)[0]
      : undefined;
  if (match) {
    url.searchParams.set('match', String(match.idMatch));
  } else {
    url.searchParams.set(
      'tab',
      input.template === 'standings' ? 'Tabla General' : 'Calendario',
    );
    if (input.template !== 'standings' && input.jornada != null)
      url.searchParams.set('filterJornada', String(input.jornada));
  }
  const content = [
    input.jornada == null
      ? 'inicio'
      : `j${String(input.jornada).padStart(2, '0')}`,
    TRACKING_CONTENT[input.template],
    input.dateKey,
    match ? `p${match.idMatch}` : undefined,
  ]
    .filter(Boolean)
    .join('_');
  return tagSocialUrl(url, platform, content);
}

export function buildRenderResult(input: SocialImageInput): SocialRenderResult {
  const errors = validateSocialInput(input);
  const date = input.dateKey || new Date().toISOString().slice(0, 10);
  return {
    alt: buildAltText(input),
    errors,
    filename: `liga-mx-hrlv-${input.template}-j${input.jornada || 'actual'}${input.template === 'match-preview' && input.matchId != null ? `-p${input.matchId}` : ''}-${date}.png`,
  };
}

export const socialMediaUsernames = {
  america: {
    x: 'ClubAmerica',
    instagram: 'clubamerica',
  },
  atlante: {
    x: 'Atlante',
    instagram: 'atlantefc',
  },
  atlas: {
    x: 'atlasfc',
    instagram: 'atlasfc',
  },
  clubAtleticoDeSanLuis: {
    x: 'AtletideSanLuis',
    instagram: 'atletidesanluis',
  },
  cruzAzul: {
    x: 'CruzAzul',
    instagram: 'cruzazul',
  },
  fcJuarez: {
    x: 'fcjuarezoficial',
    instagram: 'fc_juarez',
  },
  gallosBlancosDeQueretaro: {
    x: 'Club_Queretaro',
    instagram: 'clubqueretaro',
  },
  guadalajara: {
    x: 'Chivas',
    instagram: 'chivas',
  },
  leon: {
    x: 'clubleonfc',
    instagram: 'clubleon_oficial',
  },
  monterrey: {
    x: 'Rayados',
    instagram: 'rayados',
  },
  necaxa: {
    x: 'ClubNecaxa',
    instagram: 'clubnecaxa',
  },
  pachuca: {
    x: 'Tuzos',
    instagram: 'tuzosoficial',
  },
  pueblaFc: {
    x: 'ClubPueblaMX',
    instagram: 'clubpuebla',
  },
  santosLaguna: {
    x: 'ClubSantos',
    instagram: 'clubsantos',
  },
  tijuana: {
    x: 'Xolos',
    instagram: 'xolos',
  },
  toluca: {
    x: 'TolucaFC',
    instagram: 'tolucafc',
  },
  tigresDeLaUanl: {
    x: 'TigresOficial',
    instagram: 'clubtigres',
  },
  universidadNacional: {
    x: 'PumasMX',
    instagram: 'pumasmx',
  },
} satisfies Record<string, Record<SocialPlatform, string>>;

/** Relaciona los nombres del calendario con las claves del catálogo de cuentas. */
export function socialTeamMention(
  team: string,
  platform: SocialPlatform,
): string {
  const normalize = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase();
  const key = normalize(team);
  const account = Object.entries(socialMediaUsernames).find(
    ([name]) => normalize(name) === key,
  )?.[1][platform];
  return account ? `@${account.replace(/^@+/, '')}` : team;
}
