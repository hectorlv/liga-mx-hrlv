import { css, html, LitElement } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { until } from 'lit/directives/until.js';
import { getTeamImage } from '../utils/imageUtils.js';
import type { AdminRevisions } from '../services/firebaseService.js';
import { LOGOS, EDITORIAL_TOURNAMENT } from '../utils/constants.js';
import {
  fetchOfficialPlayerProfile,
  fetchOfficialRoster,
  readRosterSnapshot,
  saveUpdates,
} from '../services/firebaseService.js';
import {
  resolveLegacyPlayerPhoto,
  uploadPlayerImage,
  validatePlayerImageForPreview,
} from '../utils/playerImageUpload.js';
import { comparePlayersByPositionAndNumber } from '../utils/playerOrder.js';
import {
  type Candidate,
  hasOfficialId,
  compareLeague,
  type Change,
  type planRoster,
  readScriptRows,
  validateRoster,
} from '../utils/rosterImport.js';
import type { Player, PlayerTeam } from '../types/index.js';

type Preview = ReturnType<typeof planRoster> & {
  selected: boolean;
};
type Snapshot = Awaited<ReturnType<typeof readRosterSnapshot>>;

@customElement('roster-import')
export class RosterImport extends LitElement {
  static override styles = css`
    :host {
      display: block;
      max-width: 1050px;
      margin: auto;
      padding: 0 14px 60px;
      color: var(--md-sys-color-on-surface, #142f45);
      font: inherit;
    }
    :host([hidden]) {
      display: none;
    }
    * {
      box-sizing: border-box;
    }
    header,
    .tools,
    .summary,
    .club,
    .change,
    footer,
    label,
    .counts {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    header,
    footer,
    .summary {
      justify-content: space-between;
      flex-wrap: wrap;
    }
    header {
      background: #092b47;
      color: white;
      padding: 22px;
      border-radius: 18px 18px 0 0;
    }
    h1 {
      font-size: 1.65rem;
      margin: 4px 0;
    }
    .season {
      font-weight: 700;
      letter-spacing: 0.09em;
      font-size: 0.76rem;
      text-transform: uppercase;
      color: #9ce5c2;
    }
    .counts {
      gap: 22px;
      flex-wrap: wrap;
    }
    .counts strong {
      display: block;
      font-size: 1.4rem;
      font-variant-numeric: tabular-nums;
    }
    small {
      display: block;
      font-size: 0.83rem;
      line-height: 1.5;
    }
    .tools,
    .summary,
    .files,
    footer {
      padding: 14px 18px;
      background: var(--md-sys-color-surface, #fff);
    }
    .tools,
    .change,
    label {
      flex-wrap: wrap;
    }
    .summary,
    .change,
    .club,
    .files {
      border-top: 1px solid var(--md-sys-color-outline-variant, #d9e1ea);
    }
    .summary {
      background: var(--md-sys-color-surface-container, #f2f6fa);
    }
    .club {
      background: var(--md-sys-color-surface, #fff);
      padding: 0 16px;
    }
    details {
      flex: 1;
      min-width: 0;
    }
    summary {
      cursor: pointer;
      min-height: 40px;
      align-content: center;
      font-weight: 600;
    }
    .team {
      display: grid;
      grid-template-columns: minmax(190px, 2fr) 1fr 1.1fr 1.25fr 20px;
      align-items: center;
      gap: 12px;
      padding: 14px 0;
      list-style: none;
    }
    .team::-webkit-details-marker {
      display: none;
    }
    .team::after {
      content: '⌄';
      font-size: 1.2rem;
    }
    details[open] > .team::after {
      transform: rotate(180deg);
    }
    .team small,
    .change small {
      font-weight: 400;
      color: var(--md-sys-color-on-surface-variant, #40536a);
    }
    .name {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .logo {
      width: 34px;
      height: 34px;
      object-fit: contain;
    }
    .notice {
      grid-column: 1/-1;
      color: var(--md-sys-color-on-surface, #142f45);
      font-size: 0.87rem;
    }
    .change {
      padding: 14px 0;
      overflow-wrap: anywhere;
    }
    .person {
      flex: 1 1 170px;
    }
    .photo {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      object-fit: cover;
    }
    .roster-player {
      text-align: left;
      flex-wrap: nowrap;
    }
    .portrait {
      flex: 0 0 60px;
      height: 60px;
      border-radius: 50%;
      background: #e4edf4;
      display: grid;
      place-items: center;
      font-size: 1rem;
      font-weight: 700;
      color: #244765;
    }
    .portrait img {
      width: 60px;
      height: 60px;
      border-radius: inherit;
      object-fit: cover;
      object-position: center top;
    }
    .tag {
      border-radius: 8px;
      background: #daf5e6;
      color: #09532f;
      font-weight: 700;
      font-size: 0.8rem;
      padding: 6px 9px;
    }
    .warning {
      background: #ffefcb;
      color: #623f07;
      padding: 10px;
      border-radius: 8px;
    }
    input[type='checkbox'] {
      width: 20px;
      height: 20px;
      accent-color: #006736;
      flex: none;
    }
    input[type='file'] {
      max-width: 100%;
      min-width: 0;
    }
    button,
    label {
      min-height: 42px;
      cursor: pointer;
    }
    button {
      font: inherit;
      font-weight: 600;
      padding: 8px 16px;
      border: 1px solid currentColor;
      border-radius: 24px;
      background: transparent;
      color: inherit;
    }
    button.primary {
      background: #006736;
      color: white;
      border-color: transparent;
    }
    button:disabled {
      opacity: 0.55;
      cursor: default;
    }
    button:focus-visible,
    summary:focus-visible,
    input:focus-visible {
      outline: 3px solid #1876c7;
      outline-offset: 2px;
    }
    footer {
      position: sticky;
      bottom: 0;
      box-shadow: 0 -3px 15px #06213d18;
    }
    progress {
      width: 100%;
      accent-color: #006736;
    }
    @media (max-width: 720px) {
      :host {
        padding: 0 6px 50px;
      }
      .club {
        padding: 0 9px;
        gap: 6px;
      }
      .team {
        grid-template-columns: 1fr 1fr 20px;
        gap: 6px;
        font-size: 0.9rem;
      }
      .name {
        grid-column: 1/3;
      }
      .team::after {
        grid-area: 1/3;
      }
      .date {
        grid-column: 1/-1;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .team small {
        font-size: 0.77rem;
      }
      .counts {
        gap: 14px;
      }
      header,
      .summary,
      .tools,
      footer {
        padding: 12px;
      }
    }
  `;

  @property({ attribute: false }) players: PlayerTeam = new Map();
  @property({ attribute: false }) revisions: AdminRevisions = {};
  @property({ type: Boolean, reflect: true }) active = false;
  @state() private previews = new Map<string, Preview>();
  private rows = new Map<string, Candidate[]>();
  private errors = new Map<string, string>();
  private uploads = new Map<Candidate, string>();
  @state() private busy: 'reading' | 'saving' | null = null;
  @state() private status = '';
  private run = 0;
  private snapshot?: Snapshot;
  private urls = new Map<Candidate, string>();

  private expanded = new Set<string>();
  private legacyPhotos = new Map<string, Promise<string>>();
  private unavailablePhotos = new Set<string>();

  private reset() {
    this.run++;
    this.renderRoot
      .querySelectorAll<HTMLInputElement>('input[type=file]')
      .forEach(input => {
        input.value = '';
      });
    this.urls.forEach(url => URL.revokeObjectURL(url));
    this.urls.clear();
    this.previews = new Map();
    this.rows.clear();
    this.errors.clear();
    this.uploads.clear();
    this.active = false;
    this.snapshot = undefined;
    this.status = '';
    this.busy = null;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.reset();
  }

  private async profile(row: Candidate) {
    try {
      const data = await fetchOfficialPlayerProfile(row.playerId);
      row.fullName = data.fullName;
      row.nationality = data.nationality;
      row.birthDate = data.birthDate?.split('-').reverse().join('/');
      if (data.photo) {
        const bytes = Uint8Array.from(atob(data.photo.base64), char =>
          char.charCodeAt(0),
        );
        row.photo = new Blob([bytes], { type: data.photo.mime });
      }
    } catch {
      // El resumen y cada ficha indican los datos pendientes.
    }
  }

  private reviewFiles() {
    const inputs =
      this.renderRoot.querySelectorAll<HTMLInputElement>('input[type=file]');
    const files = Array.from(inputs).flatMap(input =>
      Array.from(input.files ?? []),
    );
    void this.review(files);
  }

  private async review(files?: File[]) {
    if (this.busy) return;
    this.reset();
    const run = this.run;
    this.active = true;
    this.busy = 'reading';
    this.status = 'Preparando consulta…';
    try {
      const json = files?.find(file => file.name === 'players.json');
      if (files && !json)
        throw new Error('Selecciona players.json junto con las imágenes.');
      const data = json ? JSON.parse(await json.text()) : undefined;
      if (json && (!data || typeof data !== 'object' || Array.isArray(data)))
        throw new Error('El formato de players.json no es válido.');
      const images = new Map(files?.map(file => [file.name, file]));
      if (run !== this.run) return;
      for (const [index, { equipo: team }] of LOGOS.entries()) {
        const key = team.replaceAll('.', '');
        const progress = `${index + 1}/${LOGOS.length} · ${team}`;
        this.status = progress;
        try {
          const rows: Candidate[] = data
            ? readScriptRows(data, team, images)
            : await fetchOfficialRoster(team);
          if (run !== this.run) return;
          validateRoster(rows);
          if (!rows.length) this.errors.set(key, 'Sin jugadores disponibles');
          for (const [i, row] of rows.entries()) {
            if (!hasOfficialId(row)) continue;
            this.status = `${progress} · Ficha ${i + 1} de ${rows.length}`;
            if (!data) await this.profile(row);
            if (run !== this.run) return;
            if (row.photo) {
              try {
                await validatePlayerImageForPreview(row.photo);
              } catch {
                row.photo = undefined;
              }
              if (run !== this.run) return;
              if (row.photo) this.urls.set(row, URL.createObjectURL(row.photo));
            }
          }
          this.rows.set(key, rows);
        } catch (error) {
          if (run !== this.run) return;
          this.errors.set(
            key,
            error instanceof Error
              ? error.message
              : 'No se pudo consultar el equipo.',
          );
        }
      }
      const snapshot = await readRosterSnapshot();
      if (run !== this.run) return;
      this.compare(snapshot);
      this.status = [...this.previews.values()].some(
        plan => plan.additions.length,
      )
        ? 'Revisa las coincidencias y selecciona los equipos que quieras guardar.'
        : 'Sin cambios para guardar. Revisa el resultado de cada club.';
    } catch (error) {
      if (run === this.run)
        this.status =
          error instanceof Error
            ? error.message
            : 'No se pudo preparar la importación.';
    } finally {
      if (run === this.run) this.busy = null;
    }
  }

  private compare(snapshot: Snapshot) {
    this.snapshot = snapshot;
    this.previews = new Map(
      [...compareLeague(snapshot.players, this.rows)].map(([key, plan]) => [
        key,
        { ...plan, selected: false },
      ]),
    );
  }

  private get available() {
    return [...this.previews].filter(([, plan]) =>
      plan.additions.some(change => change.confirmed),
    );
  }

  private async save() {
    const selected = this.available.filter(([, plan]) => plan.selected);
    if (!this.snapshot || this.busy || !selected.length) return;
    const run = this.run;
    this.busy = 'saving';
    try {
      const latest = await readRosterSnapshot();
      if (run !== this.run) return;
      if (
        JSON.stringify([...this.snapshot.players]) !==
          JSON.stringify([...latest.players]) ||
        JSON.stringify(this.snapshot.revisions) !==
          JSON.stringify(latest.revisions)
      ) {
        this.compare(latest);
        this.status =
          'Las plantillas cambiaron. Revisa de nuevo las coincidencias y selecciona los equipos.';
        return;
      }
      const updates: Record<string, Player[]> = {};
      for (const [key, plan] of selected) {
        const current = this.snapshot.players.get(key) ?? [];
        const players = [...current];
        for (const change of plan.additions) {
          if (!change.confirmed) continue;
          const { row, original } = change;
          const player = { ...change.player };
          this.status = `Preparando ${key} · ${player.name}…`;
          if (row.photo && !player.imgSrc) {
            player.imgSrc =
              this.uploads.get(row) ??
              (await uploadPlayerImage(
                row.photo,
                key,
                player.number,
                this.uploads.size === 0,
              ));
            if (run !== this.run) return;
            this.uploads.set(row, player.imgSrc);
          }
          if (original) players[current.indexOf(original)] = player;
          else players.push(player);
        }
        updates[`/players/${key}`] = players.sort(
          comparePlayersByPositionAndNumber,
        );
      }
      this.status = 'Guardando plantillas…';
      const result = await saveUpdates(
        updates,
        this.snapshot.revisions,
        EDITORIAL_TOURNAMENT.id,
      );
      if (run !== this.run) return;
      if (!result.ok) {
        const fresh = await readRosterSnapshot();
        if (run !== this.run) return;
        this.compare(fresh);
        this.status =
          'Hay cambios simultáneos. Revisa de nuevo las plantillas antes de guardar.';
        return;
      }
      this.reset();
      this.status = `Plantillas guardadas · ${selected.length} de ${LOGOS.length} equipos.`;
    } catch {
      if (run === this.run)
        this.status =
          'No se pudo confirmar el guardado. Revisa tu conexión y vuelve a intentarlo.';
    } finally {
      if (run === this.run) this.busy = null;
    }
  }

  private person(player: Player | Candidate, label?: string) {
    return html`<div class="person">
      ${label ? html`<small>${label}</small>` : null}
      <strong>#${player.number} · ${player.name}</strong>
      <small
        >${player.position} · ${player.fullName || 'Sin nombre completo'}</small
      >
      <small
        >${player.birthDate || 'Sin fecha'} ·
        ${player.nationality || 'Sin nacionalidad'}</small
      >
    </div>`;
  }

  private renderChange(change: Change, plan: Preview) {
    const { row, player, original, action } = change;
    const link = action === 'Vincular';
    return html`<div class="change">
      <span class="tag">${action}</span>
      ${link && original ? this.person(original, 'Registro local') : null}
      ${this.person(link ? row : player, `Liga MX · ID ${row.playerId}`)}
      ${
        row.photo && !player.imgSrc
          ? html`<img
              class="photo"
              src=${this.urls.get(row)!}
              alt="Foto nueva"
              loading="lazy"
            />`
          : html`<small
              >${player.imgSrc ? 'Foto conservada' : 'Sin foto'}</small
            >`
      }
      ${
        link
          ? html`<label
              ><input
                type="checkbox"
                .checked=${change.confirmed}
                ?disabled=${!!this.busy}
                aria-label=${`Vincular a ${row.name} con ${original?.name}`}
                @change=${(e: Event) => {
                  change.confirmed = (e.target as HTMLInputElement).checked;
                  if (!plan.additions.some(c => c.confirmed))
                    plan.selected = false;
                  this.requestUpdate();
                }}
              />
              Vincular jugador</label
            >`
          : null
      }
    </div>`;
  }

  private timestamp(key: string) {
    const imports = this.revisions.rosterImports;
    const dates =
      typeof imports === 'object'
        ? imports[EDITORIAL_TOURNAMENT.id]
        : undefined;
    const date = typeof dates === 'object' ? dates[key] : undefined;
    return typeof date === 'number'
      ? new Date(date).toLocaleDateString('es-MX', {
          timeZone: 'America/Mexico_City',
        })
      : 'Nunca';
  }

  private portrait(player: Player) {
    const source = player.imgSrc;
    const initials = player.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(word => word[0])
      .join('')
      .toUpperCase();
    const fallback = html`<span role="img" aria-label="Foto no disponible"
      >${initials}</span
    >`;
    if (!source || this.unavailablePhotos.has(source)) return fallback;

    const image = (url: string) =>
      html`<img
        src=${url}
        alt=${`Foto de ${player.name}`}
        loading="lazy"
        decoding="async"
        @error=${() => {
          this.unavailablePhotos.add(source);
          this.requestUpdate();
        }}
      />`;
    if (!source.includes('cldrsrcs.apilmx')) return image(source);
    let resolved = this.legacyPhotos.get(source);
    if (!resolved) {
      resolved = resolveLegacyPlayerPhoto(source);
      this.legacyPhotos.set(source, resolved);
    }
    return until(resolved.then(image), fallback);
  }

  private team(team: string) {
    const key = team.replaceAll('.', '');
    const players = (this.players.get(key) ?? []).filter(p => !p.historical);
    const photos = players.filter(p => p.imgSrc).length;
    const plan = this.previews.get(key);
    const changes = plan?.additions.filter(c => c.confirmed).length ?? 0;
    const pending = (plan?.additions.length ?? 0) - changes;
    const message =
      this.errors.get(key) ||
      (plan
        ? `${changes} cambios · ${pending} por vincular · ${plan.skipped.length} omitidos · ${plan.missing.length} posibles bajas`
        : '');
    return html`<section class="club">
      ${
        plan
          ? html`<input
              type="checkbox"
              aria-label=${team}
              .checked=${plan.selected}
              ?disabled=${!!this.busy || !changes}
              @change=${(e: Event) => {
                plan.selected = (e.target as HTMLInputElement).checked;
                this.requestUpdate();
              }}
            />`
          : null
      }
      <details
        @toggle=${(event: Event) => {
          if ((event.currentTarget as HTMLDetailsElement).open)
            this.expanded.add(key);
          else this.expanded.delete(key);
          this.requestUpdate();
        }}
      >
        <summary class="team">
          <span class="name">${getTeamImage(team)}${team}</span>
          <span>${players.length}<small>Jugadores</small></span>
          <span>${photos}/${players.length}<small>Fotos</small></span>
          <span class="date"
            >${this.timestamp(key)}<small>Última importación</small></span
          >
          ${message ? html`<span class="notice">${message}</span>` : null}
        </summary>
        ${plan?.additions.map(change => this.renderChange(change, plan))}
        ${pending ? html`<p>Solo se vincularán las coincidencias marcadas. El registro local conservará su dorsal y estadísticas.</p>` : null}
        ${plan?.skipped.length ? html`<p class="warning">Omitidos por conflicto o falta de ID · ${plan.skipped.map(p => `#${p.number} ${p.name}`).join(', ')}</p>` : null}
        ${plan?.missing.length ? html`<p class="warning">Posibles bajas · ${plan.missing.map(p => `#${p.number} ${p.name}`).join(', ')}. Se conservarán en la plantilla.</p>` : null}
        <h3>Plantilla actual</h3>
        ${
          this.expanded.has(key)
            ? players.length
              ? players.map(
                  player => html`
                    <div class="change roster-player">
                      <div class="portrait">${this.portrait(player)}</div>
                      ${this.person(player)}
                    </div>
                  `,
                )
              : html`<p>Sin jugadores registrados.</p>`
            : null
        }
      </details>
    </section>`;
  }

  override render() {
    const available = this.available;
    const count = available.filter(([, p]) => p.selected).length;
    const current = LOGOS.flatMap(
      ({ equipo }) => this.players.get(equipo.replaceAll('.', '')) ?? [],
    ).filter(p => !p.historical);
    return html`
      <header>
        <div>
          <div class="season">${EDITORIAL_TOURNAMENT.label}</div>
          <h1>Plantillas</h1>
        </div>
        <div class="counts">
          <span><strong>${LOGOS.length}</strong><small>Equipos</small></span>
          <span
            ><strong>${current.length}</strong><small>Jugadores</small></span
          >
          <span
            ><strong>${current.filter(p => !p.imgSrc).length}</strong
            ><small>Fotos pendientes</small></span
          >
        </div>
      </header>
      <div class="tools">
        <button
          class="primary"
          ?disabled=${!!this.busy || this.previews.size > 0}
          @click=${() => this.review()}
        >
          Consultar Liga MX
        </button>
        ${this.active ? html`<button ?disabled=${this.busy === 'saving'} @click=${this.reset}>${this.busy === 'reading' ? 'Cancelar consulta' : 'Descartar revisión'}</button>` : null}
        <small
          >Puedes navegar por la aplicación. Si recargas o cierras esta pestaña,
          perderás la revisión pendiente.</small
        >
      </div>
      <details class="files">
        <summary>Usar archivos de los scripts</summary>
        <label
          >Plantillas
          <input type="file" accept=".json" ?disabled=${!!this.busy}
        /></label>
        <label
          >Fotos
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            ?disabled=${!!this.busy}
        /></label>
        <button
          ?disabled=${!!this.busy || this.previews.size > 0}
          @click=${this.reviewFiles}
        >
          Revisar archivos
        </button>
        <p>
          Elige players.json del torneo actual. Puedes añadir las fotografías de
          assets/images.
        </p>
      </details>
      <div class="summary">
        <span role="status"
          >${this.status || 'Consulta los 18 equipos para revisar altas, fotos y posibles bajas.'}</span
        >
        ${this.busy === 'reading' ? html`<progress aria-label="Equipos consultados" max=${LOGOS.length} value=${new Set([...this.rows.keys(), ...this.errors.keys()]).size}></progress>` : null}
      </div>
      ${LOGOS.map(({ equipo }) => this.team(equipo))}
      ${
        this.previews.size
          ? html`<footer>
              <label
                ><input
                  type="checkbox"
                  ?disabled=${!!this.busy || !available.length}
                  .checked=${count > 0 && count === available.length}
                  .indeterminate=${count > 0 && count < available.length}
                  @change=${() => {
                    available.forEach(([, p]) => {
                      p.selected = count !== available.length;
                    });
                    this.requestUpdate();
                  }}
                />
                Seleccionar todos los equipos con cambios</label
              >
              <button
                class="primary"
                ?disabled=${!!this.busy || !count}
                @click=${this.save}
              >
                Guardar equipos (${count})
              </button>
            </footer>`
          : null
      }
    `;
  }
}
