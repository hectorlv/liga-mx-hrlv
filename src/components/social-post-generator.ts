import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/icon/icon.js';
import { css, html, LitElement, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import {
  readSocialSession,
  writeSocialSession,
} from '../social/social-session.js';
import * as teamImages from '../assets/images/index.js';
import { Match, PlayerTeam, TableEntry } from '../types/index.js';
import { LOGOS } from '../utils/constants.js';
import {
  EDITORIAL_TOURNAMENT,
  REGULAR_SEASON_LAST_JORNADA,
} from '../utils/tournamentRules.js';
import {
  DEFAULT_SOCIAL_PRESENTATION,
  SOCIAL_COLORS,
  SOCIAL_CONFIG,
  SocialPresentationOptions,
  TemplateId,
} from '../social/social-config.js';
import {
  buildRenderResult,
  buildSocialBioUrl,
  buildSocialCopy,
  buildTrackingUrl,
  buildXThreadCopy,
  dateKey,
  defaultSocialJornada,
  dailyMatchesVariant,
  formatMatchCount,
  formatSocialDate,
  formatSocialRound,
  formatGraphicKickoff,
  groupMatchesByDay,
  latestPlayedJornada,
  resolveMatchStatus,
  resolveMatchScorers,
  resolveSocialLineup,
  sortAndDeduplicateMatches,
  selectStandingsRange,
  selectTemplateMatches,
  SocialImageInput,
  SocialCopyTone,
  SocialPlatform,
  templateLabel,
} from '../social/social-utils.js';

const teamImageMap = teamImages as unknown as Record<string, string>;
const DAY_TEMPLATES = new Set<TemplateId>(['day-preview', 'day-results']);

@customElement('social-post-generator')
export class SocialPostGenerator extends LitElement {
  static override readonly styles = css`
    :host {
      display: block;
      margin: 0 auto 28px;
      max-width: 1180px;
    }
    .generator {
      overflow: hidden;
      border: 1px solid rgba(74, 222, 128, 0.24);
      border-radius: 22px;
      background: linear-gradient(140deg, #0b1120, #172238);
      box-shadow: 0 20px 42px rgba(2, 6, 23, 0.28);
      color: #e2e8f0;
    }
    .content {
      display: grid;
      grid-template-columns: minmax(278px, 0.78fr) minmax(0, 1.22fr);
    }
    .controls {
      padding: 28px;
      border-right: 1px solid rgba(203, 213, 225, 0.14);
    }
    .eyebrow {
      margin: 0 0 9px;
      color: #4ade80;
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: 0.16em;
      text-transform: uppercase;
    }
    h2 {
      margin: 0;
      color: #fff;
      font-size: clamp(1.5rem, 2.5vw, 2rem);
      line-height: 1;
    }
    .description {
      margin: 12px 0 20px;
      color: #b6c4d5;
      font-size: 0.9rem;
      line-height: 1.45;
    }
    label {
      display: block;
      margin: 15px 0 7px;
      color: #dbe7f4;
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    select,
    input,
    textarea {
      box-sizing: border-box;
      width: 100%;
      border: 1px solid rgba(203, 213, 225, 0.24);
      border-radius: 10px;
      background: rgba(2, 6, 23, 0.45);
      color: #f8fafc;
      font: inherit;
    }
    select,
    input {
      min-height: 42px;
      padding: 0 10px;
    }
    textarea {
      min-height: 126px;
      padding: 10px;
      resize: vertical;
      font:
        0.76rem/1.45 ui-monospace,
        SFMono-Regular,
        Menlo,
        monospace;
    }
    md-filled-button,
    md-outlined-button {
      width: 100%;
      margin-top: 12px;
    }
    md-filled-button {
      --md-filled-button-container-color: #4ade80;
      --md-filled-button-label-text-color: #052e16;
    }
    md-outlined-button {
      --md-outlined-button-outline-color: rgba(134, 239, 172, 0.55);
      --md-outlined-button-label-text-color: #bbf7d0;
    }
    .copy-panel {
      margin-top: 22px;
      padding-top: 18px;
      border-top: 1px solid rgba(203, 213, 225, 0.14);
    }
    summary {
      cursor: pointer;
      color: #bbf7d0;
      font-weight: 800;
      padding: 4px 0 14px;
    }
    summary:focus-visible {
      outline: 2px solid #4ade80;
      outline-offset: 4px;
    }
    .copy-panel h3 {
      margin: 0 0 6px;
      font-size: 1rem;
    }
    .copy-panel p,
    .hint {
      margin: 0 0 10px;
      color: #9fb1c6;
      font-size: 0.8rem;
      line-height: 1.4;
    }
    .copy-status {
      min-height: 1.2em;
      margin-top: 9px !important;
      color: #86efac !important;
      font-weight: 700;
    }
    .copy-toolbar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 10px;
      align-items: end;
      margin: 16px 0 4px;
    }
    .copy-toolbar label {
      margin: 0 0 7px;
    }
    .copy-toolbar md-outlined-button {
      width: auto;
      margin: 0;
    }
    .instagram-workflow {
      margin: 16px 0;
      padding: 14px;
      border: 1px solid rgba(244, 114, 182, 0.42);
      border-radius: 12px;
      background: linear-gradient(
        135deg,
        rgba(190, 24, 93, 0.2),
        rgba(88, 28, 135, 0.18)
      );
    }
    .instagram-workflow h4 {
      margin: 0 0 6px;
      color: #fce7f3;
      font-size: 0.82rem;
      letter-spacing: 0.04em;
    }
    .instagram-workflow p {
      margin-bottom: 0;
    }
    .instagram-workflow md-filled-button {
      --md-filled-button-container-color: #fce7f3;
      --md-filled-button-label-text-color: #500724;
    }
    .x-workflow {
      margin: 16px 0;
      padding: 14px;
      border: 1px solid rgba(96, 165, 250, 0.38);
      border-radius: 12px;
      background: linear-gradient(
        135deg,
        rgba(30, 64, 175, 0.2),
        rgba(2, 6, 23, 0.28)
      );
    }
    .x-workflow h4 {
      margin: 0 0 6px;
      color: #dbeafe;
      font-size: 0.82rem;
      letter-spacing: 0.04em;
    }
    .x-workflow p {
      margin-bottom: 0;
    }
    .x-workflow md-filled-button {
      --md-filled-button-container-color: #dbeafe;
      --md-filled-button-label-text-color: #0f172a;
    }
    .presentation-options {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      margin-top: 18px;
      padding-top: 16px;
      border-top: 1px solid rgba(203, 213, 225, 0.14);
    }
    .presentation-options h3 {
      grid-column: 1 / -1;
      margin: 0;
      color: #dbe7f4;
      font-size: 0.72rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .presentation-options label {
      display: flex;
      align-items: center;
      gap: 7px;
      margin: 0;
      color: #b6c4d5;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: normal;
      text-transform: none;
    }
    .presentation-options input[type='checkbox'] {
      width: 16px;
      min-height: 16px;
      margin: 0;
      accent-color: #4ade80;
    }
    .theme-label {
      grid-column: 1 / -1;
      margin: 3px 0 0;
      color: #94a3b8;
      font-size: 0.72rem;
    }
    .validation {
      margin: 14px 0 0;
      padding: 10px;
      border: 1px solid rgba(251, 146, 60, 0.45);
      border-radius: 10px;
      background: rgba(124, 45, 18, 0.25);
      color: #fed7aa;
      font-size: 0.78rem;
      line-height: 1.35;
    }
    .preview {
      display: grid;
      min-width: 0;
      place-items: center;
      padding: 28px;
      background:
        radial-gradient(
          circle at 80% 5%,
          rgba(74, 222, 128, 0.09),
          transparent 32%
        ),
        #0b1120;
    }
    canvas {
      display: block;
      width: min(100%, 560px);
      height: auto;
      border-radius: 13px;
      background: #0f172a;
      box-shadow: 0 18px 36px rgba(0, 0, 0, 0.38);
    }
    @media (max-width: 820px) {
      .content {
        grid-template-columns: 1fr;
      }
      .controls {
        border-right: 0;
        border-bottom: 1px solid rgba(203, 213, 225, 0.14);
      }
      .copy-toolbar {
        grid-template-columns: 1fr;
      }
      .copy-toolbar md-outlined-button {
        width: 100%;
      }
    }
  `;

  @property({ type: Array }) matchesList: Match[] = [];
  @property({ type: Array }) table: TableEntry[] = [];
  @property({ type: Object }) players: PlayerTeam = new Map();
  @state() private template: TemplateId = 'round-preview';
  @state() private platform: SocialPlatform = 'instagram';
  @state() private jornada?: number;
  @state() private dateSelection?: string;
  @state() private matchId?: number;
  @state() private copyStatus = '';
  @state() private copyTone: SocialCopyTone = 'informative';
  @state() private copyDraft?: string;
  @state() private isDrawing = true;
  @state() private presentation: SocialPresentationOptions = {
    ...DEFAULT_SOCIAL_PRESENTATION,
  };
  @query('canvas') private readonly canvas?: HTMLCanvasElement;
  private readonly imageCache = new Map<
    string,
    Promise<HTMLImageElement | undefined>
  >();
  private drawVersion = 0;
  private committedDrawVersion = -1;
  private activeDraw?: Promise<void>;

  private copyContext: string;

  constructor() {
    super();
    Object.assign(this, readSocialSession());
    if (this.template === 'match-preview') this.platform = 'x';
    this.copyContext = this._copyContext();
  }

  override updated(changed: PropertyValues) {
    if (changed.has('matchesList')) this._syncSelection();
    if (this.template === 'match-preview') this.platform = 'x';
    const context = this._copyContext();
    if (context !== this.copyContext) {
      this.copyContext = context;
      this.copyDraft = undefined;
    }
    if (
      changed.has('matchesList') ||
      changed.has('table') ||
      changed.has('template') ||
      changed.has('jornada') ||
      changed.has('dateSelection') ||
      changed.has('matchId') ||
      changed.has('players') ||
      changed.has('presentation')
    )
      this._requestDraw();
    this._saveSession();
  }

  private _copyContext(): string {
    return JSON.stringify([
      this.template,
      this.platform,
      this.template === 'standings' ? undefined : this.jornada,
      DAY_TEMPLATES.has(this.template) ? this.dateSelection : undefined,
      ['match-summary', 'match-preview'].includes(this.template)
        ? this.matchId
        : undefined,
      this.copyTone,
    ]);
  }

  private _saveSession() {
    // La lista vacía inicial no invalida ni reemplaza una sesión recuperada.
    if (!this.matchesList.length) return;
    writeSocialSession({
      template: this.template,
      platform: this.platform,
      jornada: this.jornada,
      dateSelection: this.dateSelection,
      matchId: this.matchId,
      presentation: this.presentation,
      copyTone: this.copyTone,
      copyDraft: this.copyDraft,
    });
  }

  override render() {
    const input = this._input();
    const result = buildRenderResult(input);
    const xThread = buildXThreadCopy(input, this.copyTone);
    const generatedCopy =
      this.platform === 'x'
        ? xThread.post
        : buildSocialCopy(input, this.platform, { tone: this.copyTone });
    const copy = this.copyDraft ?? generatedCopy;
    const isDay = DAY_TEMPLATES.has(this.template);
    const isMatchSummary = this.template === 'match-summary';
    const isMatchPreview = this.template === 'match-preview';
    const dates = this._datesForJornada();
    const dateString = (value: string) => `${value}T12:00:00`;
    const showDateSelector = isDay
      ? html` <label for="date">Día</label>
          <select id="date" @change=${this._onDateChange}>
            ${dates.map(value => {
              const selected = value === this.dateSelection;
              const formattedDate = formatSocialDate(dateString(value));
              return html`<option value=${value} ?selected=${selected}>
                ${formattedDate}
              </option>`;
            })}
          </select>`
      : '';
    return html` <section
      class="generator"
      aria-label="Generador editorial para redes"
    >
      <div class="content">
        <div class="controls">
          <p class="eyebrow">Administración · Redes</p>
          <h2>Mesa editorial</h2>
          <p class="description">
            Elige y descarga una imagen 4:5 con los datos actuales para
            acompañar tus publicaciones de ChatGPT.
          </p>
          <label for="template">Plantilla</label>
          <select id="template" @change=${this._onTemplateChange}>
            <option
              value="round-preview"
              ?selected=${this.template === 'round-preview'}
            >
              Previa completa de jornada
            </option>
            <option
              value="day-preview"
              ?selected=${this.template === 'day-preview'}
            >
              Previa de partidos del día
            </option>
            <option
              value="day-results"
              ?selected=${this.template === 'day-results'}
            >
              Resultados del día
            </option>
            <option
              value="standings"
              ?selected=${this.template === 'standings'}
            >
              Tabla general
            </option>
            <option
              value="round-results"
              ?selected=${this.template === 'round-results'}
            >
              Resultados completos de jornada
            </option>
            <option
              value="match-summary"
              ?selected=${this.template === 'match-summary'}
            >
              Resumen final por partido
            </option>
            <option value="match-preview" ?selected=${isMatchPreview}>
              Previa con alineaciones · X
            </option>
          </select>
          ${
            this.template === 'standings'
              ? ''
              : html`
                  <label for="jornada">Jornada</label>
                  <select id="jornada" @change=${this._onJornadaChange}>
                    ${this._jornadas().map(value => html`<option value=${value} ?selected=${value === this.jornada}>${formatSocialRound(value)}</option>`)}
                  </select>
                  ${showDateSelector}
                  ${
                    isMatchSummary || isMatchPreview
                      ? html`<label for="match"
                            >${isMatchPreview ? 'Partido' : 'Partido finalizado'}</label
                          >
                          <select id="match" @change=${this._onMatchChange}>
                            ${this._selectableMatches().map(match => html`<option value=${match.idMatch} ?selected=${match.idMatch === this.matchId}>${match.local} ${isMatchPreview ? 'vs' : `${match.golLocal}–${match.golVisitante}`} ${match.visitante}</option>`)}
                          </select>`
                      : ''
                  }
                `
          }
          <div class="presentation-options">
            <h3>Presentación</h3>
            ${
              this.template === 'standings'
                ? html` <label for="standings-range">Rango de tabla</label>
                    <select
                      id="standings-range"
                      @change=${this._onStandingsRangeChange}
                    >
                      <option
                        value="all"
                        ?selected=${this.presentation.standingsRange === 'all'}
                      >
                        Completa · 1–18
                      </option>
                      <option
                        value="top"
                        ?selected=${this.presentation.standingsRange === 'top'}
                      >
                        Parte alta · 1–8 (zona de liguilla)
                      </option>
                      <option
                        value="bottom"
                        ?selected=${this.presentation.standingsRange === 'bottom'}
                      >
                        Parte baja · 9–18 (fuera de liguilla)
                      </option>
                    </select>`
                : ''
            }
            <label
              ><input
                data-presentation="showDomain"
                type="checkbox"
                .checked=${this.presentation.showDomain}
                @change=${this._onPresentationToggle}
              />Dominio</label
            >
            <label
              ><input
                data-presentation="showHandle"
                type="checkbox"
                .checked=${this.presentation.showHandle}
                @change=${this._onPresentationToggle}
              />Usuario</label
            >
            <label
              ><input
                data-presentation="showGrid"
                type="checkbox"
                .checked=${this.presentation.showGrid}
                @change=${this._onPresentationToggle}
              />Cuadrícula</label
            >
            <p class="theme-label">Tema: ${SOCIAL_CONFIG.theme}</p>
          </div>
          <md-filled-button
            ?disabled=${
              result.errors.length > 0 ||
              this.isDrawing ||
              this.committedDrawVersion !== this.drawVersion
            }
            @click=${this._download}
          >
            <md-icon slot="icon">download</md-icon> Descargar PNG
          </md-filled-button>
          ${result.errors.map(error => html`<p class="validation">${error}</p>`)}
          <div class="copy-panel">
            <label for="alt-text">Descripción alternativa</label>
            <textarea
              id="alt-text"
              aria-label="Descripción alternativa"
              readonly
              .value=${result.alt}
            ></textarea>
            <md-outlined-button
              @click=${() => this._copy(result.alt, 'Descripción alternativa copiada.')}
              ><md-icon slot="icon">accessibility_new</md-icon>Copiar
              alt</md-outlined-button
            >
          </div>
          <details class="copy-panel">
            <summary>Copies de respaldo</summary>
            <p>
              Usa estos textos si necesitas una alternativa a tus copies de
              ChatGPT.
            </p>
            <label for="platform">Copy para</label>
            <select
              id="platform"
              ?disabled=${isMatchPreview}
              @change=${this._onPlatformChange}
            >
              <option
                value="instagram"
                ?selected=${this.platform === 'instagram'}
              >
                Instagram · 1080 × 1350
              </option>
              <option value="x" ?selected=${this.platform === 'x'}>
                X · 1080 × 1350
              </option>
            </select>
            <p class="hint">
              ${isMatchPreview ? 'Esta plantilla es exclusiva de X.' : 'La red seleccionada cambia únicamente los textos de respaldo.'}
            </p>

            <div class="copy-toolbar">
              <div>
                <label for="copy-tone">Enfoque del copy</label>
                <select id="copy-tone" @change=${this._onCopyToneChange}>
                  <option
                    value="informative"
                    ?selected=${this.copyTone === 'informative'}
                  >
                    Informativo
                  </option>
                  <option
                    value="rhythm"
                    ?selected=${this.copyTone === 'rhythm'}
                  >
                    Ritmo
                  </option>
                  <option value="data" ?selected=${this.copyTone === 'data'}>
                    Datos
                  </option>
                  <option
                    value="conversation"
                    ?selected=${this.copyTone === 'conversation'}
                  >
                    Conversación
                  </option>
                </select>
              </div>
              <md-outlined-button @click=${this._resetCopyDraft}
                ><md-icon slot="icon">refresh</md-icon
                >Restablecer</md-outlined-button
              >
            </div>
            ${
              this.platform === 'x'
                ? html`
                    <h3>Hilo para X</h3>
                    <p>
                      La imagen y el copy van primero; el enlace queda siempre
                      como respuesta.
                    </p>
                    <label for="x-post"
                      >Post 1 · Imagen y copy (${copy.length}/280)</label
                    >
                    <textarea
                      id="x-post"
                      aria-label="Primer post para X"
                      .value=${copy}
                      @input=${this._onCopyDraftInput}
                    ></textarea>
                    <md-outlined-button
                      @click=${() => this._copy(copy, 'Primer post copiado.')}
                      ><md-icon slot="icon">content_copy</md-icon>Copiar post
                      1</md-outlined-button
                    >
                    <div class="x-workflow">
                      <h4>Publicación asistida</h4>
                      <p>
                        Abre X con el copy, descarga el PNG y deja el enlace
                        listo para responder después de publicar.
                      </p>
                      <md-filled-button
                        ?disabled=${
                          result.errors.length > 0 ||
                          this.isDrawing ||
                          this.committedDrawVersion !== this.drawVersion ||
                          copy.length > 280
                        }
                        @click=${() => this._prepareXThread(copy, xThread.reply)}
                        ><md-icon slot="icon">open_in_new</md-icon>Preparar
                        publicación en X</md-filled-button
                      >
                    </div>
                    <label for="x-reply">Respuesta · Enlace</label>
                    <textarea
                      id="x-reply"
                      aria-label="Segundo post para X"
                      readonly
                      .value=${xThread.reply}
                    ></textarea>
                    <md-outlined-button
                      @click=${() => this._copy(xThread.reply, 'Respuesta con enlace copiada.')}
                      ><md-icon slot="icon">content_copy</md-icon>Copiar
                      respuesta</md-outlined-button
                    >
                    ${
                      copy.length > 280
                        ? html`<p class="validation">
                            El copy principal rebasa 280 caracteres. Edita o
                            reduce el contenido antes de abrir X.
                          </p>`
                        : ''
                    }
                  `
                : html`
                    <h3>Texto para publicar</h3>
                    <textarea
                      aria-label="Texto listo para publicar"
                      .value=${copy}
                      @input=${this._onCopyDraftInput}
                    ></textarea>
                    <md-outlined-button
                      @click=${() => this._copy(copy, 'Texto copiado.')}
                      ><md-icon slot="icon">content_copy</md-icon>Copiar
                      texto</md-outlined-button
                    >
                    ${
                      this._supportsInstagramShare()
                        ? html`
                            <div class="instagram-workflow">
                              <h4>Compartir para Instagram</h4>
                              <p>
                                Abre el menú de compartir del dispositivo con el
                                PNG y este copy. Instagram decide si conserva el
                                texto.
                              </p>
                              <md-filled-button
                                ?disabled=${
                                  result.errors.length > 0 ||
                                  this.isDrawing ||
                                  this.committedDrawVersion !== this.drawVersion
                                }
                                @click=${() => this._shareInstagram(copy)}
                                ><md-icon slot="icon">ios_share</md-icon
                                >Compartir para Instagram</md-filled-button
                              >
                            </div>
                          `
                        : html`<p class="hint">
                            Para compartir la imagen desde Instagram, usa un
                            navegador móvil compatible. Puedes descargar el PNG
                            y copiar este texto como alternativa.
                          </p>`
                    }
                  `
            }
            ${
              this.platform === 'instagram'
                ? html`
                    <label for="bio-link">Enlace permanente de la bio</label>
                    <input
                      id="bio-link"
                      readonly
                      .value=${buildSocialBioUrl()}
                    />
                    <md-outlined-button
                      @click=${() => this._copy(buildSocialBioUrl(), 'Enlace de bio copiado.')}
                    >
                      <md-icon slot="icon">link</md-icon>Copiar enlace de bio
                    </md-outlined-button>
                  `
                : ''
            }
            <label for="tracking-link"
              >${this.platform === 'instagram' ? 'Enlace de seguimiento (Stories)' : 'Enlace de seguimiento'}</label
            >
            <input
              id="tracking-link"
              readonly
              .value=${buildTrackingUrl(input, this.platform)}
            />
            <md-outlined-button
              @click=${() => this._copy(buildTrackingUrl(input, this.platform), 'Enlace copiado.')}
              ><md-icon slot="icon">link</md-icon>Copiar
              enlace</md-outlined-button
            >
          </details>
          <p class="copy-status" aria-live="polite">${this.copyStatus}</p>
        </div>
        <div class="preview">
          <canvas aria-label="Vista previa de la publicación social"></canvas>
        </div>
      </div>
    </section>`;
  }

  private _input(): SocialImageInput {
    return {
      template: this.template,
      matches: this.matchesList,
      standings: this.table,
      matchId: ['match-summary', 'match-preview'].includes(this.template)
        ? this.matchId
        : undefined,
      players: this.players,
      jornada:
        this.template === 'standings'
          ? latestPlayedJornada(
              this.matchesList.filter(
                match => match.jornada <= REGULAR_SEASON_LAST_JORNADA,
              ),
            )
          : this.jornada,
      dateKey: DAY_TEMPLATES.has(this.template)
        ? this.dateSelection
        : undefined,
      presentation: this.presentation,
    };
  }

  private _jornadas(): number[] {
    return [...new Set(this.matchesList.map(match => match.jornada))]
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
  }
  private _datesForJornada(): string[] {
    return [
      ...new Set(
        this.matchesList
          .filter(match => match.jornada === this.jornada)
          .map(match => dateKey(match.fecha)),
      ),
    ]
      .filter(value => value !== '')
      .sort((a, b) => a.localeCompare(b));
  }
  private _syncSelection() {
    if (!this.matchesList.length) return;
    const jornadas = this._jornadas();
    if (!this.jornada || !jornadas.includes(this.jornada))
      this.jornada = defaultSocialJornada(this.matchesList);
    const dates = this._datesForJornada();
    if (!this.dateSelection || !dates.includes(this.dateSelection))
      this.dateSelection = dates[0];
    this._syncMatchSelection();
  }
  private _summaryMatches(): Match[] {
    return selectTemplateMatches({
      ...this._input(),
      template: 'round-results',
      matchId: undefined,
    }).filter(
      match =>
        resolveMatchStatus(match) === 'finished' &&
        Number.isFinite(match.golLocal) &&
        Number.isFinite(match.golVisitante),
    );
  }
  private _selectableMatches(): Match[] {
    return this.template === 'match-preview'
      ? sortAndDeduplicateMatches(this.matchesList).filter(
          match => match.jornada === this.jornada,
        )
      : this._summaryMatches();
  }
  private _syncMatchSelection() {
    if (!['match-summary', 'match-preview'].includes(this.template)) return;
    const matches = this._selectableMatches();
    if (
      this.matchId == null ||
      !matches.some(match => match.idMatch === this.matchId)
    )
      this.matchId = matches[0]?.idMatch;
  }
  private _onTemplateChange(event: Event) {
    this.template = (event.target as HTMLSelectElement).value as TemplateId;
    if (this.template === 'match-preview') this.platform = 'x';
    this._syncMatchSelection();
  }
  private _onJornadaChange(event: Event) {
    this.jornada = Number((event.target as HTMLSelectElement).value);
    this.dateSelection = this._datesForJornada()[0];
    this._syncMatchSelection();
  }
  private _onMatchChange(event: Event) {
    this.matchId = Number((event.target as HTMLSelectElement).value);
  }
  private _onDateChange(event: Event) {
    this.dateSelection = (event.target as HTMLSelectElement).value;
  }
  private _onPlatformChange(event: Event) {
    this.platform =
      this.template === 'match-preview'
        ? 'x'
        : ((event.target as HTMLSelectElement).value as SocialPlatform);
  }
  private _onCopyToneChange(event: Event) {
    this.copyTone = (event.target as HTMLSelectElement).value as SocialCopyTone;
  }
  private _onCopyDraftInput(event: Event) {
    this.copyDraft = (event.target as HTMLTextAreaElement).value;
  }
  private _generatedCopy(input = this._input()) {
    const xThread = buildXThreadCopy(input, this.copyTone);
    return this.platform === 'x'
      ? xThread.post
      : buildSocialCopy(input, this.platform, { tone: this.copyTone });
  }
  private _resetCopyDraft = () => {
    this.copyDraft = this._generatedCopy();
  };
  private _supportsInstagramShare() {
    if (
      this.platform !== 'instagram' ||
      !navigator.share ||
      !navigator.canShare ||
      typeof File === 'undefined'
    ) {
      return false;
    }
    return navigator.canShare({
      files: [new File([''], 'liga-mx-hrlv.png', { type: 'image/png' })],
    });
  }
  private _onStandingsRangeChange(event: Event) {
    this.presentation = {
      ...this.presentation,
      standingsRange: (event.target as HTMLSelectElement)
        .value as SocialPresentationOptions['standingsRange'],
    };
  }
  private _onPresentationToggle(event: Event) {
    const input = event.target as HTMLInputElement;
    const presentationKey = input.dataset.presentation as
      | keyof Pick<
          SocialPresentationOptions,
          'showDomain' | 'showHandle' | 'showGrid'
        >
      | undefined;
    if (!presentationKey) return;
    this.presentation = {
      ...this.presentation,
      [presentationKey]: input.checked,
    };
  }

  private _requestDraw() {
    const draw = this._draw();
    this.activeDraw = draw;
  }

  private async _draw() {
    const target = this.canvas;
    if (!target) return;
    const version = ++this.drawVersion;
    this.isDrawing = true;
    const canvas = document.createElement('canvas');
    canvas.width = SOCIAL_CONFIG.width;
    canvas.height = SOCIAL_CONFIG.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    const input = this._input();
    this._drawBackdrop(context, input.presentation);
    const result = buildRenderResult(input);
    if (result.errors.length) {
      await this._drawHeader(
        context,
        'REVISAR DATOS',
        templateLabel(input.template),
      );
      this._drawEmptyState(context, result.errors[0]);
    } else if (input.template === 'standings')
      await this._drawStandings(context, input);
    else await this._drawMatches(context, input);
    if (version !== this.drawVersion || !this.canvas) return;
    this.canvas.width = SOCIAL_CONFIG.width;
    this.canvas.height = SOCIAL_CONFIG.height;
    this.canvas.getContext('2d')?.drawImage(canvas, 0, 0);
    this.committedDrawVersion = version;
    this.isDrawing = false;
  }

  private _drawBackdrop(
    context: CanvasRenderingContext2D,
    presentation = DEFAULT_SOCIAL_PRESENTATION,
  ) {
    const { width, height } = SOCIAL_CONFIG;
    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, SOCIAL_COLORS.backgroundStrong);
    gradient.addColorStop(0.58, SOCIAL_COLORS.background);
    gradient.addColorStop(1, '#172238');
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    const glow = context.createRadialGradient(
      width,
      0,
      40,
      width,
      0,
      width * 0.75,
    );
    glow.addColorStop(0, 'rgba(74, 222, 128, .18)');
    glow.addColorStop(1, 'rgba(74, 222, 128, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
    if (!presentation.showGrid) return;
    context.strokeStyle = 'rgba(226, 232, 240, .035)';
    context.lineWidth = 1;
    for (let x = 0; x <= width; x += 54) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    for (let y = 0; y <= height; y += 54) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
  }

  private async _drawHeader(
    context: CanvasRenderingContext2D,
    title: string,
    subtitle?: string,
  ) {
    const { safeInset, width } = SOCIAL_CONFIG;
    context.fillStyle = SOCIAL_COLORS.primary;
    context.fillRect(safeInset, 76, 10, 95);
    context.fillStyle = '#fff';
    let titleSize = 62;
    context.font = `800 ${titleSize}px system-ui, sans-serif`;
    while (context.measureText(title).width > 690 && titleSize > 44) {
      titleSize -= 2;
      context.font = `800 ${titleSize}px system-ui, sans-serif`;
    }
    context.fillText(title, safeInset + 30, 122);
    if (subtitle) {
      context.fillStyle = SOCIAL_COLORS.muted;
      context.font = '700 23px system-ui, sans-serif';
      context.fillText(
        subtitle.toLocaleUpperCase(SOCIAL_CONFIG.locale),
        safeInset + 30,
        158,
        680,
      );
    }
    const logo = await this._loadImage(SOCIAL_CONFIG.logoPath);
    if (logo) context.drawImage(logo, width - safeInset - 54, 72, 54, 54);
    context.textAlign = 'right';
    context.fillStyle = '#e2e8f0';
    context.font = '800 22px system-ui, sans-serif';
    context.fillText(
      SOCIAL_CONFIG.brandName.toLocaleUpperCase(SOCIAL_CONFIG.locale),
      width - safeInset - 66,
      107,
    );
    const tournament = EDITORIAL_TOURNAMENT.label.toLocaleUpperCase(
      SOCIAL_CONFIG.locale,
    );
    context.font = '800 19px system-ui, sans-serif';
    const badgeWidth = context.measureText(tournament).width + 34;
    context.fillStyle = SOCIAL_COLORS.primary;
    this._roundedRect(
      context,
      width - safeInset - badgeWidth,
      136,
      badgeWidth,
      36,
      8,
    );
    context.fill();
    context.fillStyle = SOCIAL_COLORS.backgroundStrong;
    context.fillText(tournament, width - safeInset - 17, 160);
    context.textAlign = 'left';
  }

  private async _drawMatches(
    context: CanvasRenderingContext2D,
    input: SocialImageInput,
  ) {
    const matches = selectTemplateMatches(input);
    if (input.template === 'match-preview') {
      await this._drawMatchPreview(context, input, matches[0]);
      return;
    }
    if (input.template === 'match-summary') {
      await this._drawMatchSummary(context, input, matches[0]);
      return;
    }
    const isDaily = DAY_TEMPLATES.has(input.template);
    const isResults =
      input.template !== 'round-preview' && input.template !== 'day-preview';
    const round = formatSocialRound(input.jornada);
    const contextLabel = input.dateKey
      ? formatSocialDate(`${input.dateKey}T12:00:00`)
      : formatMatchCount(matches.length);
    const subtitle = `${round} · ${contextLabel}${isResults ? '' : ' · HORA CDMX'}`;
    let headerTitle: string;
    if (isResults) {
      headerTitle =
        input.template === 'round-results'
          ? 'RESULTADOS DE LA JORNADA'
          : 'RESULTADOS';
    } else {
      headerTitle =
        input.template === 'round-preview'
          ? 'PREVIA DE JORNADA'
          : 'PARTIDOS DEL DÍA';
    }

    await this._drawHeader(context, headerTitle, subtitle);
    if (isDaily) await this._drawDailyMatches(context, matches, isResults);
    else await this._drawGroupedMatches(context, matches, isResults);
    this._drawFooter(
      input.presentation,
      context,
      isResults
        ? 'Marcadores y fichas completas'
        : 'Calendario, horarios y resultados',
    );
  }

  private async _drawMatchPreview(
    context: CanvasRenderingContext2D,
    input: SocialImageInput,
    match: Match | undefined,
  ) {
    if (!match) return;
    await this._drawHeader(
      context,
      'ALINEACIONES',
      `CONFIRMADAS · ${formatSocialRound(match.jornada)} · PREVIA`,
    );
    await Promise.all([
      this._drawTeamBadge(context, match.local, 231, 212, 110),
      this._drawTeamBadge(context, match.visitante, 739, 212, 110),
    ]);
    context.fillStyle = SOCIAL_COLORS.text;
    this._drawFittedText(
      context,
      match.local,
      286,
      368,
      420,
      30,
      'center',
      800,
    );
    this._drawFittedText(
      context,
      match.visitante,
      794,
      368,
      420,
      30,
      'center',
      800,
    );
    context.fillStyle = SOCIAL_COLORS.primary;
    context.font = '900 32px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText('VS', 540, 286);
    context.fillStyle = SOCIAL_COLORS.text;
    context.font = '700 24px system-ui, sans-serif';
    context.fillText(
      `${formatSocialDate(match.fecha)} · ${formatGraphicKickoff(match.hora)} h CDMX`,
      540,
      431,
      940,
    );
    context.fillStyle = SOCIAL_COLORS.muted;
    context.font = '600 22px system-ui, sans-serif';
    context.fillText(
      match.estadio?.trim() || 'Estadio pendiente',
      540,
      468,
      940,
    );
    context.textAlign = 'left';

    for (const [index, side] of (['local', 'visitor'] as const).entries()) {
      const x = index === 0 ? 58 : 566;
      context.fillStyle = 'rgba(30, 41, 59, .94)';
      this._roundedRect(context, x, 510, 456, 670, 18);
      context.fill();
      context.fillStyle = SOCIAL_COLORS.primary;
      context.font = '800 19px system-ui, sans-serif';
      context.fillText(
        `ONCE TITULAR · ${side === 'local' ? 'LOCAL' : 'VISITANTE'}`,
        x + 24,
        550,
      );
      resolveSocialLineup(match, side, input.players).forEach((player, row) => {
        const y = 578 + row * 53;
        if (row % 2 === 0) {
          context.fillStyle = 'rgba(51, 65, 85, .5)';
          this._roundedRect(context, x + 14, y, 428, 49, 8);
          context.fill();
        }
        context.fillStyle = SOCIAL_COLORS.primary;
        context.font = '800 23px system-ui, sans-serif';
        context.textAlign = 'right';
        context.fillText(String(player.number), x + 64, y + 31);
        context.textAlign = 'left';
        context.fillStyle = SOCIAL_COLORS.text;
        // Una sola línea acotada evita invadir la siguiente fila, incluso con
        // apellidos largos o palabras sin espacios.
        let name = player.name;
        let size = 24;
        do {
          context.font = `700 ${size}px system-ui, sans-serif`;
          if (context.measureText(name).width <= 338) break;
          size -= 1;
        } while (size >= 20);
        if (context.measureText(name).width > 338) {
          while (name.length && context.measureText(`${name}…`).width > 338)
            name = name.slice(0, -1);
          name = `${name.trimEnd()}…`;
        }
        context.fillText(name, x + 80, y + 31);
      });
    }
    this._drawFooter(
      input.presentation,
      context,
      'Alineaciones registradas · Previa del partido',
    );
  }

  private async _drawMatchSummary(
    context: CanvasRenderingContext2D,
    input: SocialImageInput,
    match: Match | undefined,
  ) {
    if (!match) return;
    await this._drawHeader(
      context,
      'MARCADOR FINAL',
      formatSocialRound(match.jornada),
    );
    const scoreY = 365;
    const badgeSize = 116;
    await this._drawTeamBadge(
      context,
      match.local,
      122,
      scoreY - 58,
      badgeSize,
    );
    await this._drawTeamBadge(
      context,
      match.visitante,
      842,
      scoreY - 58,
      badgeSize,
    );
    context.fillStyle = SOCIAL_COLORS.text;
    context.font = '800 30px system-ui, sans-serif';
    this._drawFittedText(context, match.local, 180, 530, 320, 30, 'center');
    this._drawFittedText(context, match.visitante, 900, 530, 320, 30, 'center');
    context.fillStyle = SOCIAL_COLORS.surfaceStrong;
    this._roundedRect(context, 374, 284, 332, 154, 22);
    context.fill();
    context.fillStyle = SOCIAL_COLORS.primary;
    context.font = '800 76px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText(`${match.golLocal} — ${match.golVisitante}`, 540, 382);
    context.textAlign = 'left';
    const scorers = resolveMatchScorers(match, this.players);
    this._drawScorerColumn(context, 'LOCAL', scorers.local, 58, 610, 456);
    this._drawScorerColumn(
      context,
      'VISITANTE',
      scorers.visitor,
      566,
      610,
      456,
    );
    this._drawFooter(
      input.presentation,
      context,
      'Marcador final y anotadores registrados',
    );
  }

  private _drawScorerColumn(
    context: CanvasRenderingContext2D,
    title: string,
    scorers: ReturnType<typeof resolveMatchScorers>['local'],
    x: number,
    y: number,
    width: number,
  ) {
    context.fillStyle = 'rgba(30, 41, 59, .94)';
    this._roundedRect(context, x, y, width, 480, 18);
    context.fill();
    context.fillStyle = SOCIAL_COLORS.primary;
    context.font = '800 18px system-ui, sans-serif';
    context.fillText(`ANOTADORES · ${title}`, x + 28, y + 42);
    if (!scorers.length) {
      return;
    }
    const visible = scorers.slice(0, 9);
    const rowHeight = Math.min(45, 370 / visible.length);
    visible.forEach((scorer, index) => {
      const rowY = y + 88 + index * rowHeight;
      context.fillStyle = 'rgba(51, 65, 85, .72)';
      this._roundedRect(context, x + 20, rowY, width - 40, rowHeight - 7, 8);
      context.fill();
      context.fillStyle = SOCIAL_COLORS.text;
      context.font = '700 22px system-ui, sans-serif';
      this._drawFittedText(
        context,
        scorer.name,
        x + 38,
        rowY + rowHeight * 0.63,
        width - 150,
        22,
        'left',
      );
      context.textAlign = 'right';
      context.fillStyle = SOCIAL_COLORS.muted;
      context.font = '800 16px system-ui, sans-serif';
      context.fillText(
        scorer.minute,
        x + width - (scorer.ownGoal ? 78 : 38),
        rowY + rowHeight * 0.61,
      );
      context.textAlign = 'left';
      if (scorer.ownGoal) {
        context.textAlign = 'right';
        context.fillStyle = SOCIAL_COLORS.warning;
        context.font = '800 14px system-ui, sans-serif';
        context.fillText('AG', x + width - 38, rowY + rowHeight * 0.61);
        context.textAlign = 'left';
      }
    });
    if (scorers.length > visible.length) {
      context.fillStyle = SOCIAL_COLORS.muted;
      context.font = '700 16px system-ui, sans-serif';
      context.fillText(
        `+${scorers.length - visible.length} anotadores`,
        x + 28,
        y + 452,
      );
    }
  }

  private async _drawGroupedMatches(
    context: CanvasRenderingContext2D,
    matches: Match[],
    isResults: boolean,
  ) {
    const groups = groupMatchesByDay(matches.slice(0, 9));
    const labelSpace = groups.length * 29;
    const gap = 8;
    const available =
      1195 - 220 - labelSpace - gap * Math.max(0, matches.length - 1);
    const height = Math.max(
      74,
      Math.min(88, Math.floor(available / Math.max(1, matches.length))),
    );
    let y = 220;
    for (const group of groups) {
      context.fillStyle = SOCIAL_COLORS.primary;
      context.font = '700 18px system-ui, sans-serif';
      context.fillText(
        `${group.label} · ${formatMatchCount(group.matches.length)}`,
        58,
        y + 18,
      );
      y += 29;
      for (const match of group.matches) {
        await this._drawMatchCard({
          context,
          match,
          x: 58,
          y,
          width: 964,
          height,
          isResults,
          layout: 'compact',
        });
        y += height + gap;
      }
    }
    if (matches.length > 9)
      this._drawOverflowNote(
        context,
        `${matches.length - 9} partidos más · Consulta el calendario completo`,
      );
  }

  private async _drawDailyMatches(
    context: CanvasRenderingContext2D,
    matches: Match[],
    isResults: boolean,
  ) {
    const visible = matches.slice(0, 4);
    const variant = dailyMatchesVariant(visible);
    const heights: Record<ReturnType<typeof dailyMatchesVariant>, number> = {
      'one-match': 470,
      'two-matches': 390,
      'three-matches': 275,
      'four-matches': 205,
    };
    const height = heights[variant];
    const gap = visible.length <= 2 ? 32 : 20;
    const totalHeight =
      height * visible.length + gap * Math.max(0, visible.length - 1);
    let y = 220 + Math.max(0, (940 - totalHeight) / 2);
    for (const match of visible) {
      await this._drawMatchCard({
        context,
        match,
        x: 58,
        y,
        width: 964,
        height,
        isResults,
        layout: 'daily',
      });
      y += height + gap;
    }
    if (matches.length > 4)
      this._drawOverflowNote(
        context,
        `${matches.length - 4} partidos más · Consulta el calendario completo`,
      );
  }

  private async _drawMatchCard(options: {
    context: CanvasRenderingContext2D;
    match: Match;
    x: number;
    y: number;
    width: number;
    height: number;
    isResults: boolean;
    layout: 'daily' | 'compact';
  }) {
    const { context, match, x, y, width, height, isResults, layout } = options;
    this._drawMatchCardBackground(context, x, y, width, height);
    const isDaily = layout === 'daily';
    const logoSize = isDaily
      ? Math.min(100, height * 0.42)
      : Math.min(54, height * 0.56);
    const centerY = y + height / 2 - (isDaily && !isResults ? 15 : 0);
    const leftLogoX = x + 25;
    const rightLogoX = x + width - 25 - logoSize;

    await this._drawMatchCardSides({
      context,
      match,
      x,
      y,
      width,
      height,
      isDaily,
      isResults,
      logoSize,
      leftLogoX,
      rightLogoX,
      centerY,
    });

    if (isDaily && !isResults) {
      context.fillStyle = SOCIAL_COLORS.muted;
      context.font = '600 21px system-ui, sans-serif';
      context.textAlign = 'center';
      context.fillText(
        match.estadio?.trim() || 'Estadio pendiente',
        x + width / 2,
        y + height - 20,
        width - 64,
      );
      context.textAlign = 'left';
    }
  }

  private _drawMatchCardBackground(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    context.fillStyle = 'rgba(30, 41, 59, .94)';
    this._roundedRect(context, x, y, width, height, 18);
    context.fill();
    context.strokeStyle = SOCIAL_COLORS.border;
    context.stroke();
  }

  private async _drawMatchCardSides(options: {
    context: CanvasRenderingContext2D;
    match: Match;
    x: number;
    y: number;
    width: number;
    height: number;
    isDaily: boolean;
    isResults: boolean;
    logoSize: number;
    leftLogoX: number;
    rightLogoX: number;
    centerY: number;
  }) {
    const {
      context,
      match,
      x,
      y,
      width,
      height,
      isDaily,
      isResults,
      logoSize,
      leftLogoX,
      rightLogoX,
      centerY,
    } = options;

    await this._drawTeamBadge(
      context,
      match.local,
      leftLogoX,
      centerY - logoSize / 2,
      logoSize,
    );
    await this._drawTeamBadge(
      context,
      match.visitante,
      rightLogoX,
      centerY - logoSize / 2,
      logoSize,
    );

    const status = resolveMatchStatus(match);
    const scoreAvailable =
      Number.isFinite(match.golLocal) && Number.isFinite(match.golVisitante);
    const highlightWinner =
      isResults &&
      status === 'finished' &&
      scoreAvailable &&
      match.golLocal !== match.golVisitante;

    this._drawMatchCardTeamNames({
      context,
      match,
      width,
      leftLogoX,
      rightLogoX,
      logoSize,
      centerY,
      height,
      isDaily,
      highlightWinner,
    });

    const penalties = isResults ? this._penaltyLabel(match) : undefined;
    this._drawMatchCardCenter({
      context,
      match,
      x,
      y,
      width,
      height,
      isResults,
      isDaily,
      centerY,
      status,
      scoreAvailable,
      highlightWinner,
      penalties,
    });
  }

  private _drawMatchCardTeamNames(options: {
    context: CanvasRenderingContext2D;
    match: Match;
    width: number;
    leftLogoX: number;
    rightLogoX: number;
    logoSize: number;
    centerY: number;
    height: number;
    isDaily: boolean;
    highlightWinner: boolean;
  }) {
    const {
      context,
      match,
      width,
      leftLogoX,
      rightLogoX,
      logoSize,
      centerY,
      height,
      isDaily,
      highlightWinner,
    } = options;

    const teamSize = isDaily
      ? Math.max(24, Math.min(34, height * 0.14))
      : Math.max(20, Math.min(27, height * 0.28));

    context.fillStyle =
      highlightWinner && match.golLocal > match.golVisitante
        ? SOCIAL_COLORS.primary
        : SOCIAL_COLORS.text;
    this._drawFittedText(
      context,
      match.local,
      leftLogoX + logoSize + 13,
      centerY - (teamSize > 25 ? 3 : 0),
      width * 0.245,
      teamSize,
      'left',
      highlightWinner && match.golLocal > match.golVisitante ? 800 : 700,
    );

    context.fillStyle =
      highlightWinner && match.golVisitante > match.golLocal
        ? SOCIAL_COLORS.primary
        : SOCIAL_COLORS.text;
    this._drawFittedText(
      context,
      match.visitante,
      rightLogoX - 13,
      centerY - (teamSize > 25 ? 3 : 0),
      width * 0.245,
      teamSize,
      'right',
      highlightWinner && match.golVisitante > match.golLocal ? 800 : 700,
    );
  }

  private _drawMatchCardCenter(options: {
    context: CanvasRenderingContext2D;
    match: Match;
    x: number;
    y: number;
    width: number;
    height: number;
    isResults: boolean;
    isDaily: boolean;
    centerY: number;
    status: ReturnType<typeof resolveMatchStatus>;
    scoreAvailable: boolean;
    highlightWinner: boolean;
    penalties?: string;
  }) {
    const {
      context,
      match,
      x,
      width,
      height,
      isResults,
      isDaily,
      centerY,
      status,
      scoreAvailable,
      penalties,
    } = options;

    const centerX = x + width / 2;
    let centerWidth: number;
    let centerHeight: number;
    if (isDaily) {
      centerWidth = 164;
      centerHeight = 104;
    } else if (isResults) {
      centerWidth = 164;
      centerHeight = height - 12;
    } else {
      centerWidth = 156;
      centerHeight = 56;
    }

    context.fillStyle = SOCIAL_COLORS.surfaceStrong;
    this._roundedRect(
      context,
      centerX - centerWidth / 2,
      centerY - centerHeight / 2,
      centerWidth,
      centerHeight,
      12,
    );
    context.fill();
    context.textAlign = 'center';

    const showScore =
      isResults &&
      scoreAvailable &&
      (status === 'finished' || status === 'live');
    context.fillStyle =
      showScore || !isResults ? SOCIAL_COLORS.primary : '#fff';
    // avoid nested ternary by computing font size separately
    let fontSize: number;
    if (isDaily) {
      fontSize = Math.min(54, Math.max(34, height * 0.2));
    } else if (isResults) {
      fontSize = 23;
    } else {
      fontSize = 27;
    }
    context.font = `800 ${fontSize}px system-ui, sans-serif`;

    if (isDaily && !isResults) {
      context.font = '800 18px system-ui, sans-serif';
      context.fillStyle = SOCIAL_COLORS.muted;
      context.fillText('VS', centerX, centerY - 15);
      context.fillStyle = SOCIAL_COLORS.primary;
      context.font = '800 34px system-ui, sans-serif';
      context.fillText(
        formatGraphicKickoff(match.hora || ''),
        centerX,
        centerY + 23,
        centerWidth - 20,
      );
    } else {
      // avoid nested ternary by computing text and y-offset separately
      let mainText: string;
      if (showScore) {
        mainText = `${match.golLocal} — ${match.golVisitante}`;
      } else if (isResults) {
        mainText = '—';
      } else {
        mainText = formatGraphicKickoff(match.hora || '');
      }

      let yOffset: number;
      if (isDaily) {
        yOffset = centerY + 5;
      } else if (isResults) {
        yOffset = centerY + (penalties ? -12 : -7);
      } else if (status === 'postponed' || status === 'cancelled') {
        yOffset = centerY + 16;
      } else {
        yOffset = centerY + 7;
      }

      context.fillText(mainText, centerX, yOffset, centerWidth - 14);
    }

    const detail = this._matchDetail(match, status, isResults);
    if (detail) {
      let detailYOffset = centerY;
      if (isDaily) {
        detailYOffset += 43;
      } else if (isResults) {
        detailYOffset += penalties ? 5 : 16;
      } else if (status === 'postponed' || status === 'cancelled') {
        detailYOffset -= 10;
      }
      context.fillStyle = this._statusColor(status);
      context.font = `700 ${
        isDaily ? Math.max(14, Math.min(18, height * 0.16)) : 11
      }px system-ui, sans-serif`;
      context.fillText(detail, centerX, detailYOffset);
    }

    if (penalties) {
      context.fillStyle = SOCIAL_COLORS.muted;
      context.font = `700 ${isDaily ? 16 : isResults ? 10 : 13}px system-ui, sans-serif`;
      context.fillText(
        penalties,
        centerX,
        centerY + (isDaily ? 67 : isResults ? 21 : height * 0.47),
      );
    }

    context.textAlign = 'left';
  }

  private _matchDetail(
    match: Match,
    status: ReturnType<typeof resolveMatchStatus>,
    isResults: boolean,
  ): string {
    if (status === 'postponed') return 'POSPUESTO';
    if (status === 'cancelled') return 'CANCELADO';
    if (status === 'live') return 'EN VIVO';
    if (isResults)
      return status === 'finished' ? 'MARCADOR FINAL' : 'PENDIENTE';
    return '';
  }

  private _penaltyLabel(match: Match): string | undefined {
    if (
      !Number.isFinite(match.penaltyLocal) ||
      !Number.isFinite(match.penaltyVisitante)
    )
      return undefined;
    return `PEN. ${match.penaltyLocal} — ${match.penaltyVisitante}`;
  }

  private async _drawStandings(
    context: CanvasRenderingContext2D,
    input: SocialImageInput,
  ) {
    const presentation = input.presentation || DEFAULT_SOCIAL_PRESENTATION;
    const entries = selectStandingsRange(
      input.standings,
      presentation.standingsRange,
    );
    const compact = entries.length > 10;
    const rowHeight = compact ? 51 : 82;
    const gap = compact ? 3 : 7;
    await this._drawHeader(
      context,
      'TABLA GENERAL',
      input.jornada == null
        ? 'INICIO DEL TORNEO'
        : `CORTE · ${formatSocialRound(input.jornada)}`,
    );
    const top = 224;
    context.fillStyle = SOCIAL_COLORS.primary;
    this._roundedRect(context, 58, 184, 964, 30, 8);
    context.fill();
    context.fillStyle = SOCIAL_COLORS.backgroundStrong;
    context.font = '800 18px system-ui, sans-serif';
    context.fillText('POS', 82, 205);
    context.fillText('EQUIPO', 166, 205);
    context.textAlign = 'right';
    context.fillText('PJ', 816, 205);
    context.fillText('DG', 887, 205);
    context.fillText('PTS', 976, 205);
    context.textAlign = 'left';
    for (const { entry, position } of entries)
      await this._drawStandingRow(
        context,
        entry,
        position,
        58,
        top + (position - entries[0].position) * (rowHeight + gap),
        964,
        rowHeight,
      );
    this._drawFooter(
      presentation,
      context,
      'PJ · Partidos jugados   DG · Diferencia de goles   PTS · Puntos',
    );
  }

  private async _drawStandingRow(
    context: CanvasRenderingContext2D,
    entry: TableEntry,
    position: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    context.fillStyle = 'rgba(30, 41, 59, .94)';
    this._roundedRect(context, x, y, width, height, 13);
    context.fill();
    context.fillStyle = entry.clasificado
      ? SOCIAL_COLORS.primary
      : entry.playin
        ? SOCIAL_COLORS.warning
        : entry.eliminado
          ? '#ef4444'
          : SOCIAL_COLORS.info;
    context.fillRect(x, y + 9, 5, height - 18);
    const compact = height < 60;
    const logoSize = compact ? 35 : 48;
    const numberSize = compact ? 22 : 25;
    const teamSize = compact ? 22 : 26;
    context.fillStyle = SOCIAL_COLORS.text;
    context.font = `800 ${numberSize}px system-ui, sans-serif`;
    context.fillText(
      String(position),
      x + 25,
      y + height / 2 + numberSize * 0.34,
    );
    await this._drawTeamBadge(
      context,
      entry.equipo,
      x + 75,
      y + (height - logoSize) / 2,
      logoSize,
    );
    context.font = `700 ${teamSize}px system-ui, sans-serif`;
    this._drawFittedText(
      context,
      entry.equipo,
      x + 88 + logoSize,
      y + height / 2 + teamSize * 0.34,
      530,
      teamSize,
      'left',
    );
    context.fillStyle = SOCIAL_COLORS.surfaceStrong;
    this._roundedRect(
      context,
      x + width - 82,
      y + 5,
      72,
      height - 10,
      Math.min(10, height / 3),
    );
    context.fill();
    context.textAlign = 'right';
    context.fillStyle = SOCIAL_COLORS.muted;
    context.font = `700 ${compact ? 22 : 24}px system-ui, sans-serif`;
    context.fillText(
      String(entry.jj),
      x + width - 205,
      y + height / 2 + (compact ? 6 : 8),
    );
    context.fillText(
      `${entry.dg >= 0 ? '+' : ''}${entry.dg}`,
      x + width - 128,
      y + height / 2 + (compact ? 6 : 8),
    );
    context.fillStyle = SOCIAL_COLORS.primary;
    context.font = `800 ${compact ? 25 : 29}px system-ui, sans-serif`;
    context.fillText(
      String(entry.pts),
      x + width - 27,
      y + height / 2 + (compact ? 7 : 9),
    );
    context.textAlign = 'left';
  }

  private _drawEmptyState(context: CanvasRenderingContext2D, message: string) {
    context.fillStyle = 'rgba(30, 41, 59, .96)';
    this._roundedRect(context, 110, 480, 860, 210, 22);
    context.fill();
    context.fillStyle = SOCIAL_COLORS.warning;
    context.font = '800 34px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText('NO PUBLICAR', 540, 560);
    context.fillStyle = SOCIAL_COLORS.text;
    context.font = '600 25px system-ui, sans-serif';
    context.fillText(message, 540, 620, 760);
    context.textAlign = 'left';
    this._drawFooter(
      DEFAULT_SOCIAL_PRESENTATION,
      context,
      'Corrige los datos y vuelve a generar la pieza',
    );
  }
  private _drawOverflowNote(context: CanvasRenderingContext2D, note: string) {
    context.fillStyle = SOCIAL_COLORS.warning;
    context.font = '700 17px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText(note, 540, 1215);
    context.textAlign = 'left';
  }
  private _drawFooter(
    presentation: SocialPresentationOptions | undefined,
    context: CanvasRenderingContext2D,
    text: string,
  ) {
    const { safeInset, width, height, siteUrl, socialHandle } = SOCIAL_CONFIG;
    const options = presentation || DEFAULT_SOCIAL_PRESENTATION;
    context.fillStyle = 'rgba(74, 222, 128, .45)';
    context.fillRect(safeInset, height - 78, width - safeInset * 2, 1);
    context.fillStyle = SOCIAL_COLORS.muted;
    context.font = '600 17px system-ui, sans-serif';
    context.fillText(text, safeInset, height - 42);
    context.textAlign = 'right';
    context.fillStyle = SOCIAL_COLORS.primary;
    const identity = [
      options.showHandle ? socialHandle : '',
      options.showDomain ? new URL(siteUrl).host : '',
    ]
      .filter(Boolean)
      .join(' · ');
    context.fillText(identity, width - safeInset, height - 42);
    context.textAlign = 'left';
  }
  private _statusColor(status: ReturnType<typeof resolveMatchStatus>) {
    return status === 'postponed'
      ? SOCIAL_COLORS.warning
      : status === 'cancelled'
        ? '#f87171'
        : status === 'live'
          ? SOCIAL_COLORS.primary
          : SOCIAL_COLORS.muted;
  }
  private async _drawTeamBadge(
    context: CanvasRenderingContext2D,
    team: string,
    x: number,
    y: number,
    size: number,
  ) {
    const logo = LOGOS.find(entry => entry.equipo === team);
    const image = logo
      ? await this._loadImage(teamImageMap[logo.img])
      : undefined;
    if (image) {
      const scale = Math.min(size / image.width, size / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      context.drawImage(
        image,
        x + (size - width) / 2,
        y + (size - height) / 2,
        width,
        height,
      );
      return;
    }
    context.fillStyle = SOCIAL_COLORS.surfaceStrong;
    this._roundedRect(context, x, y, size, size, size / 2);
    context.fill();
    context.fillStyle = SOCIAL_COLORS.text;
    context.font = `800 ${Math.max(16, size * 0.38)}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.fillText(
      team.trim().slice(0, 2).toLocaleUpperCase(SOCIAL_CONFIG.locale),
      x + size / 2,
      y + size * 0.64,
    );
    context.textAlign = 'left';
  }
  private _loadImage(source?: string): Promise<HTMLImageElement | undefined> {
    if (!source) return Promise.resolve(undefined);
    const saved = this.imageCache.get(source);
    if (saved) return saved;
    const load = new Promise<HTMLImageElement | undefined>(resolve => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(undefined);
      image.src = source;
    });
    this.imageCache.set(source, load);
    return load;
  }
  private _roundedRect(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
  ) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }
  private _drawFittedText(
    context: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    maxSize: number,
    align: CanvasTextAlign,
    fontWeight = 700,
  ) {
    let size = maxSize;
    let lines: string[] = [text];
    while (size >= 22) {
      context.font = `${fontWeight} ${size}px system-ui, sans-serif`;
      lines = this._wrapText(context, text, maxWidth);
      if (lines.length <= 2) break;
      size -= 1;
    }
    if (lines.length > 2) {
      lines = [lines[0], `${lines.slice(1).join(' ').slice(0, 22).trimEnd()}…`];
    }
    context.textAlign = align;
    const lineHeight = size * 0.91;
    lines.forEach((line, index) =>
      context.fillText(
        line,
        x,
        y + (index - (lines.length - 1) / 2) * lineHeight,
      ),
    );
    context.textAlign = 'left';
  }
  private _wrapText(
    context: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
  ): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (context.measureText(next).width <= maxWidth || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  private async _copy(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      this.copyStatus = success;
    } catch {
      this.copyStatus =
        'No se pudo copiar automáticamente; selecciona el texto y cópialo.';
    }
  }
  private async _prepareXThread(post: string, reply: string) {
    const composer = window.open('about:blank', '_blank');
    if (!composer) {
      this.copyStatus =
        'El navegador bloqueó la ventana de X. Permite ventanas emergentes e inténtalo de nuevo.';
      return;
    }
    composer.opener = null;
    composer.location.href = `https://x.com/intent/post?text=${encodeURIComponent(post)}`;
    let linkCopied = true;
    try {
      await navigator.clipboard.writeText(reply);
    } catch {
      linkCopied = false;
    }
    await this._download();
    this.copyStatus = linkCopied
      ? 'X se abrió, el PNG se descargó y la respuesta con enlace quedó copiada. Adjunta la imagen, publica y pega la respuesta.'
      : 'X se abrió y el PNG se descargó. Copia la respuesta con enlace manualmente, publica y pégala como respuesta.';
  }
  private async _shareInstagram(copy: string) {
    const result = buildRenderResult(this._input());
    const canvas = this.canvas;
    if (!canvas || result.errors.length || !this._supportsInstagramShare()) {
      this.copyStatus =
        'Este navegador no puede compartir el PNG. Descárgalo y copia el texto para publicar manualmente.';
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const file = new File([bytes], result.filename, { type: 'image/png' });
    if (!navigator.canShare({ files: [file] })) {
      this.copyStatus =
        'Este dispositivo no acepta el PNG en el menú de compartir. Descárgalo y copia el texto para publicar manualmente.';
      return;
    }
    try {
      await navigator.share({
        title: 'Liga MX HRLV',
        text: copy,
        files: [file],
      });
      this.copyStatus =
        'Se abrió el menú para compartir. Confirma la publicación desde Instagram.';
    } catch (error) {
      this.copyStatus =
        error instanceof DOMException && error.name === 'AbortError'
          ? 'Compartir cancelado.'
          : 'No se pudo abrir el menú de compartir. Descarga el PNG y copia el texto para publicar manualmente.';
    }
  }
  private async _download() {
    this._saveSession();
    await this.updateComplete;
    const drawVersion = this.drawVersion;
    await this.activeDraw;
    if (
      drawVersion !== this.drawVersion ||
      this.committedDrawVersion !== drawVersion
    ) {
      return;
    }
    const input = this._input();
    const result = buildRenderResult(input);
    const canvas = this.canvas;
    if (!canvas || result.errors.length) return;
    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (
      !blob ||
      drawVersion !== this.drawVersion ||
      this.committedDrawVersion !== drawVersion
    )
      return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = result.filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
