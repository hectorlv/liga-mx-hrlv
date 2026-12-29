import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareLeague,
  planRoster,
  readScriptRows,
} from '../src/utils/rosterImport.ts';

const row = {
  number: 12,
  playerId: 42,
  name: 'Juan',
  position: 'Medio',
  birthDate: '09/02/2001',
};
test('lee el formato de los scripts y asocia imágenes por ID sin parámetros', () => {
  const photo = new File(['photo'], '42.jpg');
  const data = {
    'Puebla FC': [
      {
        ...row,
        profileUrl: 'https://ligamx.net/cancha/jugador/42/perfil',
        imgSrc: 'https://cldrsrcs.apilmx.com/42.jpg?rnd=1',
      },
    ],
  };
  const [candidate] = readScriptRows(
    data,
    'Puebla F.C.',
    new Map([[photo.name, photo]]),
  );
  assert.equal(candidate.photo, photo);
  assert.equal(candidate.playerId, 42);
  assert.deepEqual(readScriptRows(data, 'Atlas', new Map()), []);
});
test('no fusiona dorsales ocupados ni elimina jugadores ausentes', () => {
  const current = [{ id: 'other', number: 12, name: 'Pedro' }];
  const review = planRoster(current, [row]);
  assert.equal(review.additions[0].confirmed, false);
  assert.equal(review.additions[0].action, 'Vincular');
  assert.equal(planRoster(current, []).missing.length, 0);
  assert.equal(current[0].name, 'Pedro');
});
test('permite completar fotos sin duplicar o reemplazar datos previos', () => {
  const [{ player }] = planRoster([], [row]).additions;
  assert.equal(planRoster([player], [row]).additions.length, 0);
  const next = planRoster(
    [player],
    [{ ...row, birthDate: '', photo: new Blob() }],
  );
  assert.equal(next.additions[0].player.birthDate, row.birthDate);
  assert.equal(
    planRoster([{ ...player, historical: true }], [row]).additions.length,
    0,
  );
});
test('bloquea dorsales e identificadores repetidos y posiciones inválidas', () => {
  for (const change of [
    { playerId: 43 },
    { number: 13 },
    { position: 'DT', playerId: 43, number: 13 },
  ])
    assert.throws(() => planRoster([], [row, { ...row, ...change }]));
});

test('omite jugadores sin perfil oficial y conserva las fichas válidas', () => {
  const invalid = { ...row, playerId: NaN, number: 21 };
  const plan = planRoster([], [invalid, row]);
  assert.deepEqual(plan.skipped, [invalid]);
  assert.equal(plan.additions.length, 1);
});

test('vinculación explícita mantiene identidad, dorsal y campos locales al repetir', () => {
  const local = {
    id: 'uuid',
    name: 'Juan',
    number: 12,
    nationality: 'Mexicano',
    imgSrc: 'foto',
    position: 'Medio',
    birthDate: '',
    fullName: '',
  };
  const [link] = planRoster(
    [local],
    [{ ...row, nationality: 'Otro' }],
  ).additions;
  assert.equal(link.confirmed, false);
  assert.equal(link.player.id, 'uuid');
  assert.equal(link.player.ligaMxPlayerId, 42);
  assert.equal(link.player.number, 12);
  assert.equal(link.player.imgSrc, 'foto');
  assert.equal(link.player.nationality, 'Mexicano');
  assert.equal(link.player.birthDate, row.birthDate);
  assert.equal(planRoster([link.player], [row]).additions.length, 0);
  assert.equal(local.birthDate, '');
});
test('avisa de ausencias únicamente con plantillas no vacías y evita reutilizar dorsal', () => {
  const player = planRoster([], [row]).additions[0].player;
  assert.deepEqual(planRoster([player], []).missing, []);
  const diff = planRoster([player], [{ ...row, playerId: 77, name: 'Pedro' }]);
  assert.deepEqual(diff.missing, [player]);
  assert.equal(diff.additions.length, 0);
  assert.equal(diff.skipped.length, 1);
});
test('detecta duplicados entre clubes y registros activos de otro equipo', () => {
  const player = planRoster([], [row]).additions[0].player;
  const teams = new Map([
    ['Atlas', [row]],
    ['Toluca', [row]],
  ]);
  for (const plan of compareLeague(new Map(), teams).values())
    assert.equal(plan.additions.length, 0);
  teams.delete('Atlas');
  assert.equal(
    compareLeague(new Map([['Atlas', [player]]]), teams).get('Toluca').skipped
      .length,
    1,
  );
});
