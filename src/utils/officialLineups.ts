import type { Match, Player, PlayerGame, TeamSide } from '../types/index.js';

export const lineupSides = ['local', 'visitor'] as const;

export interface OfficialLineupPlayer {
  number: number;
  name: string;
  titular: boolean;
}

export type OfficialLineups = Record<TeamSide, OfficialLineupPlayer[]>;

export function isLigaMxMatchId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// IDs de los enlaces /cancha/club/ del sitio oficial. Las llaves son nombres de HRLV.
const officialClubIds = new Map([
  ['america', '1'],
  ['atlante', '14257'],
  ['atlas', '10445'],
  ['club atletico de san luis', '11220'],
  ['cruz azul', '12566'],
  ['fc juarez', '11790'],
  ['gallos blancos de queretaro', '13668'],
  ['guadalajara', '7'],
  ['leon', '9'],
  ['monterrey', '14'],
  ['necaxa', '29'],
  ['pachuca', '11'],
  ['puebla f c', '11550'],
  ['santos laguna', '14102'],
  ['tijuana', '5'],
  ['toluca', '17'],
  ['tigres de la u a n l', '16'],
  ['universidad nacional', '18'],
]);

type OfficialMatch = Pick<Match, 'ligaMxMatchId' | 'local' | 'visitante'>;

export function officialReportUrl(match: OfficialMatch) {
  if (!isLigaMxMatchId(match.ligaMxMatchId)) return null;
  const idClublocal = officialClubIds.get(normalizeName(match.local));
  const idClubvisita = officialClubIds.get(normalizeName(match.visitante));
  if (!idClublocal || !idClubvisita || idClublocal === idClubvisita)
    return null;
  const clubs = btoa(JSON.stringify({ idClublocal, idClubvisita }));
  return `https://ligamx.net/cancha/informeArbitral/${match.ligaMxMatchId}/${clubs}`;
}

function normalizeName(value?: string | null) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function cleanText(value: string | null) {
  return (value || '').replace(/\s+/g, ' ').trim();
}

/** The saved report stays in an inert template. Only player numbers and text leave it. */
export function parseOfficialLineups(
  source: string,
  match: OfficialMatch,
): OfficialLineups {
  const template = document.createElement('template');
  template.innerHTML = source;
  const documentContent = template.content;
  const ids = new Set(
    Array.from(documentContent.querySelectorAll('script')).flatMap(script =>
      Array.from(
        script.textContent?.matchAll(/\bvar\s+idPtdo\s*=\s*['"](\d+)['"]/g) ||
          [],
        found => Number(found[1]),
      ),
    ),
  );
  if (ids.size !== 1 || !ids.has(match.ligaMxMatchId ?? 0)) {
    throw new Error('El archivo no corresponde al ID oficial de este partido.');
  }

  const lineups: OfficialLineups = { local: [], visitor: [] };
  for (const [sectionId, titular] of [
    ['titulares_infa', true],
    ['suplentes_infa', false],
  ] as const) {
    const section =
      documentContent.getElementById(sectionId)?.nextElementSibling;
    const columns = section?.querySelectorAll(':scope > .alineacionMin');
    if (
      !section?.classList.contains('alineacionesS') ||
      columns?.length !== 2
    ) {
      throw new Error(
        'El informe no contiene las cuatro listas de alineaciones.',
      );
    }

    for (const [index, side] of lineupSides.entries()) {
      const column = columns[index];
      const team = side === 'local' ? match.local : match.visitante;
      const clubHref = column.querySelector('.header a')?.getAttribute('href');
      const officialClub = clubHref?.match(
        /^(?:https:\/\/ligamx\.net)?\/cancha\/club\/(\d+)(?:\/|$)/,
      )?.[1];
      const heading = normalizeName(
        column.querySelector('.header h4')?.textContent ?? '',
      );
      if (
        !officialClub ||
        heading !== (side === 'local' ? 'local' : 'visitante') ||
        officialClub !== officialClubIds.get(normalizeName(team))
      ) {
        throw new Error('Los equipos del archivo no coinciden con el partido.');
      }

      const list = column.querySelector('ul.lista-posiciones');
      const rows = list?.querySelectorAll(':scope > li');
      if (!rows?.length || (titular && rows.length !== 11)) {
        throw new Error(
          'Informe incompleto. Se necesitan 11 titulares y la lista de suplentes de cada equipo.',
        );
      }
      for (const row of rows) {
        const name = cleanText(
          row.querySelector('.detalle h3.nombre')?.textContent ?? null,
        );
        const dorsal = cleanText(
          row.querySelector('.detalle strong.numero')?.textContent ?? null,
        );
        const number = Number(dorsal.match(/^#\s*(\d+)$/)?.[1]);
        if (!name || !Number.isSafeInteger(number) || number < 1) {
          throw new Error(
            `No se pudo leer un dorsal y nombre en la lista de ${team}.`,
          );
        }
        lineups[side].push({ number, name, titular });
      }
    }
  }
  return lineups;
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
