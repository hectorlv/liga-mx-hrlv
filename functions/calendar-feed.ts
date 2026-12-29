import type { Match } from '../src/types/index.js';
import { normalizeMatches } from '../src/utils/matchData.js';
import {
  buildTeamCalendar,
  teamCalendarSlug,
} from '../src/utils/teamCalendar.js';
import { PublicDataError } from './public-data-common.js';

export function parseCalendarSlug(path: string): string | null {
  const match = /^\/api\/calendario\/([a-z0-9]+(?:-[a-z0-9]+)*)\.ics$/.exec(
    path,
  );
  return match && match[1].length <= 80 ? match[1] : null;
}

export function createCalendarFeed(
  slug: string,
  rawMatches: Record<string, Match> | Match[] | null,
  rawTeams: Record<string, string> | string[] | null,
  now: Date,
): string {
  const teams = Object.values(rawTeams || {}).filter(team => team != null);
  if (
    !rawTeams ||
    typeof rawTeams !== 'object' ||
    !teams.length ||
    teams.some(team => typeof team !== 'string' || !team.trim()) ||
    !rawMatches ||
    typeof rawMatches !== 'object' ||
    !Object.values(rawMatches).some(match => match != null)
  ) {
    throw new PublicDataError(
      503,
      'data_unavailable',
      'El calendario no está disponible.',
    );
  }
  const candidates = [
    ...new Set(teams.filter(team => teamCalendarSlug(team) === slug)),
  ];
  if (candidates.length !== 1) {
    throw new PublicDataError(
      candidates.length ? 400 : 404,
      'invalid_team',
      'Equipo no disponible.',
    );
  }
  const calendar = buildTeamCalendar(
    normalizeMatches(rawMatches),
    candidates[0],
    now,
    'subscription',
  );
  if (!calendar)
    throw new PublicDataError(
      503,
      'data_unavailable',
      'El calendario no está disponible.',
    );
  return calendar.content;
}
