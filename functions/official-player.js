import { loadBuffer } from 'cheerio';
import { HttpsError } from 'firebase-functions/v2/https';
import { fetchLeagueResource } from './official-lineups.js';

function birthDate(value) {
  const months = [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ];
  value = value
    .toLowerCase()
    .replace(
      /^(\d{1,2}) de ([a-z]+) de (\d{4})\b/,
      (_, day, month, year) => `${day}/${months.indexOf(month) + 1}/${year}`,
    );
  const match = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  const iso = match
    ? [match[3], match[2].padStart(2, '0'), match[1].padStart(2, '0')].join('-')
    : value.match(/^\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (!iso || !Number.isFinite(Date.parse(iso))) return '';
  return new Date(iso).toISOString().startsWith(iso) ? iso : '';
}

async function readDetails(id, fetchImpl) {
  const { body } = await fetchLeagueResource(
    `https://ligamx.net/cancha/jugador/${id}`,
    fetchImpl,
  );
  const $ = loadBuffer(body, {
    encoding: { transportLayerEncodingLabel: 'utf-8' },
  });
  $('script, style, noscript').remove();
  const root = $('#infoJugador').length ? $('#infoJugador') : $('body');
  // Keep values local to their label. Empty profiles still include navigation.
  function field(label) {
    const node = root
      .find('dt, th, td, strong, b, span, label, p, li, div')
      .filter((_, el) => label.test($(el).text().trim()))
      .last();
    if (!node.length) return '';
    const text =
      node.text().trim().replace(label, '').trim() ||
      node[0].nextSibling?.data?.trim() ||
      node.next('dd, td, span, strong, b').text().trim();
    return text.replace(/\s+/g, ' ').slice(0, 150);
  }
  const details = $(
    '#infoJugador > div > div.detalle.col-xs-9 > dl:nth-child(3)',
  );
  return {
    fullName:
      field(/^Nombre(?: completo)?\s*(?::|$)/i) ||
      $('#infoJugador h1, #infoJugador h2, #infoJugador .nombre')
        .first()
        .text()
        .trim(),
    nationality:
      field(/^Nacionalidad\s*(?::|$)/i) ||
      details.find('dd:nth-child(6)').text().trim(),
    birthDate: birthDate(
      field(/^(?:Fecha de )?Nacimiento\s*(?::|$)/i) ||
        details.find('dd:nth-child(2)').text().trim(),
    ),
  };
}

async function readPhoto(id, fetchImpl) {
  // Both per-player URLs come from the report. Never use its generic Nophoto.jpg.
  for (const base of [
    'https://dksx1d.ligamx.net/sttcdcs/arcdgt/AfldDrvd/photos',
    'https://cldrsrcs.apilmx.com/v1/media/wpagephotos/77/1',
  ]) {
    try {
      const { body, mime } = await fetchLeagueResource(
        `${base}/${id}/${id}.jpg`,
        fetchImpl,
        true,
      );
      if (body.length) return { mime, base64: body.toString('base64') };
    } catch {
      // The text and manual registration remain available if both hosts fail.
    }
  }
  return null;
}

export async function readOfficialPlayerProfile(request, fetchImpl = fetch) {
  if (request.auth?.token.admin !== true) {
    throw new HttpsError(
      'permission-denied',
      'Se requiere permiso administrativo.',
    );
  }
  const id = request.data?.playerId;
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpsError('invalid-argument', 'Jugador de Liga MX no válido.');
  }
  const [details, photo] = await Promise.all([
    readDetails(id, fetchImpl).catch(() => ({})),
    readPhoto(id, fetchImpl),
  ]);
  return { ...details, photo };
}
