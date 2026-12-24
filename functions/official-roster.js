import { loadBuffer } from 'cheerio';
import { HttpsError } from 'firebase-functions/v2/https';
import { fetchLeagueResource, officialClubId } from './official-lineups.js';

// Slugs de teamsURL.json. Las rutas siempre se construyen en el servidor.
const slugs = new Map([
  ['1', 'america'],
  ['14257', 'atlante'],
  ['10445', 'atlas'],
  ['11220', 'atletico-de-san-luis'],
  ['12566', 'cruz-azul'],
  ['11790', 'fc-juarez'],
  ['13668', 'gallos-blancos-de-queretaro'],
  ['7', 'guadalajara'],
  ['9', 'leon'],
  ['14', 'monterrey'],
  ['29', 'necaxa'],
  ['11', 'pachuca'],
  ['11550', 'puebla'],
  ['18', 'pumas'],
  ['14102', 'santos-laguna'],
  ['16', 'tigres'],
  ['5', 'tijuana'],
  ['17', 'toluca'],
]);

export async function readOfficialRoster(request, fetchImpl = fetch) {
  if (request.auth?.token.admin !== true)
    throw new HttpsError(
      'permission-denied',
      'Se requiere permiso administrativo.',
    );
  const id = officialClubId(request.data?.team);
  const slug = slugs.get(id);
  if (!slug) throw new HttpsError('invalid-argument', 'Equipo desconocido.');

  const { body } = await fetchLeagueResource(
    `https://ligamx.net/cancha/club/${id}/${slug}`,
    fetchImpl,
  );
  const $ = loadBuffer(body, {
    encoding: { transportLayerEncodingLabel: 'utf-8' },
  });
  if (!$('#tituloMail').length)
    throw new HttpsError(
      'failed-precondition',
      'Página de club no reconocida.',
    );

  const players = [];
  for (const node of $('.card-block')) {
    const card = $(node);
    const number = card.find('.detalle p .numero').text().trim();
    if (!number.startsWith('#')) continue;
    const href = card.find('.jugador a').attr('href') || '';
    const playerId = Number(
      href.match(
        /^(?:https:\/\/(?:www\.)?ligamx\.net)?\/cancha\/jugador\/(\d+)(?:\/|$)/,
      )?.[1],
    );
    if (
      !Number.isSafeInteger(playerId) ||
      playerId < 1 ||
      !/^#\s*\d+$/.test(number)
    )
      throw new HttpsError(
        'failed-precondition',
        'Ficha de jugador no reconocida.',
      );
    players.push({
      playerId,
      number: Number(number.slice(1)),
      name: card.find('.detalle h3').text().trim().replace(/\s+/g, ' '),
      position: card.find('.detalle p .posicion').text().trim(),
    });
  }
  return players;
}
