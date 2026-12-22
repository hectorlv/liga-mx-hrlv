import type { Match } from '../types/index.js';
import { formatDate } from './dateUtils.js';
import { resolveMatchStatus } from './matchStatus.js';
import { EDITORIAL_TOURNAMENT } from './tournamentRules.js';

const CALENDAR_HOST = 'ligamx.hectorrlove.com';
const MATCH_DURATION_MS = 2 * 60 * 60 * 1000;

interface CalendarMatch {
  match: Match;
  start: Date;
  uid: string;
}

function matchUid(match: Match): string | null {
  const official = match.ligaMxMatchId;
  if (
    typeof official === 'number' &&
    Number.isSafeInteger(official) &&
    official > 0
  ) {
    return `partido-${official}@${CALENDAR_HOST}`;
  }
  if (!Number.isSafeInteger(match.idMatch) || match.idMatch < 0) return null;
  return `${EDITORIAL_TOURNAMENT.id}-${match.idMatch}@${CALENDAR_HOST}`;
}

/** Calendar entries only for upcoming, scheduled games with a real kickoff. */
export function getTeamCalendarMatches(
  matches: Match[],
  team: string,
  now: Date = new Date(),
): CalendarMatch[] {
  if (!team.trim() || !Number.isFinite(now.getTime())) return [];
  const entries: CalendarMatch[] = [];
  for (const match of matches) {
    if (
      !match.local?.trim() ||
      !match.visitante?.trim() ||
      (match.local !== team && match.visitante !== team)
    )
      continue;
    const events = Object.values(match.events ?? {}).filter(Boolean);
    if (resolveMatchStatus({ ...match, events }) !== 'scheduled') continue;
    const start = formatDate(match.fecha, match.hora);
    const uid = matchUid(match);
    if (
      start instanceof Date &&
      Number.isFinite(start.getTime()) &&
      start.getTime() >= now.getTime() &&
      uid
    ) {
      entries.push({ match, start, uid });
    }
  }
  entries.sort(
    (a, b) =>
      a.start.getTime() - b.start.getTime() || a.uid.localeCompare(b.uid),
  );
  const seen = new Set<string>();
  return entries.filter(({ uid }) => {
    if (seen.has(uid)) return false;
    seen.add(uid);
    return true;
  });
}

function calendarText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function calendarDate(date: Date): string {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, '');
}

/** RFC 5545 content lines use CRLF and fold at 75 UTF-8 octets. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  let segment = '';
  let bytes = 0;
  const segments: string[] = [];
  for (const char of line) {
    const width = encoder.encode(char).length;
    if (bytes + width > 75) {
      segments.push(segment);
      segment = ' ';
      bytes = 1;
    }
    segment += char;
    bytes += width;
  }
  segments.push(segment);
  return segments.join('\r\n');
}

export function buildTeamCalendar(
  matches: Match[],
  team: string,
  now: Date = new Date(),
): { filename: string; content: string; count: number } | null {
  const entries = getTeamCalendarMatches(matches, team, now);
  if (!entries.length) return null;
  const stamp = calendarDate(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Liga MX HRLV//Calendario de partidos//ES',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${calendarText(`${team} · ${EDITORIAL_TOURNAMENT.label}`)}`,
  ];
  for (const { match, start, uid } of entries) {
    const end = new Date(start.getTime() + MATCH_DURATION_MS);
    const round =
      EDITORIAL_TOURNAMENT.postseason.jornadas.find(
        item => item.id === match.jornada,
      )?.descripcion ?? `Jornada ${match.jornada}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${calendarDate(start)}`,
      `DTEND:${calendarDate(end)}`,
      `SUMMARY:${calendarText(`${match.local} vs ${match.visitante}`)}`,
      `DESCRIPTION:${calendarText(`${EDITORIAL_TOURNAMENT.label} · ${round}. Duración estimada: 2 horas. Horario sujeto a cambios; esta descarga no se sincroniza automáticamente.`)}`,
    );
    if (match.estadio?.trim())
      lines.push(`LOCATION:${calendarText(match.estadio)}`);
    lines.push(`URL:https://${CALENDAR_HOST}/`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const slug =
    team
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'equipo';
  return {
    filename: `${slug}-${EDITORIAL_TOURNAMENT.id}.ics`,
    content: `${lines.map(foldLine).join('\r\n')}\r\n`,
    count: entries.length,
  };
}
