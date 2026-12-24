import {
  getDatabase,
  get,
  ref,
  onValue,
  type Unsubscribe,
} from 'firebase/database';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { normalizeMatches } from '../utils/matchData.js';
import type { OfficialLineupsResult } from '../utils/officialLineups.js';
import {
  FirebaseUpdates,
  AdminWriteRequest,
  AdminWriteResult,
  Match,
  PlayerTeam,
  Player,
  U23NationalTeamCallups,
} from '../types';

type SimpleCallback<T> = (data: T) => void;
type ErrorCallback = (error: Error) => void;

export type AdminRevisions = {
  [key: string]: number | AdminRevisions;
};

function resourceForPath(path: string): string {
  const [root, key] = path.split('/').filter(Boolean);
  if (!root) throw new Error('La actualización no tiene una ruta válida.');
  return key ? `${root}/${key}` : root;
}

function revisionForResource(
  revisions: AdminRevisions,
  resource: string,
): number {
  const value = resource.split('/').reduce<unknown>((current, segment) => {
    if (!current || typeof current !== 'object') return undefined;
    return (current as Record<string, unknown>)[segment];
  }, revisions);
  return typeof value === 'number' ? value : 0;
}

function buildAdminWriteRequest(
  updates: FirebaseUpdates,
  revisions: AdminRevisions,
): AdminWriteRequest {
  const resources = [...new Set(Object.keys(updates).map(resourceForPath))];
  return {
    updates,
    expectedRevisions: Object.fromEntries(
      resources.map(resource => [resource, revisionForResource(revisions, resource)]),
    ),
  };
}

function snapshotToArray<T>(snapshotData: Record<string, unknown>): T {
  if (!snapshotData) return [] as T;
  if (Array.isArray(snapshotData)) return snapshotData as T;
  if (typeof snapshotData === 'object') return Object.values(snapshotData) as T;
  return [] as T;
}

function snapshotToMap<K extends string, V>(val: unknown): Map<K, V> {
  const map = new Map<K, V>();
  if (!val || typeof val !== 'object') return map;

  for (const [key, value] of Object.entries(val as Record<string, unknown>)) {
    map.set(key as K, value as V);
  }

  return map;
}

function subscribeToFirebasePath<T>(
  path: string,
  callback: SimpleCallback<T>,
  isArray: boolean = true,
  onError?: ErrorCallback,
): Unsubscribe {
  const db = getDatabase();
  const dbRef = ref(db, path);
  const unsubscribe = onValue(
    dbRef,
    snapshot => {
      let data: T;
      if (snapshot.exists()) {
        if (isArray) {
          data = snapshotToArray<T>(snapshot.val());
        } else {
          data = snapshotToMap<string, unknown>(snapshot.val()) as unknown as T;
        }
      } else {
        data = isArray ? ([] as unknown as T) : (new Map() as unknown as T);
      }
      callback(data);
    },
    error => {
      console.error('Firebase subscription error at path:', path, error);
      onError?.(new Error(`No se pudieron leer los datos de ${path}.`));
    },
  );
  return unsubscribe;
}

export function fetchMatches(
  callback: SimpleCallback<Match[]>,
  onError?: ErrorCallback,
): Unsubscribe {
  const db = getDatabase();
  return onValue(ref(db, '/matches'), snapshot => {
    const raw = snapshot.val() as Record<string, Match> | Match[] | null;
    callback(normalizeMatches(raw));
  }, error => {
    console.error('Firebase subscription error at path: /matches', error);
    onError?.(new Error('No se pudieron leer los partidos.'));
  });
}

export function fetchTeams(
  callback: SimpleCallback<string[]>,
  onError?: ErrorCallback,
): Unsubscribe {
  return subscribeToFirebasePath<string[]>('/teams', callback, true, onError);
}

export function fetchStadiums(
  callback: SimpleCallback<string[]>,
  onError?: ErrorCallback,
): Unsubscribe {
  return subscribeToFirebasePath<string[]>('/stadiums', callback, true, onError);
}

export function fetchPlayers(
  callback: SimpleCallback<PlayerTeam>,
  onError?: ErrorCallback,
): Unsubscribe {
  const callbackWrapper = (teamsMap: PlayerTeam) => {
    const orderPosition = ['Portero', 'Defensa', 'Medio', 'Delantero'];
    teamsMap.forEach(players => {
      players.sort((a, b) => {
        const posA = orderPosition.indexOf(a.position);
        const posB = orderPosition.indexOf(b.position);
        if (posA === posB) {
          return a.number - b.number;
        }
        return posA - posB;
      });
    });
    callback(teamsMap);
  };
  return subscribeToFirebasePath<PlayerTeam>(
    '/players',
    callbackWrapper,
    false,
    onError,
  );
}

export function fetchU23NationalTeamCallups(
  callback: SimpleCallback<U23NationalTeamCallups>,
  onError?: ErrorCallback,
): Unsubscribe {
  return subscribeToFirebasePath<U23NationalTeamCallups>(
    '/u23NationalTeamCallups',
    callback,
    false,
    onError,
  );
}

export function fetchAdminRevisions(
  callback: SimpleCallback<AdminRevisions>,
): Unsubscribe {
  return onValue(
    ref(getDatabase(), '/adminRevisions'),
    snapshot => callback((snapshot.val() || {}) as AdminRevisions),
    error => {
      console.error('Firebase subscription error at path: /adminRevisions', error);
      callback({});
    },
  );
}

export async function saveUpdates(
  updates: FirebaseUpdates,
  revisions: AdminRevisions,
  rosterTournament?: string,
): Promise<AdminWriteResult> {
  const write = httpsCallable<AdminWriteRequest, AdminWriteResult>(
    getFunctions(undefined, 'us-central1'),
    'applyAdminUpdates',
  );
  const request = buildAdminWriteRequest(updates, revisions);
  if (rosterTournament) request.rosterTournament = rosterTournament;
  return (await write(request)).data;
}

export async function fetchOfficialLineups(matchId: number): Promise<OfficialLineupsResult> {
  const read = httpsCallable<{ matchId: number }, OfficialLineupsResult>(
    getFunctions(undefined, 'us-central1'),
    'importLigaMxLineups',
    { timeout: 18_000 },
  );
  return (await read({ matchId })).data;
}

interface OfficialPlayerProfile {
  fullName?: string;
  nationality?: string;
  birthDate?: string;
  photo: { mime: string; base64: string } | null;
}

export async function fetchOfficialPlayerProfile(playerId: number) {
  const read = httpsCallable<{ playerId: number }, OfficialPlayerProfile>(
    getFunctions(undefined, 'us-central1'),
    'importLigaMxPlayerProfile',
    { timeout: 18_000 },
  );
  return (await read({ playerId })).data;
}

export interface RosterEntry {
  playerId: number;
  name: string;
  number: number;
  position: string;
}

export async function fetchOfficialRoster(team: string) {
  const read = httpsCallable<{ team: string }, RosterEntry[]>(
    getFunctions(undefined, 'us-central1'),
    'importLigaMxRoster',
    { timeout: 18_000 },
  );
  return (await read({ team })).data;
}

// Leer primero las revisiones para que una edición durante la consulta
// provoque un conflicto en applyAdminUpdates.
export async function readRosterSnapshot() {
  const db = getDatabase();
  const revisions = (await get(ref(db, 'adminRevisions/players'))).val() || {};
  const players = (await get(ref(db, 'players'))).val() || {};
  return {
    revisions: { players: revisions } as AdminRevisions,
    players: snapshotToMap<string, Player[]>(players),
  };
}
