/**
 * Reglamento editorial congelado para la temporada activa.
 * No certifica ni sustituye un reglamento oficial externo.
 */
export const EDITORIAL_TOURNAMENT = {
  id: 'liga-mx-hrlv-clausura-2027',
  label: 'Clausura 2027',
  regularSeason: { jornadas: 17 },
  postseason: {
    directQualificationSpots: 8,
    playInSpots: 0,
    jornadas: [
      { id: 20, descripcion: 'Cuartos de final' },
      { id: 21, descripcion: 'Semifinal' },
      { id: 22, descripcion: 'Final' },
    ],
  },
  youth: { minimumBirthYear: 2004 },
  tableTiebreakers: ['Puntos', 'Diferencia de goles', 'Goles a favor'],
} as const;

export const POSTSEASON_FORMAT = EDITORIAL_TOURNAMENT.postseason;
export const REGULAR_SEASON_LAST_JORNADA =
  EDITORIAL_TOURNAMENT.regularSeason.jornadas;
export const U23_MIN_BIRTH_YEAR = EDITORIAL_TOURNAMENT.youth.minimumBirthYear;
export const JORNADA_LIGUILLA = EDITORIAL_TOURNAMENT.postseason.jornadas;

/** Context shared by public view events; internal fixture IDs are reused per tournament. */
export function getPublicViewAnalyticsParams(match?: {
  idMatch: number;
  jornada: number;
  ligaMxMatchId?: number;
}): Record<string, string> {
  const params: Record<string, string> = {
    tournament_id: EDITORIAL_TOURNAMENT.id,
  };
  if (match) {
    params.match_id = String(match.idMatch);
    params.jornada = String(match.jornada);
    if (
      typeof match.ligaMxMatchId === 'number' &&
      Number.isSafeInteger(match.ligaMxMatchId) &&
      match.ligaMxMatchId > 0
    ) {
      params.liga_mx_match_id = String(match.ligaMxMatchId);
    }
  }
  return params;
}
