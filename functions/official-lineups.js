import { loadBuffer } from 'cheerio';
import { HttpsError } from 'firebase-functions/v2/https';

// IDs de los enlaces /cancha/club/ de Liga MX. Llaves: nombres de HRLV.
const clubIds = new Map([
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

const leagueOrigin = 'https://ligamx.net';
const maxReportSize = 2 * 1024 * 1024;

export function isLigaMxMatchId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function clubKey(name) {
  return (typeof name === 'string' ? name : '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function officialClubId(name) {
  return clubIds.get(clubKey(name));
}

function cleanText(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function parseOfficialLineups(body, match, teams) {
  const $ = loadBuffer(body, {
    encoding: { transportLayerEncodingLabel: 'utf-8' },
  });
  const ids = new Set(
    $('script')
      .toArray()
      .flatMap(script =>
        Array.from(
          $(script)
            .text()
            .matchAll(/\bvar\s+idPtdo\s*=\s*['"](\d+)['"]/g),
          match => Number(match[1]),
        ),
      ),
  );
  if (ids.size !== 1 || !ids.has(match.ligaMxMatchId)) {
    throw new HttpsError(
      'failed-precondition',
      'El informe no corresponde al ID oficial de este partido.',
    );
  }

  const lineups = { local: [], visitor: [] };
  for (const [sectionId, titular] of [
    ['titulares_infa', true],
    ['suplentes_infa', false],
  ]) {
    const columns = $(`#${sectionId}`)
      .next('.alineacionesS')
      .children('.alineacionMin');
    if (columns.length !== 2) {
      throw new HttpsError(
        'failed-precondition',
        'El informe no contiene las cuatro listas de alineaciones.',
      );
    }

    for (const [index, team] of teams.entries()) {
      const column = columns.eq(index);
      const clubHref = column.find('.header a').attr('href');
      const clubId = clubHref?.match(
        /^(?:https:\/\/ligamx\.net)?\/cancha\/club\/(\d+)(?:\/|$)/,
      )?.[1];
      const heading = cleanText(column.find('.header h4').text()).toLowerCase();
      if (clubId !== team.id || heading !== team.heading) {
        throw new HttpsError(
          'failed-precondition',
          'Los equipos del informe no coinciden con el partido.',
        );
      }

      const rows = column.find('ul.lista-posiciones').children('li').toArray();
      if (!rows.length || (titular && rows.length !== 11)) {
        throw new HttpsError(
          'failed-precondition',
          'Informe incompleto. Se necesitan 11 titulares y la lista de suplentes de cada equipo.',
        );
      }
      for (const row of rows) {
        const name = cleanText($(row).find('.detalle h3.nombre').text());
        const dorsal = cleanText($(row).find('.detalle strong.numero').text());
        const number = Number(dorsal.match(/^#\s*(\d+)$/)?.[1]);
        if (!name || !Number.isSafeInteger(number) || number < 1) {
          throw new HttpsError(
            'failed-precondition',
            `No se pudo leer un dorsal y nombre en la lista de ${team.name}.`,
          );
        }
        const detail = $(row).find('.detalle');
        const position = cleanText(
          detail.find('.posicion').first().text(),
        ).match(/^(Portero|Defensa|Medio|Delantero)\b/i)?.[1];
        const href = detail.find('h3.nombre a').attr('href') ?? '';
        const playerId = Number(
          href.match(
            /^(?:https:\/\/ligamx\.net)?\/cancha\/jugador\/(\d+)(?:\/|$)/,
          )?.[1],
        );
        lineups[team.side].push({
          number,
          name,
          titular,
          ...(position && {
            position:
              position[0].toUpperCase() + position.slice(1).toLowerCase(),
          }),
          ...(Number.isSafeInteger(playerId) && playerId > 0 && { playerId }),
        });
      }
    }
  }
  return lineups;
}

export async function fetchLeagueResource(url, fetchImpl, image = false) {
  try {
    const response = await fetchImpl(url, {
      redirect: 'error',
      headers: {
        referer: 'https://www.ligamx.net/',
        accept: image ? 'image/jpeg, image/png, image/webp' : 'text/html',
      },
      signal: AbortSignal.timeout(image ? 4500 : 8000),
    });
    const mime = response.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase();
    if (
      !response.ok ||
      !response.body ||
      (image
        ? !['image/jpeg', 'image/png', 'image/webp'].includes(mime)
        : mime !== 'text/html')
    ) {
      await response.body?.cancel();
      throw new HttpsError(
        'unavailable',
        'Liga MX no entregó el informe. Inténtalo más tarde.',
      );
    }

    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.byteLength;
      if (length > (image ? 5 * 1024 * 1024 : maxReportSize)) {
        throw new HttpsError(
          'failed-precondition',
          'El informe supera el tamaño que admite la importación.',
        );
      }
      chunks.push(chunk);
    }
    return { body: Buffer.concat(chunks, length), mime };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError(
      'unavailable',
      'No se pudo consultar el informe de Liga MX. Inténtalo más tarde.',
    );
  }
}

export async function readOfficialLineups(match, fetchImpl = fetch) {
  const { ligaMxMatchId, local, visitante } = match;
  if (!isLigaMxMatchId(ligaMxMatchId)) {
    throw new HttpsError(
      'failed-precondition',
      'Agrega el ID oficial de Liga MX al editar el partido.',
    );
  }

  const idClublocal = officialClubId(local);
  const idClubvisita = officialClubId(visitante);
  if (!idClublocal || !idClubvisita || idClublocal === idClubvisita) {
    throw new HttpsError(
      'failed-precondition',
      'Falta un ID oficial válido para los equipos de este partido.',
    );
  }

  const clubs = Buffer.from(
    JSON.stringify({ idClublocal, idClubvisita }),
  ).toString('base64');
  const reportUrl = `${leagueOrigin}/cancha/informeArbitral/${ligaMxMatchId}/${encodeURIComponent(clubs)}`;
  const { body } = await fetchLeagueResource(reportUrl, fetchImpl);
  const teams = [
    { id: idClublocal, name: local, side: 'local', heading: 'local' },
    {
      id: idClubvisita,
      name: visitante,
      side: 'visitor',
      heading: 'visitante',
    },
  ];
  return {
    match: { ligaMxMatchId, local, visitante },
    lineups: parseOfficialLineups(body, match, teams),
  };
}
