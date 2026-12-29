import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { rollup } from 'rollup';
import image from '@rollup/plugin-image';
import json from '@rollup/plugin-json';
import resolve from '@rollup/plugin-node-resolve';
import esbuild from 'rollup-plugin-esbuild';
import { createAppVersionDefines } from '../buildMetadata.mjs';

// Compilar la aplicación en memoria con servicios aislados, sin credenciales ni red externa.
const bundle = await rollup({
  input: 'src/app/liga-mx-hrlv.ts',
  plugins: [
    {
      name: 'roster-fixture',
      transform(code, id) {
        if (id.endsWith('/services/firebaseService.ts'))
          return `
        export const fetchMatches=()=>{},fetchTeams=()=>{},fetchStadiums=()=>{},fetchPlayers=()=>{},fetchU23NationalTeamCallups=()=>{},fetchAdminRevisions=()=>{},fetchOfficialLineups=()=>{};
        window.calls=[];window.writes=[];window.uploads=[];
        window.local=[{name:'Ana',number:12,id:'manual',position:'Medio',imgSrc:'',fullName:'',nationality:'',birthDate:''}];
        export const readRosterSnapshot=async()=>({players:new Map([['Atlas',structuredClone(window.local)]]),revisions:{players:{Atlas:2}}});
        export const fetchOfficialRoster=async team=>{
          window.calls.push(team);
          if(team==='América')await new Promise(resolve=>window.resume=resolve);
          if(team==='Toluca')throw new Error('Club no disponible');
          return team==='Atlas'?[{number:12,name:'Ana',position:'Medio',playerId:42}]:[];
        };
        export const fetchOfficialPlayerProfile=async()=>({fullName:'Ana Pérez',birthDate:'2001-02-09'});
        export const saveUpdates=async(...args)=>{window.writes.push(args);return {ok:true}};
      `;
        if (id.endsWith('/utils/playerImageUpload.ts'))
          return code.replace(
            'export async function uploadPlayerImage(',
            `
        export async function uploadPlayerImage(blob,key,number) {
          window.uploads.push(key); if(window.uploads.length===1)throw Error('offline');
          return 'photo.jpg';
        }
        async function unusedUpload(`,
          );
        if (id.endsWith('/app/liga-mx-hrlv.ts'))
          return (
            "import {getTeamPlayerAppearances} from '../utils/playerAppearances.js'; window.appearances=getTeamPlayerAppearances;" +
            code.replace(
              'onAuthStateChanged(this.auth,',
              '((auth,callback)=>callback(null))(this.auth,',
            )
          );
      },
    },
    image(),
    json(),
    resolve(),
    esbuild({ tsconfig: 'tsconfig.json', define: createAppVersionDefines() }),
  ],
});
const { output } = await bundle.generate({
  name: 'RosterFixture',
  format: 'iife',
  inlineDynamicImports: true,
});
await bundle.close();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(5000);
  await page.route('**/*', r =>
    r.request().isNavigationRequest()
      ? r.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><html lang="es"><body style="margin:0"><liga-mx-hrlv></liga-mx-hrlv></body></html>',
        })
      : r.abort(),
  );
  await page.goto('http://localhost:8000/?tab=Plantillas');
  await page.addScriptTag({ content: output[0].code });
  const app = page.locator('liga-mx-hrlv');
  const panel = page.locator('roster-import');
  assert.equal(await panel.count(), 0);
  await app.evaluate(el => {
    el.isAdmin = true;
    el.user = {};
    el.selectedTab = 'Plantillas';
    el.players = new Map([['Atlas', window.local]]);
    el.teams = ['Atlas', 'Toluca'];
    el.matchesList = [
      {
        idMatch: 1,
        jornada: 1,
        local: 'Atlas',
        visitante: 'Toluca',
        fecha: new Date(),
        hora: '12:00',
        estadio: 'Estadio',
        golLocal: 0,
        golVisitante: 0,
        lineupLocal: [{ number: 12, titular: true }],
        lineupVisitor: [],
        events: [
          { type: 'phase', phase: 'fulltime', minute: 90, period: '2T' },
        ],
      },
    ];
  });
  await panel.waitFor();
  assert.equal(await panel.locator('.club').count(), 18);
  for (const width of [375, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `Desbordamiento a ${width}px`,
    );
  }
  await app.evaluate(el => {
    const demo = {
      number: 1,
      position: 'Portero',
      fullName: '',
      birthDate: '',
      nationality: '',
    };
    el.players = new Map([
      ...el.players,
      [
        'América',
        [
          {
            ...demo,
            name: 'Luis Vega',
            imgSrc:
              'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+kd3VAAAAAElFTkSuQmCC',
          },
          { ...demo, number: 2, name: 'Raúl Díaz', imgSrc: '' },
          {
            ...demo,
            number: 3,
            name: 'Pedro Ruiz',
            imgSrc: 'data:image/png;base64,AAAA',
          },
        ],
      ],
    ]);
  });
  const america = panel.locator('summary.team').filter({ hasText: 'América' });
  assert.equal(await panel.locator('.portrait img').count(), 0);
  await america.click();
  const image = panel.getByRole('img', { name: 'Foto de Luis Vega' });
  await image.waitFor();
  await panel.getByText('RD', { exact: true }).waitFor();
  await panel.getByText('PR', { exact: true }).waitFor();
  assert.ok(await image.evaluate(img => img.naturalWidth > 0));
  await america.click();
  await image.waitFor({ state: 'detached' });
  await panel.getByText('Consultar Liga MX').click();
  await page.locator('.main-navigation > a[href="?tab=Calendario"]').click();
  await panel.waitFor({ state: 'hidden' });
  await page.locator('matches-page a[href*="match=1"]').first().click();
  await page.locator('match-detail-page lineups-card').waitFor();
  assert.equal(
    await page.locator('lineups-card [title="Agregar jugador"]').count(),
    2,
  );
  assert.equal(await page.locator('lineups-card roster-import').count(), 0);
  await page.evaluate(() => window.resume());
  await page.waitForFunction(() => window.calls?.length === 18);
  await page.locator('.main-navigation > a[href="?tab=Plantillas"]').click();
  await panel.getByText('Club no disponible').waitFor();
  assert.equal(await page.evaluate(() => window.writes.length), 0);
  assert.equal(
    await panel.getByLabel('Atlas', { exact: true }).isDisabled(),
    true,
  );
  await panel.locator('summary.team').filter({ hasText: 'Atlas' }).click();
  await panel.getByLabel('Vincular a Ana').check();
  await panel.getByLabel('Atlas', { exact: true }).check();
  await page.setViewportSize({ width: 375, height: 780 });
  await page.getByRole('button', { name: 'Más secciones' }).click();
  await page
    .getByRole('menuitem', { name: /Calendario|Estadísticas/ })
    .first()
    .click();
  await panel.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Más secciones' }).click();
  await page.getByRole('menuitem', { name: /Plantillas/ }).click();
  assert.equal(await panel.getByLabel('Vincular a Ana').isChecked(), true);
  await page.evaluate(() => {
    window.local[0].nationality = 'Mexicana';
  });
  await panel.getByText('Guardar equipos (1)').click();
  await panel
    .getByText('Las plantillas cambiaron.', { exact: false })
    .waitFor();
  assert.equal(await page.evaluate(() => window.writes.length), 0);
  await panel.getByLabel('Vincular a Ana').check();
  await panel.getByLabel('Atlas', { exact: true }).check();
  await panel.getByText('Guardar equipos (1)').click();
  await panel.getByText('Plantillas guardadas', { exact: false }).waitFor();
  const [updates, , tournament] = await page.evaluate(() => window.writes[0]);
  assert.ok(tournament);
  assert.equal(updates['/players/Atlas'][0].nationality, 'Mexicana');
  await app.evaluate((el, id) => {
    el.adminRevisions = {
      rosterImports: { [id]: { Atlas: Date.UTC(2027, 1, 1, 12) } },
    };
  }, tournament);
  await panel
    .locator('summary.team')
    .filter({ hasText: 'Atlas' })
    .getByText(/2027/)
    .waitFor();
  assert.deepEqual(
    await app.evaluate(el =>
      window
        .appearances(el.matchesList, 'Atlas')
        .get(window.writes[0][0]['/players/Atlas'][0].number)
        .map(row => row.minutes),
    ),
    [90],
  );
  assert.deepEqual(Object.keys(updates), ['/players/Atlas']);
  assert.equal(updates['/players/Atlas'].length, 1);
  assert.equal(updates['/players/Atlas'][0].id, 'manual');
  assert.equal(updates['/players/Atlas'][0].ligaMxPlayerId, 42);
  await panel.getByText('Usar archivos de los scripts').click();
  const data = {
    'Puebla FC': [
      {
        name: 'Juan',
        position: 'Medio',
        number: 12,
        profileUrl: '/cancha/jugador/55/perfil',
        imgSrc: '/55.png?rnd=4',
      },
    ],
  };
  const jsonInput = panel.locator('input[type=file]').first();
  await jsonInput.setInputFiles({
    name: 'players.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await panel
    .locator('input[type=file]')
    .last()
    .setInputFiles({
      name: '55.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+kd3VAAAAAElFTkSuQmCC',
        'base64',
      ),
    });
  await panel.getByText('Revisar archivos').click();
  await panel
    .getByText('Seleccionar todos los equipos', { exact: false })
    .click();
  await panel.getByText('Guardar equipos (1)').click();
  await panel.getByText('No se pudo confirmar', { exact: false }).waitFor();
  assert.equal(await page.evaluate(() => window.writes.length), 1);
  await panel.getByText('Guardar equipos (1)').click();
  await panel.getByText('Plantillas guardadas', { exact: false }).waitFor();
  assert.equal(
    await page.evaluate(
      () => window.writes[1][0]['/players/Puebla FC'][0].imgSrc,
    ),
    'photo.jpg',
  );
  await jsonInput.setInputFiles({
    name: 'players.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await panel.getByText('Revisar archivos').click();
  await panel.getByText('Guardar equipos (0)').waitFor();
  assert.equal(await panel.getByText('Guardar equipos (0)').isDisabled(), true);
  assert.equal(await page.evaluate(() => window.writes.length), 2);
  await app.evaluate(el => {
    el.isAdmin = false;
  });
  assert.equal(await panel.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    'Panel, navegación, 18 clubes, vinculación, selección, archivos y reintentos verificados.',
  );
} finally {
  await browser.close();
}
