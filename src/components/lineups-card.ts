import { MdCheckbox } from '@material/web/checkbox/checkbox';
import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import '../components/player-info.js';
import '../components/player-registration-dialog.js';
import type {
  PlayerCreatedDetail,
  PlayerRegistrationDialog,
} from '../components/player-registration-dialog.js';
import { FirebaseUpdates, Match, Player, TeamSide } from '../types';
import { dispatchEventMatchUpdated } from '../utils/functionUtils';
import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/icon/icon.js';
import { MdDialog } from '@material/web/dialog/dialog.js';

import { comparePlayersByPositionAndNumber } from '../utils/playerOrder.js';
import {
  buildImportedLineup,
  isLigaMxMatchId,
  lineupSides,
  officialReportUrl,
  parseOfficialLineups,
  playerIdentity,
  reconcileOfficialLineups,
  uniqueJerseys,
  type OfficialLineupPlayer,
  type OfficialLineups,
} from '../utils/officialLineups.js';

const importIssues = {
  missing: 'Jugador sin registrar',
  conflict: 'El dorsal y el nombre no coinciden con el plantel',
  ambiguous: 'Coincidencia ambigua o dorsal repetido',
};

@customElement('lineups-card')
export class LineupsCard extends LitElement {
  static override readonly styles = [
    css`
      :host {
        display: block;
        width: 100%;
        box-sizing: border-box;
        --card-bg: var(--md-sys-color-surface);
        --header-bg: var(--md-sys-color-surface-container);
        --selected-bg: var(--md-sys-color-primary-container);
        --selected-text: var(--md-sys-color-on-primary-container);
      }

      /* LA TARJETA PRINCIPAL */
      .card {
        background: var(--card-bg);
        border-radius: 16px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
        border: 1px solid var(--md-sys-color-outline-variant);
        overflow: hidden;
        display: flex;
        flex-direction: column;
      }

      /* HEADER DE LA TARJETA */
      .section-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 16px 20px;
        background: var(--header-bg);
        border-bottom: 1px solid var(--md-sys-color-outline-variant);
      }

      .section-header h3 {
        margin: 0;
        font-size: 1.25rem;
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--md-sys-color-on-surface);
      }

      .lineup-collapsed-hint {
        padding: 24px;
        margin: 0;
        text-align: center;
        color: var(--md-sys-color-on-surface-variant);
        font-style: italic;
      }

      /* CONTENEDOR DE EQUIPOS (Grid de 2 columnas) */
      .lineup {
        display: grid;
        grid-template-columns: 1fr;
        gap: 0;
      }

      @media (min-width: 600px) {
        .lineup {
          grid-template-columns: 1fr 1fr;
        }
        /* Línea divisoria entre los dos equipos */
        .team-column:first-child {
          border-right: 1px solid var(--md-sys-color-outline-variant);
        }
      }

      .team-column {
        display: flex;
        flex-direction: column;
        max-height: 500px; /* Limita la altura y agrega scroll interno */
        overflow-y: auto;
      }

      /* HEADER DE CADA EQUIPO (Pegajoso al hacer scroll) */
      .lineup-header {
        position: sticky;
        top: 0;
        background: var(--header-bg);
        z-index: 2;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 16px;
        border-bottom: 1px solid var(--md-sys-color-outline-variant);
      }

      .lineup-header h4 {
        margin: 0;
        font-size: 1rem;
        color: var(--md-sys-color-on-surface);
      }

      .lineup-count,
      .lineup-save-status {
        color: var(--md-sys-color-on-surface-variant);
        font-size: 0.82rem;
      }

      .lineup-limit-error {
        color: var(--md-sys-color-error);
        margin: 0 auto 0 0;
        font-size: 0.9rem;
      }

      /* FILA DE JUGADOR */
      .player-row {
        display: flex;
        align-items: center;
        padding: 8px 16px;
        gap: 12px;
        cursor: pointer;
        border-bottom: 1px solid var(--md-sys-color-outline-variant);
        transition: background 0.2s;
      }

      .player-row:hover {
        background: rgba(0, 0, 0, 0.02);
      }

      /* Estado Seleccionado (Titular) */
      .player-row.selected {
        background: var(--selected-bg);
        border-left: 4px solid var(--md-sys-color-primary);
        padding-left: 12px; /* Compensamos el borde */
      }

      .player-row md-checkbox {
        flex-shrink: 0;
      }

      /* Envolvemos el player-info para que no se rompa */
      .player-info-wrapper {
        flex: 1;
        min-width: 0;
        pointer-events: none; /* Para que el click pase al div padre */
      }

      /* BOTÓN DE GUARDAR FLOTANTE / FOOTER */
      .card-footer {
        padding: 16px 20px;
        background: var(--card-bg);
        border-top: 1px solid var(--md-sys-color-outline-variant);
        display: flex;
        justify-content: flex-end;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px 12px;
      }

      .import-panel {
        padding: 14px 16px;
        background: var(--header-bg);
        border-bottom: 1px solid var(--md-sys-color-outline-variant);
      }

      .import-panel p {
        margin: 0;
      }

      .import-panel p + p {
        margin-top: 8px;
      }

      .import-list {
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .import-role {
        margin: 12px 16px 4px;
        font-size: 0.9rem;
        color: var(--md-sys-color-on-surface-variant);
      }

      .import-row {
        display: grid;
        grid-template-columns: 3ch minmax(0, 1fr);
        align-items: baseline;
        gap: 4px 12px;
        padding: 8px 16px;
        border-bottom: 1px solid var(--md-sys-color-outline-variant);
      }

      .import-number {
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant);
      }

      .import-resolution {
        grid-column: 2;
        display: grid;
        gap: 6px;
        font-size: 0.85rem;
        color: var(--md-sys-color-on-surface-variant);
      }

      .import-resolution label {
        display: grid;
        gap: 4px;
      }

      .import-resolution select {
        max-width: 100%;
        padding: 6px;
        border-radius: 6px;
        color: var(--md-sys-color-on-surface);
        background: var(--card-bg);
        border: 1px solid var(--md-sys-color-outline);
      }

      .import-resolution md-outlined-button {
        justify-self: start;
      }

      .import-file {
        display: grid;
        gap: 6px;
      }

      #dialogImport a {
        color: var(--md-sys-color-primary);
      }
    `,
  ];

  @property({ type: Object }) match!: Match;
  @property({ type: Array }) localPlayers: Player[] = [];
  @property({ type: Array }) visitorPlayers: Player[] = [];
  @property({ type: Boolean }) isAdmin = false;

  @query('#dialogLineups') dialogLineups!: MdDialog;
  @state() private addPlayerSide: TeamSide | null = null;
  @state() private lineupsCollapsed = false;
  @state() private lastMatchId: number | null = null;
  @state() private lineupSaveState: 'idle' | 'saving' | 'error' | 'conflict' =
    'idle';
  @state() private lineupSaveMessage = '';
  @state() private lineupError = '';
  @query('#dialogImport') private importDialog?: MdDialog;
  @query('player-registration-dialog') private registrationDialog?: PlayerRegistrationDialog;
  @state() private importedLineups: OfficialLineups | null = null;
  @state() private importChoices = new Map<OfficialLineupPlayer, string>();
  @state() private importError = '';
  @state() private importing = false;
  @state() private importingPlayer: OfficialLineupPlayer | null = null;
  private importBase = '';

  override render() {
    if (!this.match) return html``;

    const { lineupLocal, lineupVisitor, local, visitante } = this.match;
    const lineupsLabel = this.lineupsCollapsed
      ? 'Ver alineaciones'
      : 'Ocultar alineaciones';
    const lineupsIcon = this.lineupsCollapsed ? 'visibility' : 'visibility_off';
    const localCount = (lineupLocal || []).filter(player => player.titular).length;
    const visitorCount = (lineupVisitor || []).filter(player => player.titular).length;

    if (!this.isAdmin) {
      return this._renderReadOnlyLineups();
    }

    const reportUrl = officialReportUrl(this.match);
    const importReady = reportUrl !== null;
    const draft = this.importedLineups;
    const draftReady = draft ? this._reviewedLineups(draft) : null;
    const stale = Boolean(draft && this._publishedLineups() !== this.importBase);
    const canSave = !stale && (draftReady ? draftReady.complete : this._lineupsReady());

    return html`
      <div class="card">
        <div class="section-header">
          <h3><md-icon>group</md-icon> Alineaciones</h3>
          ${
            !draft && this._lineupsReady()
              ? html`
                  <md-outlined-button
                    @click=${this._toggleLineups}
                    title="${lineupsLabel}"
                  >
                    <md-icon slot="icon">${lineupsIcon}</md-icon>
                    ${lineupsLabel}
                  </md-outlined-button>
                `
              : null
          }
        </div>

        ${
          draft && draftReady
            ? this._renderImportReview(draftReady, stale)
            : this.lineupsCollapsed
            ? html`
                <p class="lineup-collapsed-hint">
                  Las alineaciones iniciales están guardadas y listas.<br />
                  Usa el botón de arriba si necesitas hacer cambios.
                </p>
              `
            : html`
                <div class="lineup">
                  <div class="team-column">
                    <div class="lineup-header">
                      <h4>${local} (Local)</h4>
                      <span class="lineup-count">Titulares: ${localCount}/11</span>
                      <md-icon-button
                        @click=${() => this._openAddPlayerDialog('local')}
                        title="Agregar jugador"
                      >
                        <md-icon>person_add</md-icon>
                      </md-icon-button>
                    </div>

                    ${this._sortPlayersByPositionAndNumber(this.localPlayers)
                      .filter(player => !player.historical)
                      .map(player => {
                        const isTitular = lineupLocal?.some(
                          p => p.number === player.number && p.titular,
                        );
                        return html`
                          <div
                            class="player-row ${isTitular ? 'selected' : ''}"
                            role="button"
                            tabindex="0"
                            @click=${(e: Event) =>
                              this._toggleRow(e, 'local', player.number)}
                          >
                            <md-checkbox
                              id="lineupLocal-${player.number}"
                              .checked=${isTitular}
                              @change=${(e: Event) =>
                                this._onLineupChange(e, 'local', player.number)}
                              @click=${(e: Event) => e.stopPropagation()}
                            ></md-checkbox>
                            <div class="player-info-wrapper">
                              <player-info .player=${player}></player-info>
                            </div>
                          </div>
                        `;
                      })}
                  </div>

                  <div class="team-column">
                    <div class="lineup-header">
                      <h4>${visitante} (Visitante)</h4>
                      <span class="lineup-count">Titulares: ${visitorCount}/11</span>
                      <md-icon-button
                        @click=${() => this._openAddPlayerDialog('visitor')}
                        title="Agregar jugador"
                      >
                        <md-icon>person_add</md-icon>
                      </md-icon-button>
                    </div>

                    ${this._sortPlayersByPositionAndNumber(this.visitorPlayers)
                      .filter(player => !player.historical)
                      .map(player => {
                        const isTitular = lineupVisitor?.some(
                          p => p.number === player.number && p.titular,
                        );
                        return html`
                          <div
                            class="player-row ${isTitular ? 'selected' : ''}"
                            role="button"
                            tabindex="0"
                            @click=${(e: Event) =>
                              this._toggleRow(e, 'visitor', player.number)}
                          >
                            <md-checkbox
                              id="lineupVisitor-${player.number}"
                              .checked=${isTitular}
                              @change=${(e: Event) =>
                                this._onLineupChange(
                                  e,
                                  'visitor',
                                  player.number,
                                )}
                              @click=${(e: Event) => e.stopPropagation()}
                            ></md-checkbox>
                            <div class="player-info-wrapper">
                              <player-info .player=${player}></player-info>
                            </div>
                          </div>
                        `;
                      })}
                  </div>
                </div>
              `
        }
        <div class="card-footer">
          ${this.lineupError
            ? html`<p class="lineup-limit-error" role="alert">${this.lineupError}</p>`
            : this.lineupSaveMessage
              ? html`<p class="lineup-save-status" role="status">${this.lineupSaveMessage}</p>`
              : null}
          ${draft
            ? html`<md-outlined-button
                ?disabled=${this.lineupSaveState === 'saving' || this.addPlayerSide !== null}
                @click=${this._cancelImport}
              >Cancelar importación</md-outlined-button>`
            : html`
                ${!importReady
                  ? html`<span id="missing-official-id" class="lineup-save-status">
                      ${isLigaMxMatchId(this.match.ligaMxMatchId)
                        ? 'Falta el ID oficial de uno de los equipos.'
                        : 'Agrega el ID oficial de Liga MX al editar el partido.'}
                    </span>`
                  : null}
                <md-outlined-button
                  ?disabled=${!importReady || this.lineupSaveState === 'saving'}
                  aria-describedby=${importReady ? '' : 'missing-official-id'}
                  @click=${this._openImport}
                ><md-icon slot="icon">file_upload</md-icon>Importar alineaciones</md-outlined-button>
              `}
          <md-filled-button
            ?disabled=${(this.lineupsCollapsed && !draft) || !canSave || this.lineupSaveState === 'saving' || this.addPlayerSide !== null}
            @click=${this.updateLineups}
          >
            <md-icon slot="icon">save</md-icon>
            ${this.lineupSaveState === 'saving' ? 'Guardando…' : 'Guardar Alineaciones'}
          </md-filled-button>
        </div>
      </div>

      ${importReady ? this._renderImportDialog(reportUrl) : null}

      <md-dialog id="dialogLineups" type="alert">
        <div slot="headline">Alineaciones Guardadas</div>
        <div slot="content">
          Las alineaciones han sido actualizadas correctamente.
        </div>
        <div slot="actions">
          <md-filled-button @click=${() => this.dialogLineups.close()}
            >OK</md-filled-button
          >
        </div>
      </md-dialog>

      <player-registration-dialog
        .match=${this.match}
        .side=${this.addPlayerSide}
        .players=${
          this.addPlayerSide === 'local'
            ? this.localPlayers
            : this.visitorPlayers
        }
        .isAdmin=${this.isAdmin}
        .additionalUpdates=${draft || this.importingPlayer ? {} : this._pendingLineupUpdates()}
        @player-created=${this._onPlayerCreated}
        @player-registration-dialog-closed=${this._closePlayerRegistrationDialog}
      ></player-registration-dialog>
    `;
  }

  // --- LÓGICA DE COMPONENTE ---

  private _renderReadOnlyLineups() {
    const { lineupLocal, lineupVisitor, local, visitante } = this.match;
    const localStarters = this._playersFromLineup(
      this.localPlayers,
      lineupLocal || [],
    );
    const visitorStarters = this._playersFromLineup(
      this.visitorPlayers,
      lineupVisitor || [],
    );

    return html`
      <div class="card">
        <div class="section-header">
          <h3><md-icon>group</md-icon> Alineaciones</h3>
        </div>

        ${
          localStarters.length === 0 && visitorStarters.length === 0
            ? html`
                <p class="lineup-collapsed-hint">
                  Aún no hay alineaciones registradas.
                </p>
              `
            : html`
                <div class="lineup">
                  <div class="team-column">
                    <div class="lineup-header">
                      <h4>${local} (Local)</h4>
                    </div>
                    ${localStarters.map(
                      player => html`
                        <div class="player-row selected">
                          <div class="player-info-wrapper">
                            <player-info .player=${player}></player-info>
                          </div>
                        </div>
                      `,
                    )}
                  </div>

                  <div class="team-column">
                    <div class="lineup-header">
                      <h4>${visitante} (Visitante)</h4>
                    </div>
                    ${visitorStarters.map(
                      player => html`
                        <div class="player-row selected">
                          <div class="player-info-wrapper">
                            <player-info .player=${player}></player-info>
                          </div>
                        </div>
                      `,
                    )}
                  </div>
                </div>
              `
        }
      </div>
    `;
  }

  private _playersFromLineup(players: Player[], lineup: Match['lineupLocal']) {
    return this._sortPlayersByPositionAndNumber(
      lineup
        .filter(playerGame => playerGame.titular)
        .map(playerGame =>
          players.find(player => player.number === playerGame.number),
        )
        .filter((player): player is Player => Boolean(player)),
    );
  }

  private _sortPlayersByPositionAndNumber(players: Player[]) {
    return [...players].sort(comparePlayersByPositionAndNumber);
  }

  override willUpdate(changedProps: Map<string, unknown>) {
    if (!this.isAdmin && changedProps.has('isAdmin')) {
      if (this.importingPlayer) this.registrationDialog?.close();
      this._closePlayerRegistrationDialog();
      this._cancelImport();
    }
    if (!changedProps.has('match') || !this.match) return;
    const previous = changedProps.get('match') as Match | undefined;
    const currentId = this.match.idMatch ?? null;
    if (
      previous && (
        previous.idMatch !== currentId ||
        previous.ligaMxMatchId !== this.match.ligaMxMatchId ||
        previous.local !== this.match.local ||
        previous.visitante !== this.match.visitante
      )
    ) {
      this.importDialog?.close();
      if (this.importingPlayer) {
        this.registrationDialog?.close();
        this._closePlayerRegistrationDialog();
      }
      this._cancelImport();
    }
    if (currentId !== this.lastMatchId) {
      this.lastMatchId = currentId;
      this.lineupsCollapsed = this._lineupsReady();
      this.addPlayerSide = null;
    }
  }

  private _renderImportDialog(reportUrl: string) {
    return html`
      <md-dialog id="dialogImport" type="modal">
        <div slot="headline">Importar alineaciones</div>
        <div slot="content">
          <p>
            Abre el <a href=${reportUrl} target="_blank" rel="noopener noreferrer">informe oficial de Liga MX</a>
            y guarda la página como HTML. Carga el archivo aquí para revisar el borrador de ambos equipos.
          </p>
          <label class="import-file">
            Archivo HTML del informe
            <input type="file" accept=".html,.htm,text/html" @change=${this._readImport} ?disabled=${this.importing} />
          </label>
          ${this.importError ? html`<p class="lineup-limit-error" role="alert">${this.importError}</p>` : null}
        </div>
        <div slot="actions">
          <md-outlined-button @click=${() => this.importDialog?.close()}>Cancelar</md-outlined-button>
        </div>
      </md-dialog>
    `;
  }

  private _openImport() {
    if (!this.isAdmin || this.importing || !officialReportUrl(this.match)) return;
    this.importError = '';
    this.importDialog?.show();
  }

  private async _readImport(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const current = this.match;
    if (!this.isAdmin || !file || this.importing || !officialReportUrl(current)) return;

    this.importing = true;
    this.importError = '';
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('El archivo debe pesar como máximo 5 MB.');
      const source = await file.text();
      if (!this.isAdmin || !this.importDialog?.open || current !== this.match) return;
      this.importedLineups = parseOfficialLineups(source, current);
      this.importBase = this._publishedLineups();
      this.lineupError = '';
      this.lineupSaveMessage = '';
      this.importDialog.close();
    } catch (error) {
      this.importError = error instanceof Error ? error.message : 'No se pudo leer el archivo.';
    } finally {
      this.importing = false;
    }
  }

  private _cancelImport() {
    this.importedLineups = null;
    this.importChoices = new Map();
    this.importBase = '';
    this.lineupError = '';
    this.lineupSaveMessage = '';
  }

  private _publishedLineups() {
    return JSON.stringify([this.match.lineupLocal || [], this.match.lineupVisitor || []]);
  }

  private _reviewedLineups(draft: OfficialLineups) {
    const local = reconcileOfficialLineups(draft.local, this.localPlayers, this.importChoices);
    const visitor = reconcileOfficialLineups(draft.visitor, this.visitorPlayers, this.importChoices);
    return {
      local,
      visitor,
      complete: [...local, ...visitor].every(({ resolution }) => 'player' in resolution),
    };
  }

  private _renderImportReview(review: ReturnType<LineupsCard['_reviewedLineups']>, stale: boolean) {
    const unresolved = [...review.local, ...review.visitor].filter(({ resolution }) => 'reason' in resolution).length;
    return html`
      <div class="import-panel" role="status">
        <p><strong>Borrador del informe oficial</strong></p>
        <p>${stale
          ? 'Las alineaciones publicadas cambiaron. Cancela y vuelve a importar el informe.'
          : unresolved
            ? `${unresolved} registros por resolver antes de guardar.`
            : 'Revisa titulares y suplentes de ambos equipos antes de guardar.'}</p>
      </div>
      <div class="lineup">
        ${lineupSides.map(side => {
          const team = side === 'local' ? this.match.local : this.match.visitante;
          const players = uniqueJerseys(side === 'local' ? this.localPlayers : this.visitorPlayers);
          return html`
            <div class="team-column">
              <div class="lineup-header"><h4>${team} (${side === 'local' ? 'Local' : 'Visitante'})</h4></div>
              ${[true, false].map(titular => html`
                <h5 class="import-role">${titular ? 'Titulares' : 'Suplentes'}</h5>
                <ul class="import-list">
                  ${review[side].filter(entry => entry.row.titular === titular).map(({ row, resolution, choice }) => html`
                    <li class="import-row">
                      <span class="import-number">${row.number}</span>
                      <strong>${row.name}</strong>
                      <div class="import-resolution">
                        ${'player' in resolution
                          ? html`<span>Vinculado a ${resolution.player.name} (#${resolution.player.number})</span>`
                          : html`<span>${importIssues[resolution.reason]}</span>`}
                        ${'reason' in resolution && resolution.reason === 'missing'
                          ? html`<md-outlined-button
                              ?disabled=${stale || this.lineupSaveState === 'saving'}
                              @click=${() => this._openAddPlayerDialog(side, row)}
                            >Dar de alta</md-outlined-button>`
                          : null}
                        ${'reason' in resolution || choice ? html`
                          <label>
                            Vincular jugador del equipo
                            <select
                              aria-label="Vincular a ${row.name} de ${team}"
                              .value=${choice}
                              ?disabled=${stale || this.lineupSaveState === 'saving'}
                              @change=${(event: Event) => this._chooseImportPlayer(row, event)}
                            >
                              <option value="">Seleccionar jugador</option>
                              ${players.map(player => html`<option
                                value=${playerIdentity(player)}
                                ?selected=${choice === playerIdentity(player)}
                              >#${player.number} ${player.name}</option>`)}
                            </select>
                          </label>` : null}
                      </div>
                    </li>
                  `)}
                </ul>
              `)}
            </div>
          `;
        })}
      </div>
    `;
  }

  private _chooseImportPlayer(row: OfficialLineupPlayer, event: Event) {
    if (!this.isAdmin || !this.importedLineups) return;
    this._setImportChoice(row, (event.currentTarget as HTMLSelectElement).value);
  }

  private _setImportChoice(row: OfficialLineupPlayer, player: string) {
    this.importChoices = new Map(this.importChoices).set(row, player);
  }

  private _onLineupChange(e: Event, side: TeamSide, playerId: number) {
    if (!this.isAdmin) return;
    if (!this.match) return;
    const key = side === 'local' ? 'lineupLocal' : 'lineupVisitor';
    const lineup = [...(this.match[key] || [])];
    if ((e.target as MdCheckbox).checked) {
      if (!lineup.some(p => p.number === playerId)) {
        if (lineup.filter(player => player.titular).length >= 11) {
          (e.target as MdCheckbox).checked = false;
          this.lineupError = 'Cada equipo puede registrar un máximo de 11 titulares.';
          return;
        }
        lineup.push({ number: playerId, titular: true });
      }
    } else {
      const idx = lineup.findIndex(p => p.number === playerId);
      if (idx !== -1) lineup.splice(idx, 1);
    }
    this.lineupError = '';
    this.lineupSaveMessage = '';
    this.match = { ...this.match, [key]: lineup };
  }

  private _toggleRow(e: Event, side: TeamSide, playerNumber: number) {
    if (!this.isAdmin) return;
    const checkboxId =
      side === 'local'
        ? `lineupLocal-${playerNumber}`
        : `lineupVisitor-${playerNumber}`;
    const cb = this.shadowRoot?.getElementById(checkboxId) as MdCheckbox;
    if (!cb) return;

    cb.checked = !cb.checked;
    this._onLineupChange(
      { target: cb } as unknown as Event,
      side,
      playerNumber,
    );
  }

  private _toggleLineups() {
    this.lineupsCollapsed = !this.lineupsCollapsed;
  }

  private _openAddPlayerDialog(side: TeamSide, row?: OfficialLineupPlayer) {
    if (!this.isAdmin || this.addPlayerSide !== null) return;
    this.importingPlayer = row ?? null;
    this.addPlayerSide = side;
    this.updateComplete.then(() => {
      this.registrationDialog?.open(row);
    });
  }

  private _pendingLineupUpdates(): FirebaseUpdates {
    if (!this.match) return {};

    return {
      [`/matches/${this.match.idMatch}/lineupLocal`]:
        this.match.lineupLocal || [],
      [`/matches/${this.match.idMatch}/lineupVisitor`]:
        this.match.lineupVisitor || [],
    };
  }

  private _onPlayerCreated(event: CustomEvent<PlayerCreatedDetail>) {
    const { side, player, players } = event.detail;
    if (!this.isAdmin || this.addPlayerSide !== side) return;
    if (this.importingPlayer) {
      if (!this.importedLineups?.[side].includes(this.importingPlayer)) return;
      this._setImportChoice(this.importingPlayer, playerIdentity(player));
    }
    if (side === 'local') this.localPlayers = players;
    else this.visitorPlayers = players;
    this.addPlayerSide = null;
  }

  private _closePlayerRegistrationDialog() {
    this.importingPlayer = null;
    this.addPlayerSide = null;
  }

  private updateLineups() {
    if (!this.isAdmin || !this.match || this.lineupSaveState === 'saving' || this.addPlayerSide) return;
    const draft = this.importedLineups;
    const review = draft ? this._reviewedLineups(draft) : null;
    if (review && (!review.complete || this._publishedLineups() !== this.importBase)) return;
    const savedLocal = this.match.lineupLocal || [];
    const savedVisitor = this.match.lineupVisitor || [];
    const lineupLocal = review ? buildImportedLineup(review.local, savedLocal) : savedLocal;
    const lineupVisitor = review ? buildImportedLineup(review.visitor, savedVisitor) : savedVisitor;
    if ([lineupLocal, lineupVisitor].some(lineup => lineup.filter(player => player.titular).length !== 11)) {
      this.lineupError = 'Guarda únicamente cuando ambos equipos tengan 11 titulares.';
      return;
    }
    const updatedMatch: FirebaseUpdates = {};
    updatedMatch[`/matches/${this.match.idMatch}/lineupLocal`] = lineupLocal;
    updatedMatch[`/matches/${this.match.idMatch}/lineupVisitor`] =
      lineupVisitor;
    this.lineupSaveState = 'saving';
    this.lineupSaveMessage = 'Guardando alineaciones…';
    this.dispatchEvent(
      dispatchEventMatchUpdated(updatedMatch, result => {
        if (!result.ok) {
          this.lineupSaveState = result.code === 'conflict' ? 'conflict' : 'error';
          this.lineupSaveMessage =
            result.code === 'conflict'
              ? 'Hay cambios remotos. Revisa antes de volver a guardar.'
              : result.message || 'No se pudieron guardar las alineaciones.';
          return;
        }
        this.lineupSaveState = 'idle';
        this.lineupSaveMessage = '';
        if (draft && draft === this.importedLineups) {
          this._cancelImport();
          this.match = { ...this.match, lineupLocal, lineupVisitor };
        }
        if (!this.isAdmin) return;
        this.dialogLineups.show();
        this.lineupsCollapsed = true;
      }),
    );
  }

  private _lineupsReady(): boolean {
    if (!this.match) return false;
    const localCount = (this.match.lineupLocal || []).filter(
      p => p.titular,
    ).length;
    const visitorCount = (this.match.lineupVisitor || []).filter(
      p => p.titular,
    ).length;
    return localCount === 11 && visitorCount === 11;
  }
}
