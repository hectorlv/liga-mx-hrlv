import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import assert from 'node:assert/strict';

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIREBASE_DATABASE_EMULATOR_HOST) {
  throw new Error('Ejecuta esta prueba con los emuladores de Auth y Realtime Database.');
}
const projectId = process.env.GCLOUD_PROJECT || 'ligamx-b16f7';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const functionsHost = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';

const app = initializeApp({
  projectId,
  databaseURL: 'https://ligamx-b16f7-default-rtdb.firebaseio.com',
});

async function call(data, token, operation = 'applyAdminUpdates') {
  const response = await fetch(
    `http://${functionsHost}/${projectId}/us-central1/${operation}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ data }),
    },
  );
  const body = await response.json();
  return { status: response.status, body, data: body.data ?? body.result };
}

async function tokenFor(uid, admin) {
  const customToken = await getAuth().createCustomToken(uid, { admin });
  const tokenResponse = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    },
  );
  const { idToken } = await tokenResponse.json();
  assert.ok(idToken, 'El emulador de Auth debe emitir un token admin.');
  return idToken;
}

const idToken = await tokenFor('admin-test', true);
const ordinaryToken = await tokenFor('user-test', false);

const request = {
  updates: { '/matches/900/local': 'América' },
  expectedRevisions: { 'matches/900': 0 },
};
const anonymous = await call(request);
assert.ok(
  [401, 403].includes(anonymous.status),
  'La llamada anónima debe rechazarse.',
);

const first = await call(request, idToken);
assert.equal(first.status, 200, JSON.stringify(first.body));
assert.ok(first.data, JSON.stringify(first.body));
assert.deepEqual(first.data, {
  ok: true,
  revisions: { 'matches/900': 1 },
});
assert.equal(
  (await getDatabase().ref('/adminRevisions/matches/900').once('value')).val(),
  1,
  'La revisión inicial debe persistir antes de simular la carrera.',
);

const conflict = await call(request, idToken);
assert.equal(conflict.status, 200);
assert.equal(conflict.data.ok, false);
assert.equal(conflict.data.code, 'conflict');
assert.deepEqual(conflict.data.revisions, { 'matches/900': 1 });

const concurrent = await Promise.all([
  call(
    {
      updates: { '/matches/900/local': 'Atlas' },
      expectedRevisions: { 'matches/900': 1 },
    },
    idToken,
  ),
  call(
    {
      updates: { '/matches/900/local': 'Toluca' },
      expectedRevisions: { 'matches/900': 1 },
    },
    idToken,
  ),
]);
const successes = concurrent.filter(response => response.data.ok);
const concurrentConflicts = concurrent.filter(
  response => response.data.code === 'conflict',
);
assert.equal(
  successes.length,
  1,
  `Solo una escritura concurrente debe guardar. ${JSON.stringify(concurrent)}`,
);
assert.equal(
  concurrentConflicts.length,
  1,
  'La segunda escritura concurrente debe recibir conflicto.',
);
assert.deepEqual(concurrentConflicts[0].data.revisions, {
  'matches/900': 2,
});
assert.ok(
  ['Atlas', 'Toluca'].includes(
    concurrentConflicts[0].data.current['matches/900'].local,
  ),
  'El conflicto debe incluir el recurso remoto ganador.',
);

console.log('Callable admin: autorización, éxito, conflicto y carrera verificados.');

const officialIdPath = '/matches/901/ligaMxMatchId';

function officialIdRequest(value, revision) {
  return {
    updates: { [officialIdPath]: value },
    expectedRevisions: { 'matches/901': revision },
  };
}

const unauthorizedOfficialId = await call(officialIdRequest(159740, 0), ordinaryToken);
assert.ok([401, 403].includes(unauthorizedOfficialId.status));

for (const value of ['159740', 'https://ligamx.net/159740', -1, 1.5]) {
  const invalid = await call(officialIdRequest(value, 0), idToken);
  assert.equal(invalid.status, 400, JSON.stringify(invalid.body));
}
const officialIdRef = getDatabase().ref(officialIdPath);
assert.equal((await officialIdRef.once('value')).val(), null);
const official = await call(officialIdRequest(159740, 0), idToken);
assert.equal(official.data?.ok, true);
assert.equal((await officialIdRef.once('value')).val(), 159740);
const removed = await call(officialIdRequest(null, 1), idToken);
assert.equal(removed.data?.ok, true);
assert.equal((await officialIdRef.once('value')).val(), null);

console.log('ID oficial: autorización, validación, guardado y retiro verificados.');

const importMatchId = 902;
const importMatch = getDatabase().ref(`/matches/${importMatchId}`);
const importLineups = (data, token) => call(data, token, 'importLigaMxLineups');
const readRequest = { matchId: importMatchId };
const pilotMatch = {
  local: 'Monterrey',
  visitante: 'Guadalajara',
  lineupLocal: [{ number: 99, titular: true }],
  lineupVisitor: [{ number: 88, titular: true }],
};
await importMatch.set(pilotMatch);

for (const token of [undefined, ordinaryToken]) {
  const result = await importLineups(readRequest, token);
  assert.equal(result.status, 403);
}
assert.equal((await importLineups({ matchId: 'https://ligamx.net/' }, idToken)).status, 400);
assert.equal((await importLineups({ matchId: 903 }, idToken)).status, 404);
const missingOfficialId = await importLineups(readRequest, idToken);
assert.equal(missingOfficialId.body.error.status, 'FAILED_PRECONDITION');

if (process.env.CHECK_LIGA_MX_REPORT === '159740') {
  await importMatch.update({ ligaMxMatchId: 159740 });
  const before = (await importMatch.once('value')).val();
  const response = await importLineups(readRequest, idToken);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const { match, lineups } = response.data;
  assert.deepEqual(match, { ligaMxMatchId: 159740, local: 'Monterrey', visitante: 'Guadalajara' });
  for (const side of [lineups.local, lineups.visitor]) {
    assert.equal(side.filter(player => player.titular).length, 11);
    assert.equal(side.filter(player => !player.titular).length, 10);
  }
  assert.ok(lineups.local.some(player => player.number === 22 && player.name === 'Luis Cárdenas'));
  assert.deepEqual((await importMatch.once('value')).val(), before);
  assert.equal((await getDatabase().ref(`/adminRevisions/matches/${importMatchId}`).once('value')).val(), null);
  console.log('Informe real 159740: 11 titulares y 10 suplentes de cada equipo, sin escrituras del callable.');
}
console.log('Importación: autorización, ID interno, registro inexistente y partido sin ID oficial verificados.');
const { EDITORIAL_TOURNAMENT } = await import('../generated/public-data.js');
const rosterTournament = EDITORIAL_TOURNAMENT.id;
const rosterRequest = {
  rosterTournament,
  updates: { '/players/Atlas': [{id:'local',ligaMxPlayerId:42,number:12,name:'Ana'}] },
  expectedRevisions: { 'players/Atlas': 0 },
};
const stamp = getDatabase().ref(`adminRevisions/rosterImports/${rosterTournament}/Atlas`);
for(const token of [undefined, ordinaryToken]) {
  assert.equal((await call(rosterRequest,token)).status,403);
  assert.equal((await call({team:'Atlas'},token,'importLigaMxRoster')).status,403);
}
assert.equal((await call({...rosterRequest,rosterTournament:'otro'},idToken)).status,400);
assert.equal((await call({...rosterRequest,updates:{'/players/Atlas':[]}},idToken)).status,400);
assert.equal((await stamp.get()).val(),null);
assert.equal((await call(rosterRequest,idToken)).data.ok,true);
const timestamp = (await stamp.get()).val();
assert.ok(Number.isSafeInteger(timestamp));
assert.equal((await getDatabase().ref('players/Atlas/0/id').get()).val(),'local');
assert.equal((await call(rosterRequest,idToken)).data.code,'conflict');
assert.equal((await stamp.get()).val(),timestamp);
assert.equal((await call({updates:{'/players/Atlas/0/name':'Ana Pérez'},expectedRevisions:{'players/Atlas':1}},idToken)).data.ok,true);
assert.equal((await stamp.get()).val(),timestamp);
console.log('Plantillas: permisos, torneo, fecha, edición individual y conflicto verificados.');
await deleteApp(app);
