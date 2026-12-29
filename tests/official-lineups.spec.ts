import { expect, test, type Page } from 'playwright/test';
import type { AdminWriteRequest, Match, Player } from '../src/types';
import type { OfficialLineupsResult } from '../src/utils/officialLineups';

test.use({ serviceWorkers: 'block' });

const id = 615;
const officialId = 159740;
const matchPath = `/matches/${id}`;
const teams = ['Monterrey', 'Guadalajara'] as const;
const numbers = Array.from({ length: 13 }, (_, index) => index + 1);
const original = numbers
  .slice(1, 12)
  .map(number => ({ number, titular: true }));
const fixtureName = (number: number, side: number) =>
  `Jugador de prueba ${side ? 'Visitante' : 'Local'} ${number}`;
const fixturePlayer = (number: number, side: number): Player => ({
  id: `${side}-${number}`,
  name: fixtureName(number, side),
  fullName: fixtureName(number, side),
  number,
  position: 'Defensa',
  nationality: 'Mexicana',
  birthDate: '01/01/2000',
  imgSrc: '',
});

function reportFixture(conflict: boolean): OfficialLineupsResult {
  const rows = (side: number) =>
    numbers.map(number => ({
      name:
        conflict && !side && number === 1
          ? 'Nombre discrepante'
          : fixtureName(number, side).toUpperCase(),
      number,
      titular: number <= 11,
      playerId: 100 * side + number,
      position: 'Defensa',
    }));
  return {
    match: { ligaMxMatchId: officialId, local: teams[0], visitante: teams[1] },
    lineups: { local: rows(0), visitor: rows(1) },
  };
}

function testToken(admin: boolean): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return [
    encode({ alg: 'RS256', typ: 'JWT' }),
    encode({
      sub: 'test-user',
      iat: now,
      auth_time: now,
      exp: now + 3600,
      admin,
    }),
    'fixture',
  ].join('.');
}

async function openMatch(
  page: Page,
  {
    admin,
    withId = true,
    missing = false,
    ambiguous = false,
    conflict = false,
    importFailure = false,
    lineupLocal = original,
  }: {
    admin: boolean;
    withId?: boolean;
    missing?: boolean;
    ambiguous?: boolean;
    conflict?: boolean;
    importFailure?: boolean;
    lineupLocal?: Match['lineupLocal'];
  },
) {
  const writes: AdminWriteRequest[] = [];
  const imports: unknown[] = [];
  const token = testToken(admin);
  const email = 'lineups-fixture@example.test';
  const reply = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
  };
  await page.routeWebSocket('**/*', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue();
    if (url.hostname === 'identitytoolkit.googleapis.com') {
      return route.fulfill({
        headers: reply,
        json: url.pathname.endsWith('accounts:lookup')
          ? { users: [{ localId: 'test-user', email, providerUserInfo: [] }] }
          : {
              idToken: token,
              refreshToken: 'test-refresh',
              expiresIn: '3600',
              localId: 'test-user',
              email,
            },
      });
    }
    if (url.hostname === 'securetoken.googleapis.com') {
      return route.fulfill({
        headers: reply,
        json: {
          access_token: token,
          refresh_token: 'test-refresh',
          expires_in: '3600',
          user_id: 'test-user',
        },
      });
    }
    if (url.pathname.endsWith('/importLigaMxLineups')) {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ headers: reply });
      expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
      imports.push(route.request().postDataJSON());
      return route.fulfill(
        importFailure
          ? {
              headers: reply,
              status: 400,
              json: {
                error: {
                  status: 'FAILED_PRECONDITION',
                  message: 'Informe incompleto.',
                },
              },
            }
          : {
              headers: reply,
              json: { result: reportFixture(conflict) },
            },
      );
    }
    if (url.pathname.endsWith('/importLigaMxPlayerProfile')) {
      return route.fulfill({
        headers: reply,
        json: { result: { photo: null } },
      });
    }
    if (url.pathname.endsWith('/applyAdminUpdates')) {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ headers: reply });
      expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
      const { data } = route.request().postDataJSON() as {
        data: AdminWriteRequest;
      };
      writes.push(data);
      return route.fulfill({ headers: reply, json: { result: { ok: true } } });
    }
    return route.abort();
  });

  await page.goto(`/?tab=Calendario&match=${id}`);
  const app = page.locator('liga-mx-hrlv');
  const players = teams.map(
    (team, side) =>
      [
        team,
        [
          ...numbers
            .filter(number => !missing || side !== 0 || number !== 13)
            .map(number => fixturePlayer(number, side)),
          ...(ambiguous && side === 1
            ? [
                {
                  ...fixturePlayer(14, side),
                  name: fixtureName(12, side),
                  fullName: fixtureName(12, side),
                },
              ]
            : []),
        ],
      ] as const,
  );
  await app.evaluate(
    (element, data) => {
      const root = element as HTMLElement & {
        matchesList: Match[];
        teams: string[];
        players: Map<string, readonly Player[]>;
        stadiums: string[];
      };
      root.matchesList = [
        {
          idMatch: data.id,
          ...(data.withId ? { ligaMxMatchId: data.officialId } : {}),
          local: data.teams[0],
          visitante: data.teams[1],
          fecha: new Date('2026-12-03T21:00:00-06:00'),
          hora: '21:00',
          estadio: 'Estadio BBVA',
          jornada: 1,
          golLocal: 0,
          golVisitante: 0,
          events: [],
          lineupLocal: data.lineupLocal,
          lineupVisitor: data.original,
        },
      ];
      root.teams = [...data.teams];
      root.players = new Map(data.players);
      root.stadiums = ['Estadio BBVA'];
    },
    { id, officialId, withId, teams, players, original, lineupLocal },
  );

  await page.getByRole('button', { name: 'Abrir acceso admin' }).click();
  await page.getByRole('textbox', { name: 'Correo electrónico' }).fill(email);
  await page.getByLabel('Contraseña').fill('test-password');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(
    page.getByRole('button', { name: 'Cerrar sesión' }),
  ).toBeVisible();
  await expect(app.locator('.admin-status')).toHaveText(
    admin ? 'Admin' : 'Sin permisos',
  );
  const detail = page.locator('match-detail-page');
  const card = detail.locator('lineups-card');
  await expect(
    card.getByRole('heading', { name: 'Alineaciones', exact: true }),
  ).toBeVisible();
  return { detail, card, writes, imports };
}

test('oculta la importación en una sesión autenticada sin privilegios', async ({
  page,
}) => {
  const { card, detail, writes, imports } = await openMatch(page, {
    admin: false,
  });
  await expect(
    card.getByRole('button', { name: 'Importar alineaciones' }),
  ).toHaveCount(0);
  await expect(detail.getByTitle('Editar información')).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(imports).toEqual([]);
});

test('permite configurar un ID numérico y explica cuando falta', async ({
  page,
}) => {
  const { card, detail, writes } = await openMatch(page, {
    admin: true,
    withId: false,
  });
  await expect(
    card.getByRole('button', { name: 'Importar alineaciones' }),
  ).toBeDisabled();
  await expect(
    card.getByText('Agrega el ID oficial de Liga MX al editar el partido.'),
  ).toBeVisible();
  await detail.getByTitle('Editar información').click();
  const field = detail.getByLabel('ID oficial de Liga MX');
  await field.fill('https://ligamx.net/159740');
  await detail.getByTitle('Guardar', { exact: true }).click();
  expect(writes).toEqual([]);
  await field.fill(String(officialId));
  await detail.getByTitle('Guardar', { exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].updates[`${matchPath}/ligaMxMatchId`]).toBe(officialId);
  expect(writes[0].expectedRevisions).toHaveProperty(`matches/${id}`);
});

test('informa que la consulta oficial devolvió un informe incompleto', async ({
  page,
}) => {
  const { card, writes, imports } = await openMatch(page, {
    admin: true,
    importFailure: true,
  });
  expect(imports).toEqual([]);
  const importButton = card.getByRole('button', {
    name: 'Importar alineaciones',
  });
  await importButton.click();
  await expect(
    card.getByRole('alert').filter({ hasText: 'Informe incompleto.' }),
  ).toBeVisible();
  await expect(importButton).toBeEnabled();
  await expect(card.getByText('Borrador del informe oficial')).toHaveCount(0);
  expect(imports).toEqual([{ data: { matchId: id } }]);
  expect(writes).toEqual([]);
});

test('cancela una importación completa sin cambiar lo publicado', async ({
  page,
}) => {
  const { card, writes, imports } = await openMatch(page, { admin: true });
  const importButton = card.getByRole('button', {
    name: 'Importar alineaciones',
  });
  await importButton.click();
  await expect(card.getByText('Borrador del informe oficial')).toBeVisible();
  expect(imports).toEqual([{ data: { matchId: id } }]);
  await expect(
    card.getByRole('button', { name: 'Guardar Alineaciones' }),
  ).toBeEnabled();
  expect(writes).toEqual([]);
  await card.getByRole('button', { name: 'Cancelar importación' }).click();
  await expect(card.getByText('Borrador del informe oficial')).toHaveCount(0);
  await card.getByRole('button', { name: 'Ver alineaciones' }).click();
  await expect(card.locator('#lineupLocal-1')).toHaveJSProperty(
    'checked',
    false,
  );
  await expect(card.locator('#lineupLocal-12')).toHaveJSProperty(
    'checked',
    true,
  );
  expect(writes).toEqual([]);
});

test('resuelve desacuerdos, da de alta un suplente y publica ambos equipos con el guardado explícito', async ({
  page,
}) => {
  const { card, writes } = await openMatch(page, {
    admin: true,
    missing: true,
    ambiguous: true,
    conflict: true,
  });
  await card.getByRole('button', { name: 'Importar alineaciones' }).click();
  await expect(
    card.getByText('3 registros por resolver antes de guardar.'),
  ).toBeVisible();
  const save = card.getByRole('button', { name: 'Guardar Alineaciones' });
  await expect(save).toBeDisabled();
  expect(writes).toEqual([]);

  await card
    .getByRole('combobox', { name: /vincular a nombre discrepante/i })
    .selectOption('0-1');
  await card
    .getByRole('combobox', {
      name: /vincular a jugador de prueba visitante 12/i,
    })
    .selectOption('1-12');
  const row = card
    .locator('.import-row')
    .filter({ hasText: 'JUGADOR DE PRUEBA LOCAL 13' });
  await row.getByRole('button', { name: 'Dar de alta' }).click();
  const registration = card.locator('player-registration-dialog');
  await expect(registration.getByLabel('Número de jersey')).toHaveValue('13');
  await expect(registration.getByLabel('Nombre corto')).toHaveValue(
    'JUGADOR DE PRUEBA LOCAL 13',
  );
  await expect(registration.getByLabel('Nombre Completo')).toHaveValue('');
  await expect(registration.getByText(/No se pudo obtener/)).toBeVisible();
  await registration.getByRole('button', { name: 'Cancelar' }).click();
  await expect(row.getByRole('button', { name: 'Dar de alta' })).toBeVisible();
  expect(writes).toEqual([]);

  await row.getByRole('button', { name: 'Dar de alta' }).click();
  await expect(registration.locator('#newPlayerPosition')).toHaveJSProperty(
    'value',
    'Defensa',
  );
  await registration.getByRole('button', { name: 'Guardar' }).click();
  await expect(row.getByText(/Vinculado a .*#13/)).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(Object.keys(writes[0].updates)).toEqual(['/players/Monterrey']);
  expect(writes[0].updates['/players/Monterrey']).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ number: 13, position: 'Defensa' }),
    ]),
  );
  await expect(save).toBeEnabled();
  await save.click();
  await expect(
    card.getByText('Las alineaciones han sido actualizadas correctamente.'),
  ).toBeVisible();
  expect(writes).toHaveLength(2);
  const published = numbers.map(number => ({ number, titular: number <= 11 }));
  expect(writes[1].updates).toEqual({
    [`${matchPath}/lineupLocal`]: published,
    [`${matchPath}/lineupVisitor`]: published,
  });
  expect(writes[1].expectedRevisions).toHaveProperty(`matches/${id}`);
});

test('promueve un suplente importado desde el editor manual de alineaciones', async ({
  page,
}) => {
  const substitute = { number: 13, titular: false, entroDeCambio: true };
  const otherSubstitute = { number: 1, titular: false };
  const { card, writes } = await openMatch(page, {
    admin: true,
    lineupLocal: [...original, substitute, otherSubstitute],
  });

  await card.getByRole('button', { name: 'Ver alineaciones' }).click();
  const local = card.locator('.team-column').first();
  await local.locator('#lineupLocal-12').locator('..').click();
  await expect(local.getByText('Titulares: 10/11')).toBeVisible();
  await local.locator('#lineupLocal-13').locator('..').click();
  await expect(local.getByText('Titulares: 11/11')).toBeVisible();
  await expect(local.locator('#lineupLocal-13')).toHaveJSProperty(
    'checked',
    true,
  );

  await local.locator('#lineupLocal-1').locator('..').click();
  await expect(card.getByRole('alert')).toContainText(
    'Cada equipo puede registrar un máximo de 11 titulares.',
  );
  await expect(local.locator('#lineupLocal-1')).toHaveJSProperty(
    'checked',
    false,
  );
  expect(writes).toEqual([]);

  await card.getByRole('button', { name: 'Guardar Alineaciones' }).click();
  await expect(
    card.getByText('Las alineaciones han sido actualizadas correctamente.'),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].updates).toEqual({
    [`${matchPath}/lineupLocal`]: [
      ...original.filter(player => player.number !== 12),
      { ...substitute, titular: true },
      otherSubstitute,
    ],
    [`${matchPath}/lineupVisitor`]: original,
  });
});

test('consulta al dar de alta, respeta ediciones y guarda los datos tras reintentar', async ({
  page,
}) => {
  const { card, writes } = await openMatch(page, {
    admin: true,
    missing: true,
  });
  const calls: unknown[] = [];
  const gates = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  await page.route('**/importLigaMxPlayerProfile', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
    };
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ headers });
    const index = calls.length;
    calls.push(route.request().postDataJSON());
    await gates[index].promise;
    const photo = {
      mime: 'image/png',
      base64:
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    };
    await route.fulfill({
      headers,
      json: {
        result:
          index === 0
            ? { photo }
            : {
                photo,
                fullName: 'Nombre oficial',
                birthDate: '2001-02-09',
                nationality: 'Mexicana',
              },
      },
    });
  });
  await card.getByRole('button', { name: 'Importar alineaciones' }).click();
  const add = card.getByRole('button', { name: 'Dar de alta' });
  await expect(add).toBeVisible();
  expect(calls).toEqual([]);
  await add.click();
  const dialog = card.locator('player-registration-dialog');
  const save = dialog.getByRole('button', { name: 'Guardar', exact: true });
  await expect(save).toBeDisabled();
  await dialog.getByLabel('Nombre Completo').fill('Mi edición');
  gates[0].resolve();
  await expect(dialog.locator('.image-preview')).toBeVisible();
  await expect(save).toBeEnabled();
  await dialog.getByRole('button', { name: 'Quitar imagen' }).click();
  await dialog.getByRole('button', { name: 'Reintentar' }).click();
  await expect(save).toBeDisabled();
  gates[1].resolve();
  await expect(save).toBeEnabled();
  await expect(dialog.getByLabel('Nombre Completo')).toHaveValue('Mi edición');
  await expect(dialog.getByLabel('Nacimiento')).toHaveValue('2001-02-09');
  await expect(dialog.locator('.image-preview')).toHaveCount(0);
  expect(calls).toEqual([
    { data: { playerId: 13 } },
    { data: { playerId: 13 } },
  ]);
  expect(writes).toEqual([]);
  await save.click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].updates['/players/Monterrey']).toContainEqual(
    expect.objectContaining({
      number: 13,
      fullName: 'Mi edición',
      nationality: 'Mexicana',
      birthDate: '09/02/2001',
      imgSrc: '',
    }),
  );
});

test('descarta una ficha tardía al cancelar y desbloquea Guardar tras un error', async ({
  page,
}) => {
  const { card, writes } = await openMatch(page, {
    admin: true,
    missing: true,
  });
  const pending = Promise.withResolvers<void>();
  let calls = 0;
  await page.route('**/importLigaMxPlayerProfile', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
    };
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ headers });
    calls++;
    if (calls === 1) {
      await pending.promise;
      return route.fulfill({
        headers,
        json: { result: { fullName: 'Respuesta anterior', photo: null } },
      });
    }
    if (calls === 2)
      return route.fulfill({
        headers,
        status: 504,
        json: {
          error: { status: 'DEADLINE_EXCEEDED', message: 'Tiempo agotado' },
        },
      });
    return route.fulfill({
      headers,
      json: { result: { fullName: 'Nombre recuperado', photo: null } },
    });
  });
  await card.getByRole('button', { name: 'Importar alineaciones' }).click();
  const add = card.getByRole('button', { name: 'Dar de alta' });
  await add.click();
  const dialog = card.locator('player-registration-dialog');
  await expect.poll(() => calls).toBe(1);
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeHidden();
  await add.click();
  await expect(dialog.getByText(/No se pudo consultar Liga MX/)).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Guardar', exact: true }),
  ).toBeEnabled();
  const received = page.waitForResponse(
    r =>
      r.url().endsWith('importLigaMxPlayerProfile') &&
      r.request().method() === 'POST',
  );
  pending.resolve();
  await (await received).finished();
  await dialog.getByRole('button', { name: 'Reintentar' }).click();
  await expect(dialog.getByLabel('Nombre Completo')).toHaveValue(
    'Nombre recuperado',
  );
  expect(writes).toEqual([]);
});
