import { expect, test, type Page } from 'playwright/test';
import type { AdminWriteRequest, Match, Player } from '../src/types';

test.use({ serviceWorkers: 'block' });

const id = 615;
const officialId = 159740;
const matchPath = `/matches/${id}`;
const reportUrl =
  'https://ligamx.net/cancha/informeArbitral/159740/eyJpZENsdWJsb2NhbCI6IjE0IiwiaWRDbHVidmlzaXRhIjoiNyJ9';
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

function reportFixture({
  incomplete = false,
  conflict = false,
  wrongMatch = false,
  wrongClub = false,
}: {
  incomplete?: boolean;
  conflict?: boolean;
  wrongMatch?: boolean;
  wrongClub?: boolean;
} = {}) {
  return {
    name: 'informe.html',
    mimeType: 'text/html',
    buffer: Buffer.from(`
      <script>var idPtdo="${wrongMatch ? 159741 : officialId}";</script>
      ${['titulares', 'suplentes']
        .map(
          role => `
        <div id="${role}_infa"></div>
        <div class="alineacionesS">
          ${teams
            .map(
              (team, side) => `
            <div class="alineacionMin">
              <div class="header">
                <h4>${side ? 'Visitante' : 'Local'}</h4>
                <a href="/cancha/club/${side ? 7 : wrongClub ? 1 : 14}/${team.toLowerCase()}" title=""></a>
              </div>
              <ul class="lista-posiciones">
                ${
                  incomplete && role === 'suplentes' && side === 1
                    ? 'Sin información'
                    : numbers
                        .filter(
                          number => number <= 11 === (role === 'titulares'),
                        )
                        .map(
                          number => `
                    <li>
                      <div class="detalle">
                        <h3 class="nombre"><a>${
                          conflict && !side && number === 1
                            ? 'Nombre discrepante'
                            : fixtureName(number, side).toUpperCase()
                        }</a></h3>
                        <p><strong class="numero"><span></span> #${number}</strong> Defensa</p>
                      </div>
                    </li>`,
                        )
                        .join('')
                }
              </ul>
            </div>`,
            )
            .join('')}
        </div>`,
        )
        .join('')}
    `),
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
  }: {
    admin: boolean;
    withId?: boolean;
    missing?: boolean;
    ambiguous?: boolean;
  },
) {
  const writes: AdminWriteRequest[] = [];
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
          lineupLocal: data.original,
          lineupVisitor: data.original,
        },
      ];
      root.teams = [...data.teams];
      root.players = new Map(data.players);
      root.stadiums = ['Estadio BBVA'];
    },
    { id, officialId, withId, teams, players, original },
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
  return { detail, card, writes };
}

test('oculta la importación en una sesión autenticada sin privilegios', async ({
  page,
}) => {
  const { card, detail, writes } = await openMatch(page, { admin: false });
  await expect(
    card.getByRole('button', { name: 'Importar alineaciones' }),
  ).toHaveCount(0);
  await expect(detail.getByTitle('Editar información')).toHaveCount(0);
  expect(writes).toEqual([]);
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

test('verifica ruta, ID, equipos y las cuatro listas antes de crear el borrador', async ({
  page,
}) => {
  const { card, writes } = await openMatch(page, { admin: true });
  await card.getByRole('button', { name: 'Importar alineaciones' }).click();
  await expect(
    card.getByRole('link', { name: 'informe oficial de Liga MX' }),
  ).toHaveAttribute('href', reportUrl);
  const file = card.getByLabel('Archivo HTML del informe');
  for (const [input, message] of [
    [
      reportFixture({ wrongMatch: true }),
      'El archivo no corresponde al ID oficial',
    ],
    [
      reportFixture({ wrongClub: true }),
      'Los equipos del archivo no coinciden',
    ],
    [reportFixture({ incomplete: true }), 'Informe incompleto'],
  ] as const) {
    await file.setInputFiles(input);
    await expect(
      card.getByRole('alert').filter({ hasText: message }),
    ).toBeVisible();
  }
  await expect(card.getByText('Borrador del informe oficial')).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('cancela una importación completa sin cambiar lo publicado', async ({
  page,
}) => {
  const { card, writes } = await openMatch(page, { admin: true });
  const importButton = card.getByRole('button', {
    name: 'Importar alineaciones',
  });
  await importButton.click();
  await card
    .getByLabel('Archivo HTML del informe')
    .setInputFiles(reportFixture());
  await expect(card.getByText('Borrador del informe oficial')).toBeVisible();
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
  });
  await card.getByRole('button', { name: 'Importar alineaciones' }).click();
  await card
    .getByLabel('Archivo HTML del informe')
    .setInputFiles(reportFixture({ conflict: true }));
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
  await expect(registration.getByLabel('Nombre Completo')).toHaveValue(
    'JUGADOR DE PRUEBA LOCAL 13',
  );
  await registration.getByRole('button', { name: 'Cancelar' }).click();
  await expect(row.getByRole('button', { name: 'Dar de alta' })).toBeVisible();
  expect(writes).toEqual([]);

  await row.getByRole('button', { name: 'Dar de alta' }).click();
  await registration.getByRole('combobox', { name: 'Posición' }).click();
  await registration.getByRole('option', { name: 'Defensa' }).click();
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
