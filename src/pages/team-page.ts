import { LitElement, css, html } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { getDownloadURL, getStorage, ref } from 'firebase/storage';
import { get, getDatabase, ref as databaseRef } from 'firebase/database';
import styles from '../styles/liga-mx-hrlv-styles.js';
import {
  FirebaseUpdates,
  GoalMatchEvent,
  Match,
  Player,
  TableEntry,
  TeamSide,
} from '../types/index.js';
import {
  dispatchEventMatchUpdated,
  getCardEvents,
  getGoalEvents,
  getSubstitutionEvents,
} from '../utils/functionUtils.js';
import { getTeamImage } from '../utils/imageUtils.js';
import {
  getPlayerImageErrorMessage,
  readImageFromClipboard,
  uploadPlayerImage,
  validatePlayerImageForPreview,
} from '../utils/playerImageUpload.js';
import { LOGOS } from '../utils/constants.js';
import {
  getTeamPlayerAppearances,
  type PlayerAppearance,
} from '../utils/playerAppearances.js';
import '../components/player-match-history.js';

// Imports de Material para el formulario de edición
import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/button/text-button.js';
import { MdDialog } from '@material/web/dialog/dialog.js';
import '@material/web/icon/icon.js';
import '@material/web/iconbutton/icon-button.js';
import { MdFilledSelect } from '@material/web/select/filled-select.js';
import { MdFilledTextField } from '@material/web/textfield/filled-text-field.js';

interface PlayerStats {
  id?: string;
  number: number;
  name: string;
  position: string;
  gamesPlayed: number;
  minutesPlayed: number;
  appearances: PlayerAppearance[];
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  fullName: string;
  nationality: string;
  age: string;
  ownGoals: number;
  historical?: boolean;
  image?: string;
  rawBirthDate?: string | Date; // Guardamos el dato crudo para el formulario
}

const HISTORICAL_DESTINATION = '__historical__';

@customElement('team-page')
export class TeamPage extends LitElement {
  static override readonly styles = [
    styles,
    css`
      :host {
        display: block;
        padding: 16px;
        width: 100%;
        box-sizing: border-box;
        --card-bg: var(--md-sys-color-surface);
        animation: slideIn 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) forwards;
      }

      :host(.closing) {
        animation: slideOut 0.25s ease-in forwards;
      }

      @keyframes slideIn {
        from {
          transform: translateX(100%);
          opacity: 0.5;
        }
        to {
          transform: translateX(0);
          opacity: 1;
        }
      }

      @keyframes slideOut {
        from {
          transform: translateX(0);
          opacity: 1;
        }
        to {
          transform: translateX(100%);
          opacity: 0;
        }
      }

      .header-container {
        display: flex;
        align-items: center;
        gap: 16px;
        margin-bottom: 24px;
        background: var(--md-sys-color-surface-container);
        padding: 16px;
        border-radius: 16px;
      }
      .team-heading {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .header-container img {
        width: 64px;
        height: 64px;
        object-fit: contain;
      }
      .header-container h1 {
        margin: 0;
        font-size: 1.8rem;
        color: var(--md-sys-color-on-surface);
      }
      .team-table-summary {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .team-table-stat {
        color: #475569;
        font-size: 0.82rem;
        font-weight: 700;
        white-space: nowrap;
      }
      .team-table-stat.strong {
        color: var(--md-sys-color-primary);
        font-size: 0.9rem;
        font-weight: 900;
      }

      .players-grid {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .player-card {
        background: var(--card-bg);
        border-radius: 12px;
        padding: 16px;
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
        display: flex;
        flex-direction: column;
        gap: 12px;
        border: 1px solid var(--md-sys-color-outline-variant);
        position: relative; /* Para el botón de editar en móvil */
      }

      .player-header {
        display: flex;
        align-items: center;
        gap: 12px;
        border-bottom: 1px solid var(--md-sys-color-outline-variant);
        padding-bottom: 8px;
      }

      .cell-num {
        font-size: 1.5rem;
        font-weight: 800;
        color: var(--md-sys-color-primary);
        min-width: 32px;
        text-align: center;
      }
      .cell-name {
        font-size: 1.1rem;
        font-weight: bold;
        flex: 1;
        color: var(--md-sys-color-on-surface);
      }
      .cell-pos {
        font-size: 0.8rem;
        background: var(--md-sys-color-surface-variant);
        color: var(--md-sys-color-on-surface);
        padding: 4px 8px;
        border-radius: 8px;
        font-weight: 600;
        text-align: center;
      }

      /* Botón editar en móvil */
      .mobile-edit-btn {
        margin-left: auto;
        --md-icon-button-icon-color: var(--md-sys-color-primary);
      }

      .player-meta {
        font-size: 0.85rem;
        color: var(--md-sys-color-on-surface-variant);
        display: flex;
        gap: 16px;
      }

      .player-stats {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        font-size: 0.85rem;
      }
      .stat-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        background: var(--md-sys-color-surface-container);
        padding: 6px;
        border-radius: 8px;
      }
      .stat-label {
        font-size: 0.7rem;
        color: var(--md-sys-color-on-surface-variant);
        text-transform: uppercase;
      }
      .stat-value {
        font-weight: bold;
        color: var(--md-sys-color-on-surface);
      }

      .player-photo {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        object-fit: cover;
        background: var(--md-sys-color-surface-variant);
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--md-sys-color-on-surface-variant);
        overflow: hidden;
        border: 2px solid var(--md-sys-color-outline-variant);
      }

      .image-input-section {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .image-paste-zone {
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 180px;
        border: 2px dashed var(--md-sys-color-outline);
        border-radius: 16px;
        padding: 16px;
        background: var(--md-sys-color-surface-container-low);
        color: var(--md-sys-color-on-surface-variant);
        text-align: center;
        cursor: pointer;
        outline: none;
      }

      .image-paste-zone:focus {
        border-color: var(--md-sys-color-primary);
        box-shadow: 0 0 0 3px rgba(0, 103, 192, 0.12);
      }

      .image-paste-zone.has-image {
        padding: 8px;
        border-style: solid;
      }

      .image-preview {
        max-width: 100%;
        max-height: 220px;
        border-radius: 12px;
        object-fit: contain;
      }

      .image-actions {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }

      .image-help,
      .image-error {
        margin: 0;
        font-size: 0.85rem;
      }

      .image-help {
        color: var(--md-sys-color-on-surface-variant);
      }

      .image-error {
        color: var(--md-sys-color-error);
      }

      .form-error {
        margin: 0;
        color: var(--md-sys-color-error);
        font-size: 0.85rem;
      }

      .desktop-headers {
        display: none;
      }

      /* --- VISTA ESCRITORIO --- */
      @media (min-width: 800px) {
        .players-grid {
          display: grid;
          /* Agregamos una columna extra de 50px al final para el botón de editar */
          grid-template-columns:
            60px 50px 2fr 100px 100px 80px repeat(7, 1fr)
            50px;
          gap: 0;
          background: var(--card-bg);
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
        }

        .desktop-headers {
          display: contents;
        }

        .header-cell {
          background: var(--md-sys-color-primary-container);
          color: var(--md-sys-color-on-primary-container);
          padding: 16px 8px;
          font-weight: bold;
          font-size: 0.75rem;
          text-align: center;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .player-card {
          display: contents;
        }
        .player-header,
        .player-meta,
        .player-stats,
        .stat-item {
          display: contents;
        }
        .mobile-edit-btn {
          display: none;
        } /* Ocultamos el botón móvil */

        .cell {
          padding: 12px 8px;
          border-bottom: 1px solid var(--md-sys-color-outline-variant);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.9rem;
          background: var(--card-bg);
        }

        .cell-photo {
          grid-column: 1;
        }
        .cell-num {
          grid-column: 2;
        }
        .cell-name {
          grid-column: 3;
          justify-content: flex-start;
        }
        .cell-pos {
          grid-column: 4;
          background: transparent;
          padding: 0;
        }
        .cell-nat {
          grid-column: 5;
        }
        .cell-age {
          grid-column: 6;
        }

        .stat-pj {
          grid-column: 7;
        }
        .stat-min {
          grid-column: 8;
        }
        .stat-g {
          grid-column: 9;
          background: var(--md-sys-color-surface-variant);
          font-weight: bold;
        }
        .stat-a {
          grid-column: 10;
        }
        .stat-ag {
          grid-column: 11;
        }
        .stat-ta {
          grid-column: 12;
          color: #b8860b;
          font-weight: bold;
        }
        .stat-tr {
          grid-column: 13;
          color: #d32f2f;
          font-weight: bold;
        }
        .cell-action {
          display: flex !important;
          grid-column: 14;
        }

        .stat-label {
          display: none;
        }
        .stat-value {
          font-weight: normal;
          color: inherit;
        }

        .player-card:hover .cell {
          background-color: var(--row-hover, rgba(0, 0, 0, 0.02));
        }
      }

      .cell-name {
        min-width: 0;
        flex-wrap: wrap;
        gap: 4px 12px;
      }
      .cell-name > span {
        overflow-wrap: anywhere;
      }
      .history-toggle {
        display: block;
        width: fit-content;
        max-width: 100%;
        margin: 0;
        padding: 6px 0;
        min-height: 36px;
        border: 0;
        background: transparent;
        color: var(--md-sys-color-primary);
        font: inherit;
        font-size: 0.8rem;
        font-weight: 600;
        text-align: left;
        cursor: pointer;
        text-decoration: underline;
        text-underline-offset: 3px;
      }
      .history-toggle:hover {
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }
      .history-toggle:focus-visible {
        outline: 2px solid var(--md-sys-color-primary);
        outline-offset: 3px;
        border-radius: 3px;
      }
      .player-history {
        min-width: 0;
        padding: 16px;
        background: var(--md-sys-color-surface-container-low, var(--md-sys-color-surface-container));
        border-radius: 8px;
      }
      .player-history[hidden] {
        display: none;
      }
      @media (max-width: 799px) {
        .player-header {
          display: grid;
          grid-template-columns: 44px 32px minmax(0, 1fr) auto;
        }
        .cell-photo { grid-column: 1; grid-row: 1; }
        .cell-num { grid-column: 2; grid-row: 1; }
        .cell-name { grid-column: 3; grid-row: 1; text-align: left; }
        .mobile-edit-btn { grid-column: 4; grid-row: 1; }
        .cell-pos { grid-column: 3 / -1; grid-row: 2; justify-self: start; }
        .history-toggle { min-height: 44px; }
      }
      @media (min-width: 800px) {
        .cell-name {
          flex-direction: column;
          align-items: flex-start;
          justify-content: center;
        }
        .player-history {
          grid-column: 1 / -1;
          border-bottom: 1px solid var(--md-sys-color-outline-variant);
          border-radius: 0;
        }
      }

      /* FORMULARIO DIALOG */
      .dialog-form {
        display: grid;
        grid-template-columns: 1fr;
        gap: 16px;
        margin-top: 8px;
      }
      @media (min-width: 600px) {
        .dialog-form {
          grid-template-columns: 1fr 1fr;
        }
        .full-width {
          grid-column: 1 / -1;
        }
      }
      @media (max-width: 600px) {
        .header-container {
          align-items: flex-start;
        }
        .header-container h1 {
          font-size: 1.35rem;
          line-height: 1.15;
        }
      }
    `,
  ];

  @property({ type: Object }) team!: TableEntry;
  @property({ type: Number }) teamPosition = 0;
  @property({ type: Array }) players!: Player[];
  @property({ type: Array }) matchesList: Match[] = [];
  @property({ type: Boolean }) isAdmin = false;

  @state() private playersList: PlayerStats[] = [];
  @state() private expandedPlayerKey: string | null = null;
  @state() private imageSrcCache: Record<string, string> = {};
  @state() private editingPlayer: PlayerStats | null = null;

  @query('#dialogEditPlayer') dialogEditPlayer!: MdDialog;
  @query('#dialogDeletePlayer') dialogDeletePlayer!: MdDialog;
  @query('#dialogConfirmPlayerAction') dialogConfirmPlayerAction!: MdDialog;
  @query('#editPlayerImageFile') editPlayerImageFile!: HTMLInputElement;
  @query('#editName') editNameField!: MdFilledTextField;
  @query('#editTeam') editTeamField!: MdFilledSelect;
  @query('#editNumber') editNumberField!: MdFilledTextField;
  @query('#editFullName') editFullNameField!: MdFilledTextField;
  @query('#editPosition') editPositionField!: MdFilledSelect;
  @query('#editNationality') editNationalityField!: MdFilledTextField;
  @query('#editBirthDate') editBirthDateField!: MdFilledTextField;

  private readonly storage = getStorage();
  @state() private editPastedImageBlob: Blob | null = null;
  @state() private editPastedImagePreviewUrl = '';
  @state() private editIsUploadingImage = false;
  @state() private editIsReadingClipboardImage = false;
  @state() private editImageError = '';
  @state() private editFormError = '';
  @state() private editDestinationTeam = '';
  @state() private playerPendingDeletion: PlayerStats | null = null;
  @state() private editSaveState: 'idle' | 'saving' | 'error' | 'conflict' =
    'idle';
  @state() private editSaveMessage = '';
  @state() private pendingPlayerAction: 'transfer' | 'historical' | null = null;

  private get _isSavingPlayer() {
    return this.editIsUploadingImage || this.editSaveState === 'saving';
  }

  override render() {
    const isMarkingHistorical =
      this.editDestinationTeam === HISTORICAL_DESTINATION;
    const clearEditImageButton = this.editPastedImagePreviewUrl
      ? html`
          <md-outlined-button @click=${this._clearEditPastedImage}>
            Quitar imagen nueva
          </md-outlined-button>
        `
      : null;

    return html`
      <main>
        <div class="header-container">
          <md-icon-button @click=${() => this._goBack()} title="Volver" aria-label="Volver a la tabla">
            <md-icon>arrow_back</md-icon>
          </md-icon-button>
          ${getTeamImage(this.team.equipo)}
          <div class="team-heading">
            <h1>${this.team.equipo}</h1>
            <div class="team-table-summary">
              ${
                this.teamPosition > 0
                  ? html`<span class="team-table-stat strong"
                      >#${this.teamPosition}</span
                    >`
                  : ''
              }
              <span class="team-table-stat strong">${this.team.pts} PTS</span>
              <span class="team-table-stat">JJ ${this.team.jj}</span>
              <span class="team-table-stat">DG ${this.team.dg}</span>
              <span class="team-table-stat"
                >${this.team.jg}-${this.team.je}-${this.team.jp}</span
              >
            </div>
          </div>
        </div>

        <div class="players-grid">
          <div class="desktop-headers">
            <div class="header-cell">Foto</div>
            <div class="header-cell">#</div>
            <div class="header-cell" style="justify-content: flex-start">
              Nombre
            </div>
            <div class="header-cell">Pos</div>
            <div class="header-cell">Nac</div>
            <div class="header-cell">Edad</div>
            <div class="header-cell" title="Partidos Jugados">PJ</div>
            <div class="header-cell" title="Minutos Jugados">MIN</div>
            <div class="header-cell" title="Goles">G</div>
            <div class="header-cell" title="Asistencias">A</div>
            <div class="header-cell" title="Autogoles">AG</div>
            <div class="header-cell" title="Tarjetas Amarillas">TA</div>
            <div class="header-cell" title="Tarjetas Rojas">TR</div>
            <div class="header-cell">
              <md-icon style="font-size: 18px">settings</md-icon>
            </div>
          </div>

          ${this.playersList.map((player, index) => {
            const imageSrc = this._getResolvedPlayerImage(player.image);
            const playerKey = this._playerKey(player);
            const expanded = this.expandedPlayerKey === playerKey;
            const historyId = `player-history-${index}`;

            return html`
              <div class="player-card">
                <div class="player-header">
                  <div class="cell cell-photo">
                    ${
                      imageSrc
                        ? html`<img
                            src="${imageSrc}"
                            class="player-photo"
                            alt="${player.fullName}"
                            loading="lazy"
                          />`
                        : html`<div class="player-photo">
                            <md-icon>person</md-icon>
                          </div>`
                    }
                  </div>

                  <div class="cell cell-num">${player.number}</div>
                  <div class="cell cell-name">
                    <span>${player.fullName}</span>
                    <button
                      type="button"
                      class="history-toggle"
                      aria-expanded=${expanded}
                      aria-controls=${historyId}
                      aria-label="${expanded ? 'Ocultar' : 'Ver'} partidos de ${player.fullName}"
                      @click=${() => {
                        this.expandedPlayerKey = expanded ? null : playerKey;
                      }}
                    >${expanded ? 'Ocultar partidos' : 'Ver partidos'}</button>
                  </div>
                  <div class="cell cell-pos">
                    ${player.position}${player.historical ? ' · Histórico' : ''}
                  </div>

                  ${
                    this.isAdmin && !player.historical
                      ? html`
                          <md-icon-button
                            class="mobile-edit-btn"
                            @click=${() => this._openEditPlayer(player)}
                            title="Editar jugador"
                          >
                            <md-icon>edit</md-icon>
                          </md-icon-button>
                        `
                      : null
                  }
                </div>

                <div class="player-meta">
                  <div class="cell cell-nat">
                    <span
                      class="stat-label mobile-only"
                      style="margin-right:4px;"
                      >Nac:</span
                    >${player.nationality}
                  </div>
                  <div class="cell cell-age">${player.age}</div>
                </div>

                <div class="player-stats">
                  <div class="cell stat-item stat-pj">
                    <span class="stat-label">PJ</span>
                    <span class="stat-value">${player.gamesPlayed}</span>
                  </div>
                  <div class="cell stat-item stat-min">
                    <span class="stat-label">Min</span>
                    <span class="stat-value">${player.minutesPlayed}'</span>
                  </div>
                  <div class="cell stat-item stat-g">
                    <span class="stat-label">Goles</span>
                    <span class="stat-value">${player.goals}</span>
                  </div>
                  <div class="cell stat-item stat-a">
                    <span class="stat-label">Asist</span>
                    <span class="stat-value">${player.assists}</span>
                  </div>
                  <div class="cell stat-item stat-ag">
                    <span class="stat-label">AG</span>
                    <span class="stat-value">${player.ownGoals}</span>
                  </div>
                  <div class="cell stat-item stat-ta">
                    <span class="stat-label">Amarillas</span>
                    <span class="stat-value">${player.yellowCards}</span>
                  </div>
                  <div class="cell stat-item stat-tr">
                    <span class="stat-label">Rojas</span>
                    <span class="stat-value">${player.redCards}</span>
                  </div>

                  ${
                    this.isAdmin && !player.historical
                      ? html`
                          <div class="cell cell-action" style="display: none;">
                            <md-icon-button
                              @click=${() => this._openEditPlayer(player)}
                              title="Editar"
                              ><md-icon>edit</md-icon></md-icon-button
                            >
                          </div>
                        `
                      : null
                  }
                </div>
                <section id=${historyId} class="player-history" ?hidden=${!expanded}
                  aria-label="Partidos de ${player.fullName}">
                  ${expanded ? html`<player-match-history
                    .appearances=${player.appearances}
                    .playerName=${player.fullName}
                  ></player-match-history>` : null}
                </section>
              </div>
            `;
          })}
        </div>
      </main>

      ${
        this.isAdmin
          ? html`
              <md-dialog id="dialogEditPlayer" type="modal">
                <div slot="headline">Editar Jugador</div>
                <div slot="content" class="dialog-form">
                  <md-filled-text-field
                    id="editNumber"
                    label="Número de jersey"
                    type="number"
                    value="${this.editingPlayer?.number || ''}"
                    ?disabled=${
                      this.editDestinationTeam === this.team.equipo ||
                      isMarkingHistorical
                    }
                    title=${
                      isMarkingHistorical
                        ? 'El dorsal se conserva al marcar al jugador como histórico'
                        : 'Solo se puede cambiar el dorsal al mover al jugador a otro equipo'
                    }
                  ></md-filled-text-field>
                  <md-filled-select
                    id="editTeam"
                    label="Mover a otro equipo"
                    class="full-width"
                    @change=${this._handleEditTeamChange}
                  >
                    <md-select-option
                      value="${this.team.equipo}"
                      ?selected=${this.editDestinationTeam === this.team.equipo}
                    >
                      <div slot="headline">Mantener en ${this.team.equipo}</div>
                    </md-select-option>
                    ${LOGOS.filter(
                      team => team.equipo !== this.team.equipo,
                    ).map(
                      team => html`
                        <md-select-option value=${team.equipo}>
                          <div slot="headline">${team.equipo}</div>
                        </md-select-option>
                      `,
                    )}
                    <md-select-option
                      value=${HISTORICAL_DESTINATION}
                      ?selected=${isMarkingHistorical}
                    >
                      <div slot="headline">
                        Fuera de la Liga MX · mantener como histórico
                      </div>
                    </md-select-option>
                  </md-filled-select>
                  ${
                    isMarkingHistorical
                      ? html`<p class="full-width">
                          Se conservarán la ficha y las estadísticas en
                          ${this.team.equipo}. El jugador dejará de estar
                          disponible para acciones de partido y no podrá
                          reactivarse desde esta pantalla.
                        </p>`
                      : null
                  }
                  ${
                    this.editFormError
                      ? html`<p class="form-error full-width">
                          ${this.editFormError}
                        </p>`
                      : null
                  }
                  <md-filled-text-field
                    id="editName"
                    label="Nombre corto"
                    required
                    value="${this.editingPlayer?.name || ''}"
                    ?disabled=${isMarkingHistorical}
                  ></md-filled-text-field>
                  <md-filled-select
                    id="editPosition"
                    label="Posición"
                    class="full-width"
                    ?disabled=${isMarkingHistorical}
                  >
                    <md-select-option
                      value="Portero"
                      ?selected=${this.editingPlayer?.position === 'Portero'}
                      ><div slot="headline">Portero</div></md-select-option
                    >
                    <md-select-option
                      value="Defensa"
                      ?selected=${this.editingPlayer?.position === 'Defensa'}
                      ><div slot="headline">Defensa</div></md-select-option
                    >
                    <md-select-option
                      value="Medio"
                      ?selected=${this.editingPlayer?.position === 'Medio'}
                      ><div slot="headline">Medio</div></md-select-option
                    >
                    <md-select-option
                      value="Delantero"
                      ?selected=${this.editingPlayer?.position === 'Delantero'}
                      ><div slot="headline">Delantero</div></md-select-option
                    >
                  </md-filled-select>
                  <md-filled-text-field
                    id="editFullName"
                    label="Nombre Completo"
                    class="full-width"
                    value="${this.editingPlayer?.fullName || ''}"
                    ?disabled=${isMarkingHistorical}
                  ></md-filled-text-field>
                  <md-filled-text-field
                    id="editNationality"
                    label="Nacionalidad"
                    value="${this.editingPlayer?.nationality || ''}"
                    ?disabled=${isMarkingHistorical}
                  ></md-filled-text-field>
                  <md-filled-text-field
                    id="editBirthDate"
                    label="Nacimiento"
                    type="date"
                    value="${this._formatDateForInput(
                      this.editingPlayer?.rawBirthDate,
                    )}"
                    ?disabled=${isMarkingHistorical}
                  ></md-filled-text-field>
                  ${
                    !isMarkingHistorical
                      ? html`<div class="image-input-section full-width">
                          <input
                            id="editPlayerImageFile"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            @change=${this._handleEditImageFile}
                            hidden
                          />
                          <div
                            class="image-paste-zone ${this._getImagePasteZoneClass()}"
                            tabindex="0"
                            role="button"
                            @paste=${this._handleEditImagePaste}
                            title="Haz click aquí y pega una imagen con Ctrl+V o Cmd+V"
                          >
                            ${this._renderEditImagePreviewContent()}
                          </div>
                          <div class="image-actions">
                            <p class="${this._getImageMessageClass()}">
                              ${
                                this.editImageError ||
                                'Si pegas una nueva imagen, se reemplazará la URL guardada al guardar el formulario.'
                              }
                            </p>
                            ${clearEditImageButton}
                            <md-outlined-button
                              @click=${() => this.editPlayerImageFile?.click()}
                              ?disabled=${this._isSavingPlayer}
                            >
                              <md-icon slot="icon">image</md-icon>
                              Elegir imagen
                            </md-outlined-button>
                            <md-outlined-button
                              @click=${this._readEditImageFromClipboard}
                              ?disabled=${
                                this.editIsReadingClipboardImage ||
                                this._isSavingPlayer
                              }
                            >
                              <md-icon slot="icon">content_paste_go</md-icon>
                              ${this._getClipboardButtonLabel()}
                            </md-outlined-button>
                          </div>
                        </div>`
                      : null
                  }
                </div>
                <div slot="actions">
                  ${
                    this.editSaveMessage
                      ? html`<p class="form-error" role="status" aria-live="polite">
                          ${this.editSaveMessage}
                        </p>`
                      : null
                  }
                  <md-text-button
                    @click=${this._openDeletePlayerDialog}
                    ?disabled=${this._isSavingPlayer}
                    style="color: var(--md-sys-color-error)"
                    >Eliminar jugador</md-text-button
                  >
                  <md-outlined-button
                    @click=${this._closeEditPlayer}
                    ?disabled=${this._isSavingPlayer}
                    >Cancelar</md-outlined-button
                  >
                  <md-filled-button
                    @click=${this._saveEditedPlayer}
                    ?disabled=${this._isSavingPlayer}
                    >${this.editSaveState === 'saving' ? 'Guardando…' : 'Guardar'}</md-filled-button
                  >
                </div>
              </md-dialog>
              <md-dialog id="dialogConfirmPlayerAction" type="modal">
                <div slot="headline">
                  ${this.pendingPlayerAction === 'transfer'
                    ? 'Confirmar transferencia'
                    : 'Confirmar salida histórica'}
                </div>
                <div slot="content">
                  ${this.pendingPlayerAction === 'transfer'
                    ? html`Vas a transferir a <strong>${this.editingPlayer?.fullName}</strong>
                        (#${this.editingPlayer?.number}) de ${this.team.equipo} a
                        <strong>${this.editDestinationTeam}</strong> con dorsal
                        #${this.editNumberField?.value || this.editingPlayer?.number}.
                        La etapa anterior quedará archivada.`
                    : html`Vas a marcar a <strong>${this.editingPlayer?.fullName}</strong>
                        (#${this.editingPlayer?.number}) de ${this.team.equipo} como
                        histórico. Dejará de estar disponible para acciones de partido.`}
                </div>
                <div slot="actions">
                  <md-outlined-button @click=${this._cancelPendingPlayerAction}>Cancelar</md-outlined-button>
                  <md-filled-button @click=${this._confirmPendingPlayerAction}>Confirmar</md-filled-button>
                </div>
              </md-dialog>
              <md-dialog id="dialogDeletePlayer" type="modal">
                <div slot="headline">Eliminar jugador</div>
                <div slot="content">
                  ¿Quieres eliminar definitivamente a
                  <strong>${this.playerPendingDeletion?.fullName}</strong> de la
                  plantilla de ${this.team.equipo} con dorsal
                  #${this.playerPendingDeletion?.number}? Esta acción no se puede deshacer.
                </div>
                <div slot="actions">
                  <md-outlined-button @click=${this._closeDeletePlayerDialog}
                    >Cancelar</md-outlined-button
                  >
                  <md-filled-button
                    @click=${this._confirmDeletePlayer}
                    style="--md-filled-button-container-color: var(--md-sys-color-error)"
                    >Eliminar</md-filled-button
                  >
                </div>
              </md-dialog>
            `
          : null
      }
    `;
  }

  // Aseguramos que la lista se recalcule si Firebase manda nuevos datos de jugadores
  override willUpdate(changedProps: Map<string, unknown>) {
    if (
      changedProps.has('players') ||
      changedProps.has('matchesList') ||
      changedProps.has('team')
    ) {
      this.getPlayerStats();
    }
  }

  override updated(changedProps: Map<string, unknown>) {
    if (changedProps.has('playersList')) {
      void this._resolvePlayerImages();
    }
  }

  // --- VARIABLES PARA EL GESTO DE DESLIZAR ---
  private touchStartX = 0;
  private touchStartY = 0;

  override connectedCallback() {
    super.connectedCallback();
    this.getPlayerStats();
    this.addEventListener('touchstart', this._handleTouchStart, {
      passive: true,
    });
    this.addEventListener('touchend', this._handleTouchEnd, { passive: true });
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    /* Igual aquí, si ya tenías disconnectedCallback, solo agrega estas dos líneas: */
    this.removeEventListener('touchstart', this._handleTouchStart);
    this.removeEventListener('touchend', this._handleTouchEnd);
    this._revokeEditPreviewUrl();
  }

  // Usamos "arrow functions" (=>) para no perder la referencia a 'this'
  private readonly _handleTouchStart = (e: TouchEvent) => {
    this.touchStartX = e.changedTouches[0].screenX;
    this.touchStartY = e.changedTouches[0].screenY;
  };

  private readonly _handleTouchEnd = (e: TouchEvent) => {
    const touchEndX = e.changedTouches[0].screenX;
    const touchEndY = e.changedTouches[0].screenY;

    const deltaX = touchEndX - this.touchStartX;
    const deltaY = touchEndY - this.touchStartY;

    // LÓGICA DEL GESTO "BACK" TIPO IOS/ANDROID:
    // 1. El toque inicial debe ser en el borde izquierdo (los primeros 50px de la pantalla)
    // 2. El deslizamiento hacia la derecha debe ser de al menos 60px
    // 3. El movimiento debe ser más horizontal que vertical (para no confundirlo con el scroll de leer la página)
    if (
      this.touchStartX < 50 &&
      deltaX > 60 &&
      Math.abs(deltaX) > Math.abs(deltaY)
    ) {
      this._goBack();
    }
  };

  private _goBack() {
    // Le ponemos la clase que activa la animación de salida
    this.classList.add('closing');

    // Esperamos 250 milisegundos a que la animación casi termine y avisamos al padre
    setTimeout(() => {
      this.dispatchEvent(new CustomEvent('back'));
    }, 250);
  }

  // --- LÓGICA DE EDICIÓN ---

  private _openEditPlayer(player: PlayerStats) {
    if (!this.isAdmin) return;
    this._clearEditPastedImage();
    this.editImageError = '';
    this.editFormError = '';
    this.editDestinationTeam = this.team.equipo;
    this.editIsUploadingImage = false;
    this.editIsReadingClipboardImage = false;
    this.editSaveState = 'idle';
    this.editSaveMessage = '';
    this.pendingPlayerAction = null;
    this.editingPlayer = player;
    this.dialogEditPlayer.show();
  }

  private _closeEditPlayer() {
    this._clearEditPastedImage();
    this.editImageError = '';
    this.editFormError = '';
    this.editDestinationTeam = '';
    this.editIsUploadingImage = false;
    this.editIsReadingClipboardImage = false;
    this.editSaveState = 'idle';
    this.editSaveMessage = '';
    this.pendingPlayerAction = null;
    this.dialogEditPlayer.close();
    this.editingPlayer = null;
  }

  private _handleEditTeamChange() {
    this.editDestinationTeam = this.editTeamField.value;
    this.editFormError = '';
  }

  private _formatDateForInput(date: string | Date | undefined): string {
    if (!date) return '';
    if (typeof date === 'string') {
      const parts = date.split('/');
      if (parts.length === 3)
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      return date;
    }
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private async _saveEditedPlayer(confirmedAction = false) {
    if (!this.isAdmin) return;
    if (!this.editingPlayer) return;

    const name = this.editNameField.value.trim();
    const position = this.editPositionField.value.trim();
    const fullName = this.editFullNameField.value.trim();
    const nationality = this.editNationalityField.value.trim();
    const birthDateInput = this.editBirthDateField.value;
    const destinationTeam = this.editDestinationTeam || this.team.equipo;
    const destinationNumber = Number(this.editNumberField.value);
    const isLeavingLeague = destinationTeam === HISTORICAL_DESTINATION;

    // Formateamos la fecha de YYYY-MM-DD a DD/MM/YYYY para mantener tu estándar
    let formattedBirthDate = birthDateInput;
    if (birthDateInput?.includes('-')) {
      const [year, month, day] = birthDateInput.split('-');
      formattedBirthDate = `${day}/${month}/${year}`;
    }

    if (!name || !position) {
      this.editFormError = 'El nombre corto y la posición son obligatorios.';
      return;
    }

    if (!Number.isInteger(destinationNumber) || destinationNumber < 1) {
      this.editFormError = 'Indica un número de jersey entero mayor que cero.';
      return;
    }
    if (
      destinationTeam === this.team.equipo &&
      destinationNumber !== this.editingPlayer.number
    ) {
      this.editFormError =
        'El dorsal solo puede cambiarse como parte de una transferencia a otro equipo.';
      return;
    }

    const teamKey = this.team.equipo.replaceAll('.', '');
    if (isLeavingLeague) {
      const sourcePlayer = this.players.find(
        player => player.number === this.editingPlayer?.number,
      );
      if (!sourcePlayer) {
        this.editFormError =
          'El jugador ya no está en la plantilla origen. Recarga e inténtalo de nuevo.';
        return;
      }

      if (!confirmedAction) {
        this.pendingPlayerAction = 'historical';
        this.dialogConfirmPlayerAction.show();
        return;
      }
      const updates: FirebaseUpdates = {
        [`/players/${teamKey}`]: this.players.map(player =>
          player.number === sourcePlayer.number
            ? { ...sourcePlayer, historical: true }
            : player,
        ),
      };
      this.editSaveState = 'saving';
      this.editSaveMessage = 'Guardando salida histórica…';
      this.dispatchEvent(
        dispatchEventMatchUpdated(updates, result => {
          if (!result.ok) return this._handleEditSaveFailure(result);
          this._closeEditPlayer();
        }),
      );
      return;
    }

    const destinationKey = destinationTeam.replaceAll('.', '');
    let sourcePlayers = this.players;
    let destinationPlayers = this.players;
    if (destinationTeam !== this.team.equipo) {
      try {
        [sourcePlayers, destinationPlayers] = await Promise.all([
          this._getCurrentTeamPlayers(this.team.equipo.replaceAll('.', '')),
          this._getCurrentTeamPlayers(destinationKey),
        ]);
      } catch (error) {
        console.error('Error reading current rosters before transfer:', error);
        this.editFormError =
          'No fue posible confirmar las plantillas actuales. Inténtalo de nuevo.';
        return;
      }
    }
    const hasDuplicateNumber = destinationPlayers.some(
      player =>
        player.number === destinationNumber &&
        (destinationTeam !== this.team.equipo ||
          player.number !== this.editingPlayer?.number),
    );
    if (hasDuplicateNumber) {
      this.editFormError =
        'Ese número ya está registrado en el equipo de destino.';
      return;
    }

    if (destinationTeam !== this.team.equipo && !confirmedAction) {
      this.pendingPlayerAction = 'transfer';
      this.dialogConfirmPlayerAction.show();
      return;
    }

    this.editSaveState = 'saving';
    this.editSaveMessage = 'Guardando jugador…';

    let imgSrc = this.editingPlayer.image || '';
    if (this.editPastedImageBlob) {
      this.editIsUploadingImage = true;
      this.editImageError = '';

      try {
        imgSrc = await uploadPlayerImage(
          this.editPastedImageBlob,
          destinationKey,
          destinationNumber,
        );
      } catch (error) {
        console.error('Error uploading player image:', error);
        this.editImageError = getPlayerImageErrorMessage(error);
        this.editIsUploadingImage = false;
        this.editSaveState = 'error';
        this.editSaveMessage = this.editImageError;
        return;
      }
    }

    // Buscamos al jugador original en el array global
    const original = sourcePlayers.find(player => player.number === this.editingPlayer?.number);
    const updatedPlayer: Player = {
      ...original,
      id: original?.id ?? crypto.randomUUID(),
      number: destinationNumber,
      name,
      position,
      fullName,
      nationality,
      imgSrc,
      birthDate: formattedBirthDate,
    };
    const updatedPlayers = sourcePlayers.map(p => {
      if (p.number === this.editingPlayer?.number) {
        return updatedPlayer;
      }
      return p;
    });

    // Disparamos el evento de actualización a Firebase
    const updates: FirebaseUpdates = {};
    if (destinationTeam === this.team.equipo) {
      updates[`/players/${teamKey}`] = updatedPlayers;
    } else {
      const sourcePlayer = sourcePlayers.find(
        player => player.number === this.editingPlayer?.number,
      );
      if (!sourcePlayer) {
        this.editFormError =
          'El jugador ya no está en la plantilla origen. Recarga e inténtalo de nuevo.';
        return;
      }

      updates[`/players/${teamKey}`] = this._hasPlayerParticipation(
        sourcePlayer.number,
      )
        ? sourcePlayers.map(player =>
            player.number === sourcePlayer.number
              ? { ...player, id: updatedPlayer.id, historical: true }
              : player,
          )
        : sourcePlayers.filter(player => player.number !== sourcePlayer.number);
      updates[`/players/${destinationKey}`] = [
        ...destinationPlayers,
        updatedPlayer,
      ];
    }

    this.editIsUploadingImage = false;
    this.dispatchEvent(
      dispatchEventMatchUpdated(updates, result => {
        if (!result.ok) return this._handleEditSaveFailure(result);
        this._closeEditPlayer();
      }),
    );
  }

  private _handleEditSaveFailure(result: { code: string; message?: string }) {
    this.editSaveState = result.code === 'conflict' ? 'conflict' : 'error';
    this.editSaveMessage =
      result.message ||
      (this.editSaveState === 'conflict'
        ? 'Hay cambios remotos. Revisa antes de volver a guardar.'
        : 'No se pudo guardar el jugador. Inténtalo de nuevo.');
  }

  private _cancelPendingPlayerAction() {
    this.pendingPlayerAction = null;
    this.dialogConfirmPlayerAction.close();
  }

  private _confirmPendingPlayerAction() {
    if (!this.pendingPlayerAction) return;
    this.pendingPlayerAction = null;
    this.dialogConfirmPlayerAction.close();
    void this._saveEditedPlayer(true);
  }

  private _openDeletePlayerDialog() {
    if (!this.isAdmin || !this.editingPlayer) return;

    if (this._hasPlayerParticipation(this.editingPlayer.number)) {
      this.editFormError =
        'No se puede eliminar porque el jugador aparece en alineaciones o eventos de partidos.';
      return;
    }

    this.playerPendingDeletion = this.editingPlayer;
    this.dialogDeletePlayer.show();
  }

  private async _getCurrentTeamPlayers(teamKey: string): Promise<Player[]> {
    const snapshot = await get(
      databaseRef(getDatabase(), `/players/${teamKey}`),
    );
    const value: unknown = snapshot.val();
    if (!value) return [];
    return Array.isArray(value)
      ? (value as Player[])
      : (Object.values(value) as Player[]);
  }

  private _closeDeletePlayerDialog() {
    this.dialogDeletePlayer.close();
    this.playerPendingDeletion = null;
  }

  private _confirmDeletePlayer() {
    if (!this.isAdmin || !this.playerPendingDeletion) return;

    const teamKey = this.team.equipo.replaceAll('.', '');
    const updates: FirebaseUpdates = {
      [`/players/${teamKey}`]: this.players.filter(
        player => player.number !== this.playerPendingDeletion?.number,
      ),
    };
    this.editSaveState = 'saving';
    this.editSaveMessage = 'Eliminando jugador…';
    this.dispatchEvent(
      dispatchEventMatchUpdated(updates, result => {
        if (!result.ok) return this._handleEditSaveFailure(result);
        this._closeDeletePlayerDialog();
        this._closeEditPlayer();
      }),
    );
  }

  private _hasPlayerParticipation(playerNumber: number): boolean {
    return this.matchesList.some(match => {
      const isLocal = match.local === this.team.equipo;
      const teamTag: TeamSide = isLocal ? 'local' : 'visitor';
      const lineup = isLocal ? match.lineupLocal : match.lineupVisitor;
      if (lineup?.some(player => player.number === playerNumber)) return true;

      if (
        (getSubstitutionEvents(match.events) || []).some(
          event =>
            event.team === teamTag &&
            (event.playerIn === playerNumber ||
              event.playerOut === playerNumber),
        )
      ) {
        return true;
      }

      if (
        (getCardEvents(match.events) || []).some(
          event => event.team === teamTag && event.player === playerNumber,
        )
      ) {
        return true;
      }

      return (getGoalEvents(match.events) || []).some(event => {
        const playerTeam = this.getGoalPlayerTeam(event);
        return (
          playerTeam === teamTag &&
          (event.player === playerNumber || event.assist === playerNumber)
        );
      });
    });
  }

  private _playerKey(player: PlayerStats): string {
    return `${this.team.equipo}:${player.id ?? player.number}`;
  }

  // --- ESTADÍSTICAS Y PARTICIPACIONES ---

  private getPlayerStats() {
    if (!this.players) return;
    const statsMap = this.buildStatsMap(this.players);
    const appearances = getTeamPlayerAppearances(
      this.matchesList,
      this.team.equipo,
    );
    for (const player of statsMap.values()) {
      player.appearances = appearances.get(player.number) ?? [];
      player.gamesPlayed = player.appearances.length;
      player.minutesPlayed = player.appearances.reduce(
        (sum, row) => sum + row.minutes,
        0,
      );
    }
    for (const match of this.matchesList) {
      const isLocal = match.local === this.team.equipo;
      this.processGoals(statsMap, match, isLocal);
      this.processCards(statsMap, match, isLocal);
    }
    this.playersList = Array.from(statsMap.values());
    if (
      !this.playersList.some(
        player => this._playerKey(player) === this.expandedPlayerKey,
      )
    ) {
      this.expandedPlayerKey = null;
    }
  }

  private buildStatsMap(players: Player[]): Map<number, PlayerStats> {
    const statsMap: Map<number, PlayerStats> = new Map();
    for (const player of players) {
      statsMap.set(player.number, {
        id: player.id,
        number: player.number,
        name: player.name,
        position: player.position,
        gamesPlayed: 0,
        minutesPlayed: 0,
        appearances: [],
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        fullName: player.fullName,
        nationality: player.nationality,
        age: this.getAgeFromBirthDate(player.birthDate),
        ownGoals: 0,
        historical: player.historical,
        image: player.imgSrc || '',
        rawBirthDate: player.birthDate,
      });
    }
    return statsMap;
  }

  private _getResolvedPlayerImage(imgSrc?: string): string {
    return imgSrc ? this.imageSrcCache[imgSrc] ?? imgSrc : '';
  }

  private async _resolvePlayerImages(): Promise<void> {
    const pendingImages = this.playersList
      .map(player => player.image)
      .filter(
        (imgSrc): imgSrc is string =>
          Boolean(
            imgSrc &&
              imgSrc.includes('cldrsrcs.apilmx') &&
              !this.imageSrcCache[imgSrc],
          ),
      );

    if (pendingImages.length === 0) return;

    const resolvedEntries = await Promise.all(
      [...new Set(pendingImages)].map(async originalSrc => {
        const fileName = originalSrc.split('?rnd=')[0].split('/').pop();
        if (!fileName) return [originalSrc, originalSrc] as const;

        try {
          const downloadUrl = await getDownloadURL(ref(this.storage, fileName));
          return [originalSrc, downloadUrl] as const;
        } catch (error) {
          console.error(
            `Error fetching download URL for player image ${fileName}:`,
            error,
          );
          return [originalSrc, originalSrc] as const;
        }
      }),
    );

    this.imageSrcCache = {
      ...this.imageSrcCache,
      ...Object.fromEntries(resolvedEntries),
    };
  }

  private _getEditImagePreview(): string {
    if (this.editPastedImagePreviewUrl) {
      return this.editPastedImagePreviewUrl;
    }

    return this._getResolvedPlayerImage(this.editingPlayer?.image);
  }

  private _getImagePasteZoneClass() {
    return this._getEditImagePreview() ? 'has-image' : '';
  }

  private _getImageMessageClass() {
    return this.editImageError ? 'image-error' : 'image-help';
  }

  private _getClipboardButtonLabel() {
    return this.editIsReadingClipboardImage
      ? 'Leyendo...'
      : 'Leer portapapeles';
  }

  private _renderEditImagePreviewContent() {
    if (this._getEditImagePreview()) {
      return html`<img
        class="image-preview"
        src="${this._getEditImagePreview()}"
        alt="Vista previa de la foto del jugador"
      />`;
    }

    return html`<div>
      <md-icon>content_paste</md-icon>
      <p>Pega aquí la foto del jugador</p>
      <p class="image-help">
        En escritorio usa Ctrl+V o Cmd+V. En móvil usa el botón Leer
        portapapeles.
      </p>
    </div>`;
  }

  private async _handleEditImagePaste(event: ClipboardEvent) {
    const imageFile = event.clipboardData?.items
      ? Array.from(event.clipboardData.items).find(item =>
          item.type.startsWith('image/'),
        )
      : null;

    if (!imageFile) {
      this.editImageError = 'El portapapeles no contiene una imagen.';
      return;
    }

    const blob = imageFile.getAsFile();
    if (!blob) {
      this.editImageError = 'No fue posible leer la imagen pegada.';
      return;
    }

    event.preventDefault();
    await this._setEditPastedImage(blob);
  }

  private async _readEditImageFromClipboard() {
    this.editIsReadingClipboardImage = true;
    this.editImageError = '';

    try {
      const blob = await readImageFromClipboard();
      await this._setEditPastedImage(blob);
    } catch (error) {
      this.editImageError =
        error instanceof Error
          ? error.message
          : 'No fue posible leer la imagen del portapapeles.';
    } finally {
      this.editIsReadingClipboardImage = false;
    }
  }

  private async _handleEditImageFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this._setEditPastedImage(file);
  }

  private async _setEditPastedImage(blob: Blob) {
    try {
      await validatePlayerImageForPreview(blob);
    } catch (error) {
      this.editImageError = getPlayerImageErrorMessage(error);
      return;
    }
    this._revokeEditPreviewUrl();
    this.editPastedImageBlob = blob;
    this.editPastedImagePreviewUrl = URL.createObjectURL(blob);
    this.editImageError = '';
  }

  private readonly _clearEditPastedImage = () => {
    this._revokeEditPreviewUrl();
    this.editPastedImageBlob = null;
  };

  private _revokeEditPreviewUrl() {
    if (!this.editPastedImagePreviewUrl) {
      return;
    }

    URL.revokeObjectURL(this.editPastedImagePreviewUrl);
    this.editPastedImagePreviewUrl = '';
  }

  private getAgeFromBirthDate(birthDate: string | Date): string {
    const birthParts =
      typeof birthDate === 'string' ? birthDate.split('/') : [];
    let birth: Date;
    if (birthParts.length === 3) {
      const day = Number.parseInt(birthParts[0], 10);
      const month = Number.parseInt(birthParts[1], 10) - 1;
      const year = Number.parseInt(birthParts[2], 10);
      birth = new Date(year, month, day);
    } else if (birthDate instanceof Date) {
      birth = birthDate;
    } else {
      return 'N/A';
    }
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return `${age} años`;
  }

  private processGoals(
    statsMap: Map<number, PlayerStats>,
    match: Match,
    isLocal: boolean,
  ) {
    const teamTag = isLocal ? 'local' : 'visitor';
    for (const goal of getGoalEvents(match.events)) {
      const playerTeam = this.getGoalPlayerTeam(goal);
      if (playerTeam !== teamTag) continue;
      this.applyGoalToPlayer(statsMap, goal);
      this.applyAssistToPlayer(statsMap, goal);
    }
  }

  private getGoalPlayerTeam(goal: GoalMatchEvent): TeamSide {
    if (goal.ownGoal) return goal.team === 'local' ? 'visitor' : 'local';
    return goal.team as TeamSide;
  }

  private applyGoalToPlayer(
    statsMap: Map<number, PlayerStats>,
    goal: GoalMatchEvent,
  ) {
    const playerStats = statsMap.get(goal.player);
    if (!playerStats) return;
    if (goal.ownGoal) {
      playerStats.ownGoals += 1;
    } else {
      playerStats.goals += 1;
    }
  }

  private applyAssistToPlayer(
    statsMap: Map<number, PlayerStats>,
    goal: GoalMatchEvent,
  ) {
    if (!goal.assist) return;
    const assistStats = statsMap.get(goal.assist);
    if (assistStats) assistStats.assists += 1;
  }

  private processCards(
    statsMap: Map<number, PlayerStats>,
    match: Match,
    isLocal: boolean,
  ) {
    const teamTag = isLocal ? 'local' : 'visitor';
    for (const card of getCardEvents(match.events) || []) {
      if (card.team !== teamTag) continue;
      const playerStats = statsMap.get(card.player);
      if (!playerStats) continue;
      if (card.cardType === 'yellow') {
        playerStats.yellowCards += 1;
      } else if (card.cardType === 'red') {
        playerStats.redCards += 1;
      }
    }
  }
}
