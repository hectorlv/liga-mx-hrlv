import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOfficialPlayerProfile } from '../official-player.js';

const request = { auth: { token: { admin: true } }, data: { playerId: 42 } };
const html = body =>
  new Response(body, { headers: { 'content-type': 'text/html' } });
const image = () =>
  new Response(new Uint8Array([255, 216, 255, 217]), {
    headers: { 'content-type': 'image/jpeg' },
  });
const profile = `<section id="infoJugador"><h2>Juan Pérez López</h2>
<p><strong>Nacionalidad:</strong> Mexicana</p>
<dl><dt>Fecha de nacimiento</dt><dd>9/2/2001</dd></dl></section>`;

test('exige administrador e identificador numérico antes de consultar', async () => {
  await assert.rejects(readOfficialPlayerProfile({}, assert.fail), {
    code: 'permission-denied',
  });
  for (const playerId of [0, -1, '42', 1.5, null]) {
    await assert.rejects(
      readOfficialPlayerProfile(
        { ...request, data: { playerId } },
        assert.fail,
      ),
      { code: 'invalid-argument' },
    );
  }
});

test('extrae datos, normaliza la fecha y usa la foto alternativa', async () => {
  const result = await readOfficialPlayerProfile(request, (url, options) => {
    assert.equal(options.redirect, 'error');
    if (url === 'https://ligamx.net/cancha/jugador/42') return html(profile);
    if (url.startsWith('https://dksx1d.')) return html('Error');
    return image();
  });
  assert.deepEqual(result, {
    fullName: 'Juan Pérez López',
    nationality: 'Mexicana',
    birthDate: '2001-02-09',
    photo: { mime: 'image/jpeg', base64: '/9j/2Q==' },
  });
});

test('una ficha vacía o lenta no impide obtener la foto', async () => {
  for (const body of ['', null]) {
    const result = await readOfficialPlayerProfile(request, url => {
      if (url.endsWith('.jpg')) return image();
      if (body === null)
        throw new DOMException('Tiempo agotado', 'TimeoutError');
      return html('<h2>Ficha Jugador</h2>');
    });
    assert.ok(result.photo);
    assert.ok(!result.fullName);
  }
});

test('omite fechas imposibles e imágenes inválidas sin perder el nombre', async () => {
  const result = await readOfficialPlayerProfile(request, url =>
    url.endsWith('.jpg')
      ? html('sin imagen')
      : html(profile.replace('9/2', '31/2')),
  );
  assert.equal(result.photo, null);
  assert.equal(result.birthDate, '');
  assert.equal(result.fullName, 'Juan Pérez López');
});

test('acepta etiquetas en línea y fecha en español sin una imagen válida', async () => {
  const result = await readOfficialPlayerProfile(request, () =>
    html(
      '<p>Nombre completo: Ana Pérez</p><p>Nacionalidad: Mexicana</p><p>Fecha de nacimiento: 21 de febrero de 2000</p>',
    ),
  );
  assert.deepEqual(result, {
    fullName: 'Ana Pérez',
    nationality: 'Mexicana',
    birthDate: '2000-02-21',
    photo: null,
  });
});

test('lee el bloque de detalle del scraper cuando faltan etiquetas', async () => {
  const result = await readOfficialPlayerProfile(request, () =>
    html(`<section id="infoJugador"><div><div class="detalle col-xs-9">
      <h1>Ana Pérez</h1><hr><dl><dt></dt><dd>09/02/2001</dd>
      <dt></dt><dd></dd><dt></dt><dd>Mexicana</dd></dl>
    </div></div></section>`),
  );
  assert.equal(result.birthDate, '2001-02-09');
  assert.equal(result.nationality, 'Mexicana');
});
