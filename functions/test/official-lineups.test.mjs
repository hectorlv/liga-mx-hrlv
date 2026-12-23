import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOfficialLineups } from '../official-lineups.js';

const match = {
  ligaMxMatchId: 159740,
  local: 'Monterrey',
  visitante: 'Guadalajara',
};
const url =
  'https://ligamx.net/cancha/informeArbitral/159740/eyJpZENsdWJsb2NhbCI6IjE0IiwiaWRDbHVidmlzaXRhIjoiNyJ9';

function report({ incomplete = false, id = '159740', wrongClub = false } = {}) {
  return `
    <script>var idPtdo="${id}";</script>
    ${['titulares', 'suplentes']
      .map(
        (section, index) => `
      <div id="${section}_infa"></div>
      <div class="alineacionesS">
        ${[0, 1]
          .map(
            side => `
          <div class="alineacionMin">
            <div class="header">
              <h4>${side ? 'Visitante' : 'Local'}</h4>
              <a href="/cancha/club/${side ? 7 : wrongClub ? 4 : 14}/club"></a>
            </div>
            <ul class="lista-posiciones">
              ${
                incomplete && index && side
                  ? 'Sin información'
                  : Array.from(
                      { length: index ? 2 : 11 },
                      (_, player) => `
                  <li><div class="detalle">
                    <h3 class="nombre">Jugadór de prueba</h3>
                    <strong class="numero"><span></span> #${index * 11 + player + 1}</strong>
                  </div></li>`,
                    ).join('')
              }
            </ul>
          </div>`,
          )
          .join('')}
      </div>`,
      )
      .join('')}`;
}

function htmlResponse(body) {
  return new Response(body, {
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
}

test('lee por GET el informe del dominio fijo y devuelve solo roles, nombres y dorsales', async () => {
  let requests = 0;
  const result = await readOfficialLineups(match, async (source, options) => {
    requests += 1;
    assert.equal(source, url);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.accept, 'text/html');
    assert.equal(options.method ?? 'GET', 'GET');
    return htmlResponse(report());
  });

  assert.equal(requests, 1);
  assert.deepEqual(result.match, match);
  for (const side of Object.values(result.lineups)) {
    assert.deepEqual(side[0], {
      number: 1,
      name: 'Jugadór de prueba',
      titular: true,
    });
    assert.deepEqual(side.at(-1), {
      number: 13,
      name: 'Jugadór de prueba',
      titular: false,
    });
    assert.equal(side.filter(player => player.titular).length, 11);
    assert.equal(side.filter(player => !player.titular).length, 2);
  }
});

test('rechaza ID oficial o equipos inválidos antes del GET', async () => {
  const unexpectedFetch = () => assert.fail('No debe consultar Liga MX');
  await assert.rejects(
    readOfficialLineups({ ...match, ligaMxMatchId: '159740' }, unexpectedFetch),
    /Agrega el ID/,
  );
  await assert.rejects(
    readOfficialLineups(
      { ...match, visitante: 'Desconocido' },
      unexpectedFetch,
    ),
    /Falta un ID oficial/,
  );
});

test('rechaza informes incompletos, de otro partido o con clubes que no coinciden', async () => {
  for (const [scenario, message] of [
    [{ incomplete: true }, /Informe incompleto/],
    [{ id: '159741' }, /no corresponde al ID oficial/],
    [{ wrongClub: true }, /equipos del informe no coinciden/],
  ]) {
    await assert.rejects(
      readOfficialLineups(match, () => htmlResponse(report(scenario))),
      message,
    );
  }
});

test('rechaza respuestas inaccesibles, inesperadas o mayores al límite', async () => {
  await assert.rejects(
    readOfficialLineups(match, () => new Response('', { status: 403 })),
    /Liga MX no entregó/,
  );
  await assert.rejects(
    readOfficialLineups(match, () => Response.json({})),
    /Liga MX no entregó/,
  );
  await assert.rejects(
    readOfficialLineups(match, () =>
      htmlResponse(' '.repeat(2 * 1024 * 1024 + 1)),
    ),
    /supera el tamaño/,
  );
});

test('recupera posición y referencia de titulares y suplentes sin consultar fichas', async () => {
  const html = report().replaceAll(
    'Jugadór de prueba</h3>',
    '<a href="/cancha/jugador/71611/nombre">Jugador</a></h3><span class="posicion">Medio Ofensivo</span><span class="posicion">FM</span>',
  );
  let requests = 0;
  const { lineups } = await readOfficialLineups(match, () => {
    requests++;
    return htmlResponse(html);
  });
  assert.equal(requests, 1);
  for (const player of [...lineups.local, ...lineups.visitor]) {
    assert.equal(player.position, 'Medio');
    assert.equal(player.playerId, 71611);
  }
});
