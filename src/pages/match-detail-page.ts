import '@material/web/icon/icon.js';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/button/filled-button.js';
import { css, html, LitElement, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import '../components/cards-card.js';
import '../components/events-timeline.js';
import '../components/goals-card.js';
import '../components/lineups-card.js';
import '../components/substitutions-card.js';
import './team-page.js';
import styles from '../styles/liga-mx-hrlv-styles.js';
import {
  FirebaseUpdates,
  Match,
  MatchPublicationStatus,
  MatchEvent,
  MatchPeriod,
  PhaseMatchEvent,
  Player,
  PlayerTeam,
  TableEntry,
} from '../types/index.js';
import {
  formatDateDDMMYYYY,
  formatDateYYYYMMDD,
  replaceDateSeparator,
} from '../utils/dateUtils.js';
import { getTeamImage } from '../utils/imageUtils.js';
import { isLigaMxMatchId } from '../utils/officialLineups.js';
import {
  buildPhaseEvent,
  calculateSequenceForEditedEvent,
  calculateSequenceForNewEvent,
  dispatchEventMatchUpdated,
  formatMatchMinute,
  getAggregateScoreForSecondLeg,
  getPhaseEvents,
  hasDecisivePenaltyScore,
  sortMatchEvents,
} from '../utils/functionUtils.js';
import { LIGUILLA, REGULAR_SEASON_LAST_JORNADA } from '../utils/constants.js';
import {
  getActiveExtraTimePeriod,
  getLatestMatchPhase,
  getLiveMatchPeriodLabel,
  hasMatchStarted,
  isRegulationEndBeforeRecordedExtraTime,
  MATCH_PHASE_LABELS,
  resolveMatchStatus,
} from '../utils/matchStatus.js';
import { MdFilledTextField } from '@material/web/textfield/filled-text-field.js';
import { MdFilledSelect } from '@material/web/select/filled-select.js';

type TeamTableComparison = {
  team: TableEntry;
  position: number;
};

type MatchPhase = PhaseMatchEvent['phase'];
type PhaseClock = Pick<PhaseMatchEvent, 'minute' | 'period'>;
type PhaseSaveOptions = {
  clock?: PhaseClock;
  input?: MatchPhase;
  replace?: PhaseMatchEvent;
};

const PHASE_CLOCKS: Record<MatchPhase, PhaseClock> = {
  start: { minute: 0, period: '1T' },
  halftime: { minute: 45, period: '1T' },
  secondHalf: { minute: 46, period: '2T' },
  regulationEnd: { minute: 90, period: '2T' },
  extraTimeFirstHalf: { minute: 91, period: '1TE' },
  extraTimeHalftime: { minute: 105, period: '1TE' },
  extraTimeSecondHalf: { minute: 106, period: '2TE' },
  penalties: { minute: 120, period: '2TE' },
  fulltime: { minute: 90, period: '2T' },
};

const EXTRA_TIME_END: PhaseClock = { minute: 120, period: '2TE' };
const PENALTIES_END: PhaseClock = { minute: 120, period: 'PEN' };

@customElement('match-detail-page')
export class MatchDetailPage extends LitElement {
  static override readonly styles = [
    styles,
    css`
      :host {
        display: block;
        padding: 16px;
        width: 100%;
        box-sizing: border-box;
        /* Colores base para la página */
        --card-bg: var(--md-sys-color-surface, #ffffff);
        --header-bg: var(--md-sys-color-surface-container, #f8fafc);
        transform: none;
        opacity: 1;
        animation: slideIn 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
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
          transform: none;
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

      /* --- HEADER DEL PARTIDO (MARCADOR) --- */
      .match-header-card {
        background: var(--card-bg);
        border-radius: 20px;
        padding: 24px 16px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
        margin-bottom: 24px;
        position: relative;
        overflow: hidden;
        border: 1px solid var(--md-sys-color-outline-variant);
      }

      /* Efecto de fondo sutil para el header */
      .match-header-card::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 6px;
        background: var(--md-sys-color-primary);
      }

      /* Barra de navegación superior (Back & Edit) */
      .top-nav {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 16px;
      }

      .action-buttons {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        align-items: center;
        gap: 8px;
        background: var(--header-bg);
        border-radius: 24px;
        padding: 4px;
      }

      .desktop-back-button {
        display: none;
        position: sticky;
        top: 24px;
        left: 24px;
        z-index: 10;
        width: fit-content;
        margin-bottom: 12px;
        border-radius: 999px;
        background: color-mix(
          in srgb,
          var(--md-sys-color-surface, #ffffff) 92%,
          transparent
        );
        border: 1px solid var(--md-sys-color-outline-variant);
        box-shadow: 0 10px 24px rgba(15, 23, 42, 0.14);
        backdrop-filter: blur(10px);
      }

      .desktop-back-button md-icon-button {
        --md-icon-button-icon-color: var(--md-sys-color-on-surface);
        --md-icon-button-state-layer-size: 48px;
      }

      /* Duelo Principal */
      .duel-container {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 16px;
      }

      .team-side {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        flex: 1;
        border-radius: 12px;
        color: inherit;
        cursor: pointer;
        padding: 8px;
        text-decoration: none;
        transition:
          background-color 0.2s,
          transform 0.2s;
      }

      .team-side:hover,
      .team-side:focus-visible {
        background-color: var(--row-hover);
        outline: none;
      }

      .team-side:active {
        transform: scale(0.98);
      }

      .team-side img {
        width: 80px;
        height: 80px;
        object-fit: contain;
      }

      .team-name {
        font-size: 1.2rem;
        font-weight: bold;
        color: var(--md-sys-color-on-surface);
        text-align: center;
        line-height: 1.2;
      }

      /* El Marcador */
      .score-center {
        display: flex;
        flex-direction: column;
        align-items: center;
      }

      .score-numbers {
        font-size: 3.5rem;
        font-weight: 900;
        color: var(--md-sys-color-primary);
        letter-spacing: -2px;
        line-height: 1;
        background: var(--header-bg);
        padding: 8px 16px;
        border-radius: 16px;
      }

      .aggregate-score {
        margin-top: 8px;
        color: #475569;
        font-size: 0.9rem;
        font-weight: 800;
        line-height: 1;
        white-space: nowrap;
      }

      .match-progress {
        margin: 8px 0 0;
        max-width: 144px;
        color: var(--md-sys-color-on-surface-variant);
        font-size: 0.78rem;
        font-weight: 700;
        line-height: 1.4;
        text-align: center;
      }

      .match-resolution-note {
        margin-top: 8px;
        color: #475569;
        font-size: 0.78rem;
        font-weight: 800;
        line-height: 1.2;
        text-align: center;
      }

      /* Información de Tiempo y Lugar */
      .match-meta {
        display: flex;
        justify-content: center;
        gap: 24px;
        margin-top: 24px;
        font-size: 0.9rem;
        color: var(--md-sys-color-on-surface-variant);
        flex-wrap: wrap;
      }

      .meta-item {
        display: flex;
        align-items: center;
        gap: 6px;
        background: var(--header-bg);
        padding: 6px 12px;
        border-radius: 8px;
      }

      .table-comparison {
        max-width: 720px;
        margin: 16px auto 0;
        padding: 12px;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: stretch;
        gap: 12px;
        background: var(--header-bg);
        border-radius: 12px;
      }

      .table-comparison-team {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .table-comparison-team.local {
        align-items: flex-end;
        text-align: right;
      }

      .table-comparison-team.visitor {
        align-items: flex-start;
      }

      .table-team-name {
        max-width: 100%;
        color: var(--md-sys-color-on-surface);
        font-size: 0.95rem;
        font-weight: 800;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .table-team-record {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .table-comparison-team.local .table-team-record {
        justify-content: flex-end;
      }

      .table-stat {
        color: var(--md-sys-color-on-surface-variant);
        font-size: 0.78rem;
        font-weight: 700;
        white-space: nowrap;
      }

      .table-stat.strong {
        color: var(--md-sys-color-primary);
        font-size: 0.86rem;
        font-weight: 900;
      }

      .table-comparison-label {
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--md-sys-color-on-surface-variant);
        font-size: 0.72rem;
        font-weight: 800;
        text-transform: uppercase;
      }

      /* Modo Edición */
      .edit-form {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        justify-content: center;
        margin-top: 24px;
        padding-top: 24px;
        border-top: 1px dashed var(--md-sys-color-outline-variant);
      }
      .edit-form > * {
        flex: 1;
        min-width: 200px;
      }

      /* --- GRID DE COMPONENTES HIJOS --- */
      .match-components-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 24px;
      }

      @media (min-width: 1300px) {
        .match-components-grid {
          /* En escritorio: 2 columnas */
          grid-template-columns: 1fr 1fr;
          align-items: start;
        }

        /* La línea de tiempo siempre ocupa todo el ancho arriba */
        events-timeline {
          grid-column: 1 / -1;
        }

        /* Las alineaciones (que suelen ser largas) a la izquierda */
        lineups-card {
          grid-column: 1;
          grid-row: 2 / span 3; /* Ocupa varias filas hacia abajo */
          position: sticky;
          top: 80px;
          z-index: 1;
        }

        /* Los demás a la derecha apilados */
        goals-card {
          grid-column: 2;
          grid-row: 2;
        }
        cards-card {
          grid-column: 2;
          grid-row: 3;
        }
        substitutions-card {
          grid-column: 2;
          grid-row: 4;
        }
      }

      @media (min-width: 900px) {
        .desktop-back-button {
          display: block;
          margin-left: 8px;
        }
      }

      /* Ajustes móviles para escudos */
      @media (max-width: 600px) {
        .team-side img {
          width: 60px;
          height: 60px;
        }
        .score-numbers {
          font-size: 2.5rem;
        }
        .team-name {
          font-size: 1rem;
        }
        .match-meta {
          flex-direction: column;
          align-items: center;
          gap: 8px;
        }
        .table-comparison {
          grid-template-columns: 1fr;
          gap: 10px;
        }
        .table-comparison-label {
          order: -1;
        }
        .table-comparison-team,
        .table-comparison-team.local,
        .table-comparison-team.visitor {
          align-items: center;
          text-align: center;
        }
        .table-team-record,
        .table-comparison-team.local .table-team-record {
          justify-content: center;
        }
      }
    `,
  ];

  @property({ type: Object }) match: Match | null = null;
  @property({ type: Array }) matchesList: Match[] = [];
  @property({ type: Array }) table: TableEntry[] = [];
  @property({ type: Object }) players: PlayerTeam = new Map();
  @property({ type: Array }) teams: string[] = [];
  @property({ type: Array }) stadiums: string[] = [];
  @property({ type: Boolean }) isAdmin = false;
  @state() localPlayers: Player[] = [];
  @state() visitorPlayers: Player[] = [];
  @state() isEditing: boolean = false;
  @state() private editSaveState: 'idle' | 'saving' | 'error' | 'conflict' =
    'idle';
  @state() private editSaveMessage = '';
  @state() selectedTeam: string | null = null;

  // --- VARIABLES PARA EL GESTO DE DESLIZAR ---
  private touchStartX = 0;
  private touchStartY = 0;

  override connectedCallback() {
    super.connectedCallback();
    /* ¡OJO! Si ya tenías un connectedCallback (como en team-page), 
       solo agrégale estas dos líneas al que ya tienes: */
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

  private _updatePlayerLists() {
    if (!this.match || !this.teams.length) return;
    this.localPlayers =
      this.players.get(this.match.local.replaceAll('.', '')) || [];
    this.visitorPlayers =
      this.players.get(this.match.visitante.replaceAll('.', '')) || [];
  }

  protected override updated(_changedProperties: PropertyValues): void {
    if (_changedProperties.has('match')) {
      this.requestUpdate();
    }
  }

  override render() {
    if (!this.match) {
      return html`<p style="text-align:center; padding: 40px;">
        Cargando detalles del partido...
      </p>`;
    }

    if (this.selectedTeam) {
      const selectedTeamData = this._getTeamData(this.selectedTeam);
      if (selectedTeamData) {
        return html`
          <team-page
            .team=${selectedTeamData.team}
            .teamPosition=${selectedTeamData.position}
            .players=${
              this.players.get(this.selectedTeam.replaceAll('.', '')) || []
            }
            .matchesList=${this._getTeamMatches(this.selectedTeam)}
            .isAdmin=${this.isAdmin}
            @back=${this._backToMatchDetail}
          ></team-page>
        `;
      }
      this.selectedTeam = null;
    }

    this._updatePlayerLists();

    const { local, visitante, fecha, hora, estadio, golLocal, golVisitante } =
      this.match;
    const aggregateScore = getAggregateScoreForSecondLeg(
      this.match,
      this.matchesList,
    );
    const isFinalSecondLeg = this._isFinalSecondLeg();
    const finalAggregateTied =
      isFinalSecondLeg && aggregateScore
        ? aggregateScore.local === aggregateScore.visitante
        : null;
    const hasPenaltyScore = this._hasPenaltyScore();
    const tableComparison = this._getRegularSeasonTableComparison();
    const isPlayed = hasMatchStarted(this.match);
    const progressLabel = this._getMatchProgressLabel();
    const latestPhase = getLatestMatchPhase(this.match.events);
    const aggregateStatusMessage =
      finalAggregateTied && latestPhase?.phase === 'secondHalf'
        ? html`<div class="match-resolution-note">
            Si el empate global se mantiene al minuto 90, habrá tiempos extra.
          </div>`
        : '';

    const tableComparisonTemplate = tableComparison
      ? this._renderTableComparison(
          tableComparison.local,
          tableComparison.visitor,
        )
      : '';
    const localPenaltyValue =
      this.match.penaltyLocal == null ? '' : String(this.match.penaltyLocal);
    const visitorPenaltyValue =
      this.match.penaltyVisitante == null
        ? ''
        : String(this.match.penaltyVisitante);
    const penaltyFieldsTemplate = isFinalSecondLeg
      ? html`
          <md-filled-text-field
            label="Penales local"
            id="penaltyLocalInput"
            type="number"
            min="0"
            max="20"
            .value=${localPenaltyValue}
          ></md-filled-text-field>
          <md-filled-text-field
            label="Penales visitante"
            id="penaltyVisitanteInput"
            type="number"
            min="0"
            max="20"
            .value=${visitorPenaltyValue}
          ></md-filled-text-field>
        `
      : '';

    return html`
      <div class="desktop-back-button">
        <md-icon-button
          @click=${() => this._goBack()}
          aria-label="Volver al calendario"
          title="Volver al calendario"
        >
          <md-icon>arrow_back</md-icon>
        </md-icon-button>
      </div>

      <section class="match-header-card">
        <div class="top-nav">
          <md-icon-button @click=${() => this._goBack()} aria-label="Volver">
            <md-icon>arrow_back</md-icon>
          </md-icon-button>

          <div class="action-buttons">
            ${this.isAdmin
              ? this._renderPhaseControls(latestPhase, finalAggregateTied)
              : null}
            ${this._renderEditActions()}
          </div>
        </div>

        <div class="duel-container">
          <a
            class="team-side"
            href=${this._teamHref(local)}
            @click=${(event: MouseEvent) => this._onTeamLinkClick(event, local)}
            aria-label="Abrir detalle de ${local}"
          >
            ${getTeamImage(local)}
            <span class="team-name">${local}</span>
          </a>

          <div class="score-center">
            ${
              isPlayed
                ? html`<div class="score-numbers">
                    ${golLocal} - ${golVisitante}
                  </div>`
                : html`<div
                    class="score-numbers"
                    style="font-size: 2rem; color: var(--md-sys-color-on-surface-variant)"
                  >
                    VS
                  </div>`
            }
            ${progressLabel
              ? html`<p class="match-progress" role="status">${progressLabel}</p>`
              : ''}
            ${
              aggregateScore
                ? html`<div class="aggregate-score">
                    Global ${aggregateScore.local} - ${aggregateScore.visitante}
                  </div>`
                : ''
            }
            ${
              hasPenaltyScore
                ? html`<div class="aggregate-score">
                    Penales ${this.match.penaltyLocal} -
                    ${this.match.penaltyVisitante}
                  </div>`
                : aggregateStatusMessage
            }
          </div>

          <a
            class="team-side"
            href=${this._teamHref(visitante)}
            @click=${(event: MouseEvent) =>
              this._onTeamLinkClick(event, visitante)}
            aria-label="Abrir detalle de ${visitante}"
          >
            ${getTeamImage(visitante)}
            <span class="team-name">${visitante}</span>
          </a>
        </div>

        ${
          this.isEditing && this.isAdmin
            ? html`
                <div class="edit-form">
                  <md-filled-text-field
                    label="Fecha"
                    id="fechaInput"
                    type="date"
                    .value=${formatDateYYYYMMDD(fecha as Date)}
                  ></md-filled-text-field>
                  <md-filled-text-field
                    label="Hora"
                    id="horaInput"
                    type="time"
                    .value=${hora}
                  ></md-filled-text-field>
                  <md-filled-select
                    label="Estadio"
                    id="estadioSelect"
                    .value=${estadio}
                  >
                    ${this.stadiums.map(
                      stadium =>
                        html`<md-select-option
                          value="${stadium}"
                          ?selected=${stadium === estadio}
                        >
                          <div slot="headline">${stadium}</div>
                        </md-select-option>`,
                    )}
                  </md-filled-select>
                  <md-filled-select
                    label="Estado editorial"
                    id="statusSelect"
                    .value=${this.match.status || 'scheduled'}
                  >
                    <md-select-option value="scheduled">
                      <div slot="headline">Según cronología del partido</div>
                    </md-select-option>
                    <md-select-option value="postponed">
                      <div slot="headline">Pospuesto</div>
                    </md-select-option>
                    <md-select-option value="cancelled">
                      <div slot="headline">Cancelado</div>
                    </md-select-option>
                  </md-filled-select>
                  <md-filled-text-field
                    label="ID oficial de Liga MX"
                    id="ligaMxMatchIdInput"
                    inputmode="numeric"
                    .value=${this.match.ligaMxMatchId == null ? '' : String(this.match.ligaMxMatchId)}
                  ></md-filled-text-field>
                  ${penaltyFieldsTemplate}
                </div>
                ${
                  this.editSaveMessage
                    ? html`<p role="status" aria-live="polite" class="match-resolution-note">
                        ${this.editSaveMessage}
                      </p>`
                    : null
                }
              `
            : html`
                <div class="match-meta">
                  <div class="meta-item">
                    <md-icon style="font-size: 18px">calendar_today</md-icon>
                    ${formatDateDDMMYYYY(fecha as Date)}
                  </div>
                  <div class="meta-item">
                    <md-icon style="font-size: 18px">schedule</md-icon> ${hora} CDMX
                  </div>
                  <div class="meta-item">
                    <md-icon style="font-size: 18px">stadium</md-icon>
                    ${estadio}
                  </div>
                </div>
                ${
                  resolveMatchStatus(this.match) === 'postponed' ||
                  resolveMatchStatus(this.match) === 'cancelled'
                    ? html`<p class="match-meta" role="status">${
                        resolveMatchStatus(this.match) === 'postponed'
                          ? 'Partido pospuesto'
                          : 'Partido cancelado'
                      }</p>`
                    : ''
                }
                ${tableComparisonTemplate}
              `
        }
      </section>

      <div class="match-components-grid">
        <events-timeline
          .match=${this.match}
          .localPlayers=${this.localPlayers}
          .visitorPlayers=${this.visitorPlayers}
        ></events-timeline>

        <lineups-card
          .match=${this.match}
          .localPlayers=${this.localPlayers}
          .visitorPlayers=${this.visitorPlayers}
          .isAdmin=${this.isAdmin}
        ></lineups-card>

        <goals-card
          .match=${this.match}
          .localPlayers=${this.localPlayers}
          .visitorPlayers=${this.visitorPlayers}
          .isAdmin=${this.isAdmin}
        ></goals-card>

        <cards-card
          .match=${this.match}
          .localPlayers=${this.localPlayers}
          .visitorPlayers=${this.visitorPlayers}
          .isAdmin=${this.isAdmin}
        ></cards-card>

        <substitutions-card
          .match=${this.match}
          .localPlayers=${this.localPlayers}
          .visitorPlayers=${this.visitorPlayers}
          .isAdmin=${this.isAdmin}
        ></substitutions-card>
      </div>
    `;
  }

  private _getRegularSeasonTableComparison(): {
    local: TeamTableComparison;
    visitor: TeamTableComparison;
  } | null {
    if (!this.match || this.match.jornada > REGULAR_SEASON_LAST_JORNADA) {
      return null;
    }

    const localIndex = this.table.findIndex(
      team => team.equipo === this.match?.local,
    );
    const visitorIndex = this.table.findIndex(
      team => team.equipo === this.match?.visitante,
    );

    if (localIndex < 0 || visitorIndex < 0) {
      return null;
    }

    return {
      local: {
        team: this.table[localIndex],
        position: localIndex + 1,
      },
      visitor: {
        team: this.table[visitorIndex],
        position: visitorIndex + 1,
      },
    };
  }

  private _renderTableComparison(
    local: TeamTableComparison,
    visitor: TeamTableComparison,
  ) {
    return html`
      <div class="table-comparison" aria-label="Comparación en tabla general">
        ${this._renderTableComparisonTeam(local, 'local')}
        <div class="table-comparison-label">Tabla</div>
        ${this._renderTableComparisonTeam(visitor, 'visitor')}
      </div>
    `;
  }

  private _renderTableComparisonTeam(
    comparison: TeamTableComparison,
    side: 'local' | 'visitor',
  ) {
    const { team, position } = comparison;
    return html`
      <div class="table-comparison-team ${side}">
        <div class="table-team-name">${team.equipo}</div>
        <div class="table-team-record">
          <span class="table-stat strong">#${position}</span>
          <span class="table-stat strong">${team.pts} PTS</span>
          <span class="table-stat">JJ ${team.jj}</span>
          <span class="table-stat">DG ${team.dg}</span>
          <span class="table-stat">${team.jg}-${team.je}-${team.jp}</span>
        </div>
      </div>
    `;
  }

  private _getTeamData(teamName: string): TeamTableComparison | null {
    const teamIndex = this.table.findIndex(team => team.equipo === teamName);
    if (teamIndex < 0) return null;

    return {
      team: this.table[teamIndex],
      position: teamIndex + 1,
    };
  }

  private _getTeamMatches(teamName: string): Match[] {
    return this.matchesList.filter(
      match => match.local === teamName || match.visitante === teamName,
    );
  }

  private _showTeamPage(teamName: string) {
    if (!this._getTeamData(teamName)) return;
    this.selectedTeam = teamName;
    window.scrollTo(0, 0);
  }

  private readonly _backToMatchDetail = () => {
    this.selectedTeam = null;
  };

  private _onTeamLinkClick(event: MouseEvent, teamName: string) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    this._showTeamPage(teamName);
  }

  private _teamHref(teamName: string): string {
    return `?tab=Tabla%20General&team=${encodeURIComponent(teamName)}`;
  }

  private _goBack() {
    if (this.selectedTeam) {
      this._backToMatchDetail();
      return;
    }

    this.classList.add('closing');
    setTimeout(() => {
      this.dispatchEvent(
        new CustomEvent('back-to-calendar', { bubbles: true, composed: true }),
      );
    }, 250);
  }

  private editMatchInfo() {
    if (!this.isAdmin) return;
    if (!this.match) return;
    if (this.editSaveState === 'saving') return;

    const fechaInput = this.renderRoot.querySelector(
      '#fechaInput',
    ) as MdFilledTextField;
    const horaInput = this.renderRoot.querySelector(
      '#horaInput',
    ) as MdFilledTextField;
    const estadioSelect = this.renderRoot.querySelector(
      '#estadioSelect',
    ) as MdFilledSelect;
    const statusSelect = this.renderRoot.querySelector(
      '#statusSelect',
    ) as MdFilledSelect;
    const officialIdInput =
      this.renderRoot.querySelector<MdFilledTextField>('#ligaMxMatchIdInput')!;
    const officialIdText = officialIdInput.value.trim();
    const officialId = officialIdText ? Number(officialIdText) : null;
    if (officialIdText && (!/^\d+$/.test(officialIdText) || !isLigaMxMatchId(officialId))) {
      officialIdInput.setCustomValidity('Indica un ID oficial entero mayor que cero.');
      officialIdInput.reportValidity();
      return;
    }
    officialIdInput.setCustomValidity('');
    const parsedDate = fechaInput.value;
    const parsedTime = horaInput.value;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(parsedDate) ||
      !/^\d{2}:\d{2}$/.test(parsedTime)
    ) {
      fechaInput.setCustomValidity(parsedDate ? '' : 'La fecha es obligatoria');
      horaInput.setCustomValidity(parsedTime ? '' : 'La hora es obligatoria');
      fechaInput.reportValidity();
      horaInput.reportValidity();
      return;
    }
    fechaInput.setCustomValidity('');
    horaInput.setCustomValidity('');
    const updates: FirebaseUpdates = {};
    updates[`/matches/${this.match.idMatch}/fecha`] = replaceDateSeparator(
      fechaInput.value,
    );
    updates[`/matches/${this.match.idMatch}/hora`] = horaInput.value;
    updates[`/matches/${this.match.idMatch}/estadio`] =
      this._getStadiumSelectValue(estadioSelect);
    updates[`/matches/${this.match.idMatch}/status`] =
      statusSelect.value === 'scheduled'
        ? null
        : (statusSelect.value as MatchPublicationStatus);
    if ((this.match.ligaMxMatchId ?? null) !== officialId) {
      updates[`/matches/${this.match.idMatch}/ligaMxMatchId`] = officialId;
    }
    if (this._isFinalSecondLeg()) {
      const penaltyLocalInput = this.renderRoot.querySelector(
        '#penaltyLocalInput',
      ) as MdFilledTextField | null;
      const penaltyVisitanteInput = this.renderRoot.querySelector(
        '#penaltyVisitanteInput',
      ) as MdFilledTextField | null;
      updates[`/matches/${this.match.idMatch}/penaltyLocal`] =
        this._getPenaltyInputValue(penaltyLocalInput);
      updates[`/matches/${this.match.idMatch}/penaltyVisitante`] =
        this._getPenaltyInputValue(penaltyVisitanteInput);
    }
    this.editSaveState = 'saving';
    this.editSaveMessage = 'Guardando cambios del partido…';
    this.dispatchEvent(
      dispatchEventMatchUpdated(updates, result => {
        if (result.ok) {
          this.editSaveState = 'idle';
          this.editSaveMessage = '';
          this.isEditing = false;
          return;
        }
        this.editSaveState = result.code === 'conflict' ? 'conflict' : 'error';
        this.editSaveMessage =
          result.code === 'conflict'
            ? 'Hay cambios remotos. Revisa antes de volver a guardar.'
            : result.message || 'No se pudieron guardar los cambios del partido.';
      }),
    );
  }

  private _getPenaltyInputValue(
    input: MdFilledTextField | null,
  ): number | null {
    if (!input || input.value === '') return null;
    const value = Number(input.value);
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.floor(value);
  }

  private _getMatchProgressLabel(): string | null {
    if (!this.match) return null;
    const status = resolveMatchStatus(this.match);
    if (status === 'finished') return 'Finalizado';
    if (status !== 'live') return null;
    const periodLabel = getLiveMatchPeriodLabel(this.match);
    const extraPeriod = getActiveExtraTimePeriod(this.match);
    if (periodLabel && !['1T', '2T'].includes(periodLabel) && !extraPeriod)
      return periodLabel;

    const actions = sortMatchEvents(
      (this.match.events || []).filter(
        event =>
          event.type !== 'phase' && (!extraPeriod || event.period === extraPeriod),
      ),
    );
    const latestAction = actions[actions.length - 1];
    if (latestAction) {
      const minute = formatMatchMinute(
        latestAction.minute,
        latestAction.addedTime,
      ).replace(/'/g, '′');
      const actionLabel = `Último evento: ${minute}`;
      return extraPeriod ? `${periodLabel} · ${actionLabel}` : actionLabel;
    }
    return extraPeriod ? periodLabel : 'En juego';
  }

  private _renderEditActions() {
    if (!this.isAdmin) return null;

    if (this.isEditing) {
      return html`
        <md-icon-button
          @click=${this.editMatchInfo}
          ?disabled=${this.editSaveState === 'saving'}
          title=${this.editSaveState === 'saving' ? 'Guardando…' : 'Guardar'}
          ><md-icon>save</md-icon></md-icon-button
        >
        <md-icon-button
          @click=${() => {
            this.isEditing = false;
            this.editSaveState = 'idle';
            this.editSaveMessage = '';
          }}
          ?disabled=${this.editSaveState === 'saving'}
          title="Cancelar"
          ><md-icon>cancel</md-icon></md-icon-button
        >
      `;
    }

    return html`
      <md-icon-button
        @click=${() => (this.isEditing = true)}
        title="Editar información"
        ><md-icon>edit</md-icon></md-icon-button
      >
    `;
  }

  private _getStadiumSelectValue(estadioSelect: MdFilledSelect): string {
    if (estadioSelect.value) return estadioSelect.value;
    const selectedOption = estadioSelect.selectedOptions?.[0];
    if (!selectedOption) return this.match?.estadio || '';
    return selectedOption.value || selectedOption.textContent?.trim() || '';
  }

  private _renderPhaseControls(
    latest: PhaseMatchEvent | undefined,
    finalAggregateTied: boolean | null,
  ) {
    if (!latest) {
      return html`
        <md-icon-button
          id="startMatchButton"
          @click=${this.startMatch}
          title="Iniciar partido"
          aria-label="Iniciar partido"
        >
          <md-icon>play_circle</md-icon>
        </md-icon-button>
      `;
    }

    return html`
      ${this._renderPhaseActions(latest, finalAggregateTied)}
      ${this._renderUndoPhaseButton(latest)}
    `;
  }

  private _renderPhaseActions(
    latest: PhaseMatchEvent,
    finalAggregateTied: boolean | null,
  ) {
    switch (latest.phase) {
      case 'start':
        return this._renderBreakControls('halftime', 'Guardar medio tiempo');
      case 'halftime':
        return html`
          ${this._renderBreakControls('halftime', 'Actualizar medio tiempo', latest)}
          ${this._phaseButton('secondHalf', 'Iniciar segunda mitad', 'resume')}
        `;
      case 'secondHalf':
        return this._renderRegulationEndControls(finalAggregateTied);
      case 'regulationEnd':
        return html`
          ${this._renderAddedTime('regulationEnd', '2T', latest.addedTime)}
          ${this._phaseButton('regulationEnd', 'Actualizar fin del tiempo reglamentario', 'save', { input: 'regulationEnd' })}
          ${this._phaseButton('extraTimeFirstHalf', 'Iniciar primer tiempo extra', 'resume')}
        `;
      case 'extraTimeFirstHalf':
        return this._renderBreakControls('extraTimeHalftime', 'Guardar descanso de tiempo extra');
      case 'extraTimeHalftime':
        return html`
          ${this._renderBreakControls('extraTimeHalftime', 'Actualizar descanso de tiempo extra', latest)}
          ${this._phaseButton('extraTimeSecondHalf', 'Iniciar segundo tiempo extra', 'resume')}
        `;
      case 'extraTimeSecondHalf':
        return this._renderExtraTimeEndControls(finalAggregateTied);
      case 'penalties':
        return this.match && hasDecisivePenaltyScore(this.match)
          ? this._phaseButton('fulltime', 'Finalizar después de penales', 'stop_circle', { clock: PENALTIES_END })
          : html`<span class="match-resolution-note">Guarda el resultado de la tanda para finalizar.</span>`;
      case 'fulltime':
        if (latest.period === 'PEN') return null;
        if (latest.period === '2T' && this._isFinalSecondLeg()) {
          return this._renderRegulationEndControls(finalAggregateTied, latest);
        }
        return html`
          ${this._renderAddedTime('fulltime', latest.period, latest.addedTime)}
          ${this._phaseButton('fulltime', 'Actualizar tiempo completo', 'stop_circle', { input: 'fulltime' })}
        `;
    }
  }

  private _renderRegulationEndControls(
    aggregateTied: boolean | null,
    latest?: PhaseMatchEvent,
  ) {
    const decisivePenalties = this.match && hasDecisivePenaltyScore(this.match);
    const recordedExtraTime =
      this.match &&
      latest &&
      isRegulationEndBeforeRecordedExtraTime(this.match, latest);
    const canExtend =
      this._isFinalSecondLeg() &&
      !decisivePenalties &&
      (recordedExtraTime || aggregateTied !== false);

    return html`
      ${this._renderAddedTime('fulltime', '2T', latest?.addedTime)}
      ${!recordedExtraTime && (latest || aggregateTied !== true)
        ? this._phaseButton('fulltime', latest ? 'Actualizar tiempo completo' : 'Guardar tiempo completo', 'stop_circle', { input: 'fulltime' })
        : null}
      ${canExtend
        ? html`
            <md-filled-button
              @click=${() => this._savePhaseEvent('regulationEnd', { input: 'fulltime', replace: latest })}
            >
              Pasar a tiempos extra
            </md-filled-button>
          `
        : null}
    `;
  }

  private _renderExtraTimeEndControls(aggregateTied: boolean | null) {
    return html`
      ${this._renderAddedTime('fulltime', '2TE')}
      ${aggregateTied !== true
        ? this._phaseButton('fulltime', 'Finalizar tras tiempos extra', 'stop_circle', { clock: EXTRA_TIME_END, input: 'fulltime' })
        : null}
      ${aggregateTied !== false
        ? html`
            <md-filled-button @click=${() => this._savePhaseEvent('penalties', { input: 'fulltime' })}>
              Pasar a penales
            </md-filled-button>
          `
        : null}
    `;
  }

  private _renderBreakControls(phase: MatchPhase, label: string, existing?: PhaseMatchEvent) {
    return html`
      ${this._renderAddedTime(phase, PHASE_CLOCKS[phase].period, existing?.addedTime)}
      ${this._phaseButton(phase, label, 'pause_circle', { input: phase })}
    `;
  }

  private _renderAddedTime(phase: MatchPhase, period: MatchPeriod, value = 0) {
    return keyed(`${phase}-${period}`, html`
      <md-filled-text-field
        id=${`${phase}MinuteInput`}
        label="Minutos agregados"
        type="number"
        min="0"
        max="30"
        .value=${String(value || '')}
      ></md-filled-text-field>
    `);
  }

  private _phaseButton(
    phase: MatchPhase,
    label: string,
    icon: string,
    options: PhaseSaveOptions = {},
  ) {
    return html`
      <md-icon-button
        id=${`${phase}Button`}
        @click=${() => this._savePhaseEvent(phase, options)}
        title=${label}
        aria-label=${label}
      >
        <md-icon>${icon}</md-icon>
      </md-icon-button>
    `;
  }

  private _renderUndoPhaseButton(phaseEvent: PhaseMatchEvent) {
    if (!this._canUndoPhaseEvent(phaseEvent)) return null;
    const phaseLabel = this._phaseLabel(phaseEvent.phase);
    const label = `Deshacer ${phaseLabel}`;
    return html`
      <md-icon-button
        id="undoPhaseButton"
        @click=${() => this._undoLastPhaseEvent()}
        title=${label}
        aria-label=${label}
      >
        <md-icon>undo</md-icon>
      </md-icon-button>
    `;
  }

  private startMatch() {
    if (!this.isAdmin) return;
    if (!this.match) return;
    const updates: FirebaseUpdates = {};
    updates[`/matches/${this.match.idMatch}/golLocal`] = 0;
    updates[`/matches/${this.match.idMatch}/golVisitante`] = 0;
    updates[`/matches/${this.match.idMatch}/events`] =
      this._phaseEventsWithUpdate('start', PHASE_CLOCKS.start, 0);
    this.dispatchEvent(dispatchEventMatchUpdated(updates));
  }

  private _savePhaseEvent(phase: MatchPhase, options: PhaseSaveOptions) {
    if (!this.isAdmin || !this.match) return;
    const existing = options.replace || this._getExistingPhaseEvent(phase);
    const clock = options.clock || existing || PHASE_CLOCKS[phase];
    const input = options.input
      ? this.renderRoot.querySelector<MdFilledTextField>(`#${options.input}MinuteInput`)
      : null;
    const addedTime = Number(input?.value || 0);
    if (!Number.isSafeInteger(addedTime) || addedTime < 0 || addedTime > 30) {
      input?.reportValidity();
      return;
    }
    const updates: FirebaseUpdates = {
      [`/matches/${this.match.idMatch}/events`]: this._phaseEventsWithUpdate(
        phase,
        clock,
        addedTime,
        existing,
      ),
    };
    this.dispatchEvent(dispatchEventMatchUpdated(updates));
  }

  private _undoLastPhaseEvent() {
    if (!this.isAdmin) return;
    if (!this.match) return;
    const latestPhaseEvent = getLatestMatchPhase(this.match.events);
    if (!latestPhaseEvent) return;
    if (!this._canUndoPhaseEvent(latestPhaseEvent)) return;
    const phaseLabel = this._phaseLabel(latestPhaseEvent.phase);
    const confirmed = globalThis.confirm(
      `¿Seguro que deseas deshacer ${phaseLabel}?`,
    );
    if (!confirmed) return;

    const updates: FirebaseUpdates = {};
    updates[`/matches/${this.match.idMatch}/events`] = (
      this.match.events || []
    ).filter(event => event.id !== latestPhaseEvent.id);
    if (latestPhaseEvent.phase === 'start') {
      updates[`/matches/${this.match.idMatch}/golLocal`] = null;
      updates[`/matches/${this.match.idMatch}/golVisitante`] = null;
    }
    this.dispatchEvent(dispatchEventMatchUpdated(updates));
  }

  private _phaseEventsWithUpdate(
    phase: MatchPhase,
    { minute, period }: PhaseClock,
    addedTime: number,
    existing?: PhaseMatchEvent,
  ): MatchEvent[] {
    const nextPhaseEvent: PhaseMatchEvent = buildPhaseEvent({
      id: existing?.id || crypto.randomUUID(),
      phase,
      minute,
      period,
      addedTime,
      sequence: this._getPhaseSequence(phase, minute, addedTime, existing),
    });

    if (!existing) {
      return [...(this.match?.events || []), nextPhaseEvent];
    }

    return (this.match?.events || []).map(event =>
      event.id === existing.id ? nextPhaseEvent : event,
    );
  }

  private _getPhaseSequence(
    phase: MatchPhase,
    minute: number,
    addedTime: number,
    existing?: PhaseMatchEvent,
  ): number {
    if (phase === 'extraTimeFirstHalf' || phase === 'extraTimeSecondHalf')
      return 0;
    const events = this.match?.events || [];
    return existing
      ? calculateSequenceForEditedEvent(events, existing.id, minute, addedTime)
      : calculateSequenceForNewEvent(events, minute, addedTime);
  }

  private _getExistingPhaseEvent(phase: MatchPhase): PhaseMatchEvent | undefined {
    return getPhaseEvents(this.match?.events || []).find(
      event => event.phase === phase,
    );
  }

  private _phaseLabel(phase: MatchPhase): string {
    if (phase === 'secondHalf') return 'inicio de la segunda mitad';
    return MATCH_PHASE_LABELS[phase].toLowerCase();
  }

  private _canUndoPhaseEvent(phaseEvent: PhaseMatchEvent): boolean {
    if (phaseEvent.phase !== 'start') return true;
    return !(this.match?.events || []).some(event => event.type !== 'phase');
  }

  private _isFinalSecondLeg(): boolean {
    return this.match?.idMatch === LIGUILLA.final.vuelta.id;
  }

  private _hasPenaltyScore(): boolean {
    return (
      typeof this.match?.penaltyLocal === 'number' &&
      Number.isFinite(this.match.penaltyLocal) &&
      typeof this.match?.penaltyVisitante === 'number' &&
      Number.isFinite(this.match.penaltyVisitante)
    );
  }

}
