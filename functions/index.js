import { EDITORIAL_TOURNAMENT } from './generated/public-data.js';
import { initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { createFirebaseReader, createPublicDataHandler } from './public-api.js';
import { createLigaMcpHandler } from './liga-mcp.js';
import { isLigaMxMatchId, readOfficialLineups } from './official-lineups.js';
import { readOfficialRoster } from './official-roster.js';
import { readOfficialPlayerProfile } from './official-player.js';

const firebaseApp = initializeApp({
  databaseURL: 'https://ligamx-b16f7-default-rtdb.firebaseio.com',
});
const database = getDatabase(firebaseApp);

export const publicData = onRequest(
  { region: 'us-central1', invoker: 'public', maxInstances: 5, timeoutSeconds: 30 },
  createPublicDataHandler(createFirebaseReader(firebaseApp.options.databaseURL)),
);

export const ligaMcp = onRequest(
  { region: 'us-central1', invoker: 'public', minInstances: 0, maxInstances: 2, memory: '1GiB', timeoutSeconds: 60 },
  createLigaMcpHandler(createFirebaseReader(firebaseApp.options.databaseURL)),
);

export const importLigaMxLineups = onCall(
  { region: 'us-central1', timeoutSeconds: 15, maxInstances: 2 },
  async request => {
    if (request.auth?.token.admin !== true) {
      throw new HttpsError('permission-denied', 'Se requiere permiso administrativo.');
    }

    const { matchId } = request.data ?? {};
    if (!Number.isSafeInteger(matchId) || matchId < 0) {
      throw new HttpsError('invalid-argument', 'El identificador del partido no es válido.');
    }

    const snapshot = await database.ref(`matches/${matchId}`).get();
    if (!snapshot.exists()) throw new HttpsError('not-found', 'No se encontró el partido.');
    return readOfficialLineups(snapshot.val());
  },
);

export const importLigaMxRoster = onCall(
  { region: 'us-central1', timeoutSeconds: 15, maxInstances: 2 },
  request => readOfficialRoster(request),
);

export const importLigaMxPlayerProfile = onCall(
  { region: 'us-central1', timeoutSeconds: 15, maxInstances: 2 },
  request => readOfficialPlayerProfile(request),
);

const ALLOWED_ROOTS = new Set([
  'matches',
  'players',
  'teams',
  'stadiums',
  'u23NationalTeamCallups',
]);

function segments(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new HttpsError('invalid-argument', 'Cada ruta debe comenzar con /.');
  }
  const values = path.split('/').filter(Boolean);
  if (!values.length || values.some(value => value === '.' || value === '..')) {
    throw new HttpsError('invalid-argument', 'La ruta no es válida.');
  }
  return values;
}

function resourceForPath(path) {
  const values = segments(path);
  const [root, key] = values;
  if (!ALLOWED_ROOTS.has(root)) {
    throw new HttpsError('invalid-argument', 'La ruta no puede editarse.');
  }
  if ((root === 'matches' || root === 'players') && !key) {
    throw new HttpsError('invalid-argument', 'Falta la identidad del recurso.');
  }
  return key ? `${root}/${key}` : root;
}

function getAtPath(source, path) {
  return segments(path).reduce(
    (current, segment) =>
      current && typeof current === 'object' ? current[segment] : undefined,
    source,
  );
}

function getRevision(revisions, resource) {
  const directValue = revisions?.[resource];
  if (directValue !== undefined) return Number(directValue) || 0;
  return Number(getAtPath(revisions, `/${resource}`) || 0);
}

function setAtPath(target, path, value) {
  const values = segments(path);
  let cursor = target;
  values.slice(0, -1).forEach(segment => {
    if (!cursor[segment] || typeof cursor[segment] !== 'object')
      cursor[segment] = {};
    cursor = cursor[segment];
  });
  const last = values.at(-1);
  if (value === null) delete cursor[last];
  else cursor[last] = value;
}

function validateRequest(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new HttpsError('invalid-argument', 'Solicitud inválida.');
  const { updates, expectedRevisions } = data;
  if (!updates || typeof updates !== 'object' || Array.isArray(updates))
    throw new HttpsError('invalid-argument', 'Faltan actualizaciones válidas.');
  if (
    !expectedRevisions ||
    typeof expectedRevisions !== 'object' ||
    Array.isArray(expectedRevisions)
  ) {
    throw new HttpsError('invalid-argument', 'Faltan revisiones esperadas.');
  }
  const resources = [...new Set(Object.entries(updates).map(([path, value]) => {
    const resource = resourceForPath(path);
    const [root, , field, nested] = segments(path);
    if (root === 'matches') {
      const officialId = field === 'ligaMxMatchId' ? value : field ? undefined : value?.ligaMxMatchId;
      if (
        (field === 'ligaMxMatchId' && nested) ||
        (officialId != null && !isLigaMxMatchId(officialId))
      ) {
        throw new HttpsError('invalid-argument', 'El ID oficial de Liga MX debe ser un entero mayor que cero.');
      }
    }
    return resource;
  }))];
  if (!resources.length)
    throw new HttpsError('invalid-argument', 'No hay cambios para guardar.');
  resources.forEach(resource => {
    if (!Number.isInteger(expectedRevisions[resource]) || expectedRevisions[resource] < 0) {
      throw new HttpsError('invalid-argument', 'La revisión esperada no es válida.');
    }
  });
  return { updates, expectedRevisions, resources };
}

export const applyAdminUpdates = onCall(
  { region: 'us-central1' },
  async request => {
    if (request.auth?.token.admin !== true)
      throw new HttpsError('permission-denied', 'Se requiere permiso administrativo.');

    const { updates, expectedRevisions, resources } = validateRequest(request.data);
    const { rosterTournament } = request.data;
    if (rosterTournament !== undefined && (
      rosterTournament !== EDITORIAL_TOURNAMENT.id ||
      Object.entries(updates).some(([path, players]) =>
        !/^\/players\/[^/]+$/.test(path) || !Array.isArray(players) || !players.length)
    )) throw new HttpsError('invalid-argument', 'Importación de plantillas no válida.');
    let conflict = null;
    const result = await database.ref().transaction(current => {
      const root =
        current && typeof current === 'object' ? structuredClone(current) : {};
      const revisions =
        root.adminRevisions && typeof root.adminRevisions === 'object'
          ? root.adminRevisions
          : {};
      const actual = Object.fromEntries(
        resources.map(resource => [resource, getRevision(revisions, resource)]),
      );
      const mismatched = resources.filter(
        resource => actual[resource] !== expectedRevisions[resource],
      );
      if (mismatched.length) {
        conflict = {
          ok: false,
          code: 'conflict',
          resources: mismatched,
          revisions: Object.fromEntries(
            mismatched.map(resource => [resource, actual[resource]]),
          ),
          current: Object.fromEntries(
            mismatched.map(resource => [resource, getAtPath(root, `/${resource}`) ?? null]),
          ),
        };
        // La primera ejecución local puede no tener aún el estado remoto. Al
        // devolverlo sin cambios, RTDB reconcilia y reintenta contra el
        // servidor; el último intento determina si se responde conflicto.
        return root;
      }

      conflict = null;
      Object.entries(updates).forEach(([path, value]) =>
        setAtPath(root, path, value),
      );
      resources.forEach(resource =>
        setAtPath(root, `/adminRevisions/${resource}`, actual[resource] + 1),
      );
      if (rosterTournament) {
        for (const resource of resources) {
          const team = resource.slice('players/'.length);
          setAtPath(root, `/adminRevisions/rosterImports/${rosterTournament}/${team}`, Date.now());
        }
      }
      return root;
    });

    if (conflict) return conflict;
    if (!result.committed) {
      throw new HttpsError('aborted', 'No fue posible completar el guardado.');
    }

    return {
      ok: true,
      revisions: Object.fromEntries(
        resources.map(resource => [resource, expectedRevisions[resource] + 1]),
      ),
    };
  },
);
