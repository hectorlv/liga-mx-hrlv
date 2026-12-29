import { expect, test } from 'playwright/test';
import type { Match } from '../src/types/index.js';
import { buildTeamCalendar } from '../src/utils/teamCalendar.js';

const now = new Date('2027-01-01T00:00:00Z');

function fixture(idMatch: number, changes: Partial<Match> = {}): Match {
  return {
    idMatch,
    ligaMxMatchId: 159778 + idMatch,
    local: 'Guadalajara',
    visitante: 'Atlas',
    jornada: 1,
    estadio: 'Estadio AKRON',
    fecha: '2027/1/8',
    hora: '19:00',
    golLocal: 0,
    golVisitante: 0,
    lineupLocal: [],
    lineupVisitor: [],
    events: [],
    ...changes,
  };
}

function unfold(content: string) {
  return content.replace(/\r\n[ \t]/g, '');
}

test('exporta partidos locales y visitantes en orden con horarios CDMX convertidos a UTC', () => {
  const file = buildTeamCalendar(
    [
      fixture(2, {
        local: 'Tijuana',
        visitante: 'Guadalajara',
        fecha: '2027/1/9',
        hora: '21:00',
      }),
      fixture(1, { local: 'América', visitante: 'Atlas' }),
      fixture(0),
    ],
    'Guadalajara',
    now,
  )!;
  expect(file.count).toBe(2);
  expect(file.filename).toMatch(/^guadalajara-.*\.ics$/);
  const text = unfold(file.content);
  expect(text).toContain('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n');
  expect(text).toContain('DTSTART:20270109T010000Z\r\nDTEND:20270109T030000Z');
  expect(text).toContain('DTSTART:20270110T030000Z\r\nDTEND:20270110T050000Z');
  expect(text).toContain('UID:partido-159778@ligamx.hectorrlove.com');
  expect(text).toContain('DTSTAMP:20270101T000000Z');
  expect(text.indexOf('Guadalajara vs Atlas')).toBeLessThan(
    text.indexOf('Tijuana vs Guadalajara'),
  );
  expect(text).not.toContain('América vs Atlas');
  expect(text).toContain('LOCATION:Estadio AKRON');
  expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
});

test('omite partidos pasados, no programados, plazas vacías, iniciados e inválidos', () => {
  const ended = {
    id: 'end',
    type: 'phase',
    team: '',
    minute: 90,
    period: '2T',
    sequence: 1,
    phase: 'fulltime',
  } as const;
  const started = { ...ended, id: 'start', minute: 0, phase: 'start' } as const;
  expect(
    buildTeamCalendar(
      [
        fixture(1, { fecha: '2026/12/31', hora: '12:00' }),
        fixture(2, { status: 'postponed' }),
        fixture(3, { status: 'cancelled' }),
        fixture(4, { visitante: '' }),
        fixture(5, { fecha: '', hora: '' }),
        fixture(6, { events: [started] }),
        fixture(7, { events: [ended] }),
        fixture(8, { fecha: new Date(NaN) }),
      ],
      'Guadalajara',
      now,
    ),
  ).toBeNull();
});

test('conserva UIDs entre exportaciones y escapa y pliega texto UTF-8', () => {
  const match = fixture(7, {
    ligaMxMatchId: undefined,
    estadio: 'Estadio ñ, mexicano; ' + 'á'.repeat(100) + '\nPista \\ B',
  });
  const a = buildTeamCalendar([match, match], 'Guadalajara', now)!;
  const b = buildTeamCalendar(
    [match],
    'Guadalajara',
    new Date('2027-01-02T00:00:00Z'),
  )!;
  expect(a.count).toBe(1);
  const uid = a.content.match(/^UID:(.*)$/m)?.[1];
  expect(uid).toBeTruthy();
  expect(b.content).toContain(uid!);
  expect(unfold(a.content)).toContain(
    'LOCATION:Estadio ñ\\, mexicano\\; ' + 'á'.repeat(100) + '\\nPista \\\\ B',
  );
  for (const line of a.content.split('\r\n')) {
    expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
  }
});
