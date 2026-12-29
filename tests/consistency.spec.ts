import { expect, test } from 'playwright/test';
import { analyzeConsistency, rosterProgress } from '../src/utils/consistencyChecker.js';

async function mountConsistency(
  page: import('playwright/test').Page,
  withIssues: boolean,
) {
  await page.goto('/');
  await page.waitForFunction(
    () => customElements.get('consistency-page') !== undefined,
  );
  await page.evaluate(hasIssues => {
    document.querySelector('liga-mx-hrlv')?.remove();
    const page = document.createElement('consistency-page') as HTMLElement & {
      matchesList: unknown[];
      players: Map<string, unknown[]>;
      teams: string[];
    };
    const base = {
      ligaMxMatchId: 123, estadio: 'Estadio HRLV', fecha: '2026/08/07', hora: '19:00', jornada: 1,
      local: 'América', visitante: 'Atlas', golLocal: 1, golVisitante: 0,
      lineupLocal: [], lineupVisitor: [], events: [],
    };
    page.matchesList = hasIssues ? [
      { ...base, idMatch: 1, fecha: 'invalida', hora: '25:00', lineupLocal: Array.from({ length: 12 }, (_, number) => ({ number, titular: true })), events: [{ id: 'goal', type: 'goal', team: 'visitor', player: 1, minute: 1, period: '1T', sequence: 1 }] },
      { ...base, idMatch: 156, ligaMxMatchId: 124, local: 'Atlas', visitante: 'América' },
      { ...base, idMatch: 160, ligaMxMatchId: 125, local: 'Toluca', visitante: 'Cruz Azul' },
    ] : [{ ...base, idMatch: 1 }];
    page.players = new Map([['América', hasIssues ? [
      { id: 'one', name: 'Uno', fullName: 'Uno', birthDate: '2005/01/01', imgSrc: '', nationality: 'MX', number: 9, position: 'Delantero' },
      { id: 'two', name: 'Dos', fullName: 'Dos', birthDate: '2005/01/01', imgSrc: '', nationality: 'MX', number: 9, position: 'Defensa' },
    ] : [
      { id: 'one', name: 'Uno', fullName: 'Uno', birthDate: '2005/01/01', imgSrc: '', nationality: 'MX', number: 9, position: 'Delantero' },
    ]]]);
    page.teams = ['América', 'Atlas'];
    document.body.replaceChildren(page);
  }, withIssues);
}

test('muestra los cinco diagnósticos sin escribir datos', async ({ page }) => {
  await mountConsistency(page, true);
  const center = page.locator('consistency-page');
  await expect(center.locator('.issue')).toHaveCount(5);
  await expect(center).toContainText('Fecha u horario inválido');
  await expect(center).toContainText('Más de once titulares');
  await expect(center).toContainText('Dorsal duplicado');
  await expect(center).toContainText('Marcador y eventos no coinciden');
  await expect(center).toContainText('Serie de liguilla incompleta');
  await expect(center.locator('button')).toHaveCount(0);
  await expect(center).toContainText('1 de 2 equipos cargados');
  await expect(center.getByRole('link', { name: 'Atlas Pendiente' })).toBeVisible();
});

test('informa cuando no hay inconsistencias', async ({ page }) => {
  await mountConsistency(page, false);
  await expect(page.locator('consistency-page')).toContainText(
    'Sin inconsistencias detectadas',
  );
});

test('no marca inconsistencia cuando un autogol ya está acreditado al equipo del evento', () => {
  const issues = analyzeConsistency([
    {
      idMatch: 9, estadio: 'Estadio HRLV', fecha: '2026/08/07', hora: '19:00', jornada: 1,
      local: 'América', visitante: 'Atlas', golLocal: 1, golVisitante: 0,
      lineupLocal: [], lineupVisitor: [],
      events: [{
        id: 'own-goal', type: 'goal', team: 'local', player: 8, ownGoal: true,
        minute: 30, period: '1T', sequence: 1,
      }],
    },
  ], new Map());

  expect(issues.some(issue => issue.kind === 'score-event-mismatch')).toBe(false);
});

test('calendario recién importado no marca alineaciones futuras ni plazas vacías', () => {
  const base = {
    idMatch: 1, ligaMxMatchId: 42, estadio: 'Estadio HRLV',
    fecha: '2027/01/08', hora: '19:00', jornada: 1,
    local: 'América', visitante: 'Atlas', golLocal: 0, golVisitante: 0,
  };
  const fixtures = [
    base,
    { ...base, idMatch: 2, ligaMxMatchId: undefined, fecha: '', hora: '', local: '', visitante: '' },
    { ...base, idMatch: 3, ligaMxMatchId: 43, fecha: '', hora: '', status: 'postponed' },
    { ...base, idMatch: 4, ligaMxMatchId: 44, fecha: '', hora: '', status: 'cancelled' },
  ] as unknown as Parameters<typeof analyzeConsistency>[0];
  expect(analyzeConsistency(fixtures, new Map(), new Date('2026-12-22T23:00:00Z'))).toEqual([]);
  expect(analyzeConsistency(fixtures, new Map(), new Date('2027-01-09T00:10:00Z')).map(i => i.kind)).toEqual(['missing-lineup', 'missing-lineup']);
  const duplicate = { ...base, idMatch: 5 };
  const invalid = { ...base, idMatch: 6, ligaMxMatchId: '42' };
  const ids = analyzeConsistency([base, duplicate, invalid] as unknown as Parameters<typeof analyzeConsistency>[0], new Map(), new Date('2026-12-22T23:00:00Z'));
  expect(ids.filter(i => i.kind === 'duplicate-official-id')).toHaveLength(2);
  expect(ids.filter(i => i.kind === 'invalid-official-id')).toHaveLength(1);
});

test('cuenta plantillas con jugadores activos y llaves canónicas', () => {
  const rosters = new Map([
    ['Tigres de la UANL', [{ number: 1 }]],
    ['Atlas', [{ number: 2, historical: true }]],
  ]) as Parameters<typeof rosterProgress>[1];
  const progress = rosterProgress(['Tigres de la U.A.N.L.', 'Atlas', 'América'], rosters);
  expect(progress.loaded).toBe(1);
  expect(progress.total).toBe(3);
  expect(progress.rows.map(row => row.count)).toEqual([1, 0, 0]);
});

test('no cuenta penales de tanda como goles ni ignora marcador sin eventos al final', () => {
  const base = {
    idMatch: 1, ligaMxMatchId: 42, estadio: 'Estadio HRLV', fecha: '2027/01/08',
    hora: '19:00', jornada: 20, local: 'América', visitante: 'Atlas',
    golLocal: 1, golVisitante: 0, lineupLocal: [], lineupVisitor: [],
    events: [{ id: 'fin', type: 'phase', team: '', phase: 'fulltime', minute: 90, period: '2T', sequence: 1 },
      { id: 'tanda', type: 'goal', team: 'local', player: 1, minute: 120, period: 'PEN', sequence: 2 }],
  } as Parameters<typeof analyzeConsistency>[0][number];
  const issues = analyzeConsistency([base], new Map());
  expect(issues.some(i => i.kind === 'score-event-mismatch')).toBe(true);
  expect(analyzeConsistency([{ ...base, golLocal: 0 }], new Map()).some(i => i.kind === 'score-event-mismatch')).toBe(false);
});
