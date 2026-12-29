import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOfficialRoster } from '../official-roster.js';

const request = {
  auth: { token: { admin: true } },
  data: { team: 'Puebla F.C.' },
};
const html = body =>
  new Response(body, { headers: { 'content-type': 'text/html' } });
const header = '<h1 id="tituloMail">Puebla</h1>';
const card = `<div class="card-block">
  <div class="jugador"><a href="/cancha/jugador/42/perfil"><img></a></div>
  <div class="detalle"><h3>Juan Pérez</h3>
  <p><span class="numero">#12</span><span class="posicion">Medio</span></p></div>
</div>`;

test('limita las solicitudes a administradores y equipos conocidos', async () => {
  await assert.rejects(readOfficialRoster({}, assert.fail), {
    code: 'permission-denied',
  });
  await assert.rejects(
    readOfficialRoster(
      { ...request, data: { team: 'https://example.com' } },
      assert.fail,
    ),
    { code: 'invalid-argument' },
  );
});

test('usa la ruta oficial y extrae fichas sin confundir al cuerpo técnico', async () => {
  const rows = await readOfficialRoster(request, (url, options) => {
    assert.equal(url, 'https://ligamx.net/cancha/club/11550/puebla');
    assert.equal(options.redirect, 'error');
    return html(header + card + card.replace('#12', 'DT'));
  });
  assert.deepEqual(rows, [
    { playerId: 42, name: 'Juan Pérez', number: 12, position: 'Medio' },
  ]);
});

test('distingue una plantilla vacía de páginas y perfiles inválidos', async () => {
  assert.deepEqual(await readOfficialRoster(request, () => html(header)), []);
  for (const page of [
    card,
    header + card.replace('/cancha', 'https://example.com/cancha'),
  ]) {
    await assert.rejects(
      readOfficialRoster(request, () => html(page)),
      { code: 'failed-precondition' },
    );
  }
});
