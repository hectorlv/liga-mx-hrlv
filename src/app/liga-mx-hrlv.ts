import { css, html, LitElement, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';

// Firebase imports
import { FirebaseApp, initializeApp } from 'firebase/app';
import {
  Analytics,
  initializeAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
} from 'firebase/analytics';
import {
  Auth,
  getAuth,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import { Unsubscribe } from 'firebase/database';

// Material Web imports
import '@material/web/icon/icon.js';
import '@material/web/button/outlined-button.js';
import '@material/web/button/text-button.js';
import '@material/web/iconbutton/icon-button.js';
import { MdDialog } from '@material/web/dialog/dialog.js';

// Styles and components
import '../pages/login-page.js';
import '../pages/home-page.js';
import '../pages/matches-page.js';
import type { MatchFilters } from '../pages/matches-page.js';
import '../pages/bracket-page.js';
import '../pages/table-page.js';
import '../pages/stats-page.js';
import '../pages/social-page.js';
import '../pages/consistency-page.js';
import '../components/roster-import.js';
import '../pages/match-detail-page.js';
import '../pages/team-page.js';
import styles from '../styles/liga-mx-hrlv-styles.js';

// Utility imports
import {
  fetchMatches,
  fetchAdminRevisions,
  fetchPlayers,
  fetchStadiums,
  fetchTeams,
  fetchU23NationalTeamCallups,
  saveUpdates,
  type AdminRevisions,
} from '../services/firebaseService.js';
import {
  Match,
  PlayerTeam,
  TableEntry,
  U23NationalTeamCallups,
} from '../types/index.js';
import { FIREBASE_CONFIG, POSTSEASON_FORMAT } from '../utils/constants.js';
import {
  calculatePlayIn,
  calculateQuarterFinal,
} from '../utils/playoffCalculator.js';
import { calculateTable } from '../utils/tableCalculator.js';
import { APP_BUILD_DATE, APP_VERSION_LABEL } from '../utils/version.js';
import { registerServiceWorker } from '../utils/serviceWorker.js';
import { getPublicViewAnalyticsParams } from '../utils/tournamentRules.js';
import type { AdminUpdateEventDetail } from '../utils/functionUtils.js';
import '../utils/material.js';

interface NavigationTab {
  label: string;
  icon: string;
  shortLabel?: string;
}

const NAVIGATION_TABS: readonly NavigationTab[] = [
  { label: 'Inicio', icon: 'home' },
  { label: 'Calendario', icon: 'calendar_month' },
  { label: 'Tabla General', icon: 'format_list_numbered', shortLabel: 'Tabla' },
  { label: 'Liguilla', icon: 'account_tree' },
  { label: 'Estadísticas', icon: 'bar_chart' },
];

const ADMIN_NAVIGATION_TABS: readonly NavigationTab[] = [
  { label: 'Consistencia', icon: 'fact_check' },
  { label: 'Plantillas', icon: 'groups' },
  { label: 'Redes', icon: 'campaign' },
];

/**
 * Main class for LigaMX
 */
@customElement('liga-mx-hrlv')
export class LigaMxHrlv extends LitElement {
  static override readonly styles = [
    styles,
    css`
      /* EL CASCARÓN DE LA APP */
      :host {
        display: flex;
        flex-direction: column;
        min-height: 100vh;
        /* Fondo gris súper claro para que resalten las tarjetas blancas */
        background-color: var(--md-sys-color-surface-container-lowest, #f4f6f8);
      }

      /* HEADER PEGAJOSO (STICKY) */
      header {
        position: sticky;
        top: 0;
        z-index: 100;
        background: var(--md-sys-color-surface, #ffffff);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08); /* Sombra elegante */
      }

      .header-content {
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: center;
        gap: 12px;
        max-width: 1100px;
        margin: 0 auto;
        padding: 0 12px;
      }

      .main-navigation {
        position: relative;
        display: flex;
        align-items: stretch;
        max-width: 800px;
        min-width: 0;
      }

      .main-navigation a,
      .mobile-menu-trigger {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 48px;
        padding: 0 16px;
        border-bottom: 3px solid transparent;
        color: var(--md-sys-color-on-surface-variant);
        font-size: 0.875rem;
        font-weight: 600;
        text-decoration: none;
        white-space: nowrap;
      }

      .mobile-menu-trigger {
        display: none;
        border: 0;
        border-bottom: 3px solid transparent;
        background: transparent;
        cursor: pointer;
      }

      .main-navigation a:hover,
      .main-navigation a:focus-visible,
      .mobile-menu-trigger:hover,
      .mobile-menu-trigger:focus-visible {
        background: var(--md-sys-color-surface-container);
        color: var(--md-sys-color-primary);
        outline: none;
      }

      .main-navigation a[aria-current='page'] {
        border-bottom-color: var(--md-sys-color-primary);
        color: var(--md-sys-color-primary);
        font-weight: 800;
      }

      .mobile-menu-trigger.is-current {
        border-bottom-color: var(--md-sys-color-primary);
        color: var(--md-sys-color-primary);
        font-weight: 800;
      }

      .mobile-overflow-menu {
        display: none;
      }

      .admin-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
      }

      .header-scroll-top {
        display: none;
      }

      .admin-status {
        color: var(--md-sys-color-on-surface-variant);
        font-size: 0.8rem;
        font-weight: 700;
      }

      @media (min-width: 761px) {
        .main-navigation:has(a[href="?tab=Plantillas"]) > a {
          padding-inline: 7px;
        }
      }
      @media (min-width: 761px) and (max-width: 920px) {
        .header-content:has(a[href="?tab=Plantillas"]) .admin-status,
        .header-content:has(a[href="?tab=Plantillas"]) .admin-action-label {
          display: none;
        }
      }
      @media (min-width: 761px) and (max-width: 1080px) {
        .main-navigation:has(a[href="?tab=Plantillas"]) > a md-icon {
          display: none;
        }
      }
      @media (max-width: 760px) {
        .header-content {
          grid-template-columns: 1fr;
          justify-items: stretch;
          padding: 8px 52px 10px 8px;
        }

        .main-navigation {
          width: 100%;
        }

        .main-navigation a {
          flex: 1 0 auto;
          padding: 0 10px;
        }

        .admin-actions {
          position: absolute;
          top: 8px;
          right: 8px;
          z-index: 2;
          gap: 0;
        }

        .admin-status,
        .admin-action-label {
          display: none;
        }

        .admin-actions md-text-button,
        .admin-actions md-outlined-button,
        .admin-actions .header-scroll-top {
          width: 40px;
          min-width: 40px;
          height: 40px;
          --md-text-button-container-height: 40px;
          --md-text-button-leading-space: 8px;
          --md-text-button-trailing-space: 8px;
          --md-outlined-button-container-height: 40px;
          --md-outlined-button-leading-space: 8px;
          --md-outlined-button-trailing-space: 8px;
        }

        .header-content.has-scroll-top {
          padding-right: 96px;
        }

        .header-scroll-top {
          display: inline-flex;
          --md-icon-button-state-layer-width: 40px;
          --md-icon-button-state-layer-height: 40px;
        }

        .main-navigation {
          overflow: visible;
        }

        .main-navigation a,
        .mobile-menu-trigger {
          flex: 1 1 0;
          min-width: 0;
          height: 48px;
          min-height: 48px;
          padding: 0 4px;
          box-sizing: border-box;
          font-size: 0.72rem;
          line-height: 1;
        }

        .main-navigation > a md-icon {
          display: none;
        }

        .main-navigation .nav-overflow-link {
          display: none;
        }

        .mobile-menu-trigger {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 3px;
        }

        .mobile-menu-trigger md-icon {
          display: block;
          flex: 0 0 auto;
          font-size: 18px;
          line-height: 1;
        }

        .mobile-menu-label {
          display: block;
          line-height: 1;
        }

        .mobile-overflow-menu {
          position: absolute;
          top: calc(100% + 6px);
          right: 0;
          z-index: 10;
          display: grid;
          min-width: 206px;
          padding: 8px;
          border: 1px solid var(--md-sys-color-outline-variant);
          border-radius: 12px;
          background: var(--md-sys-color-surface);
          box-shadow: 0 14px 28px rgba(15, 23, 42, 0.18);
        }

        .mobile-overflow-menu[hidden] {
          display: none;
        }

        .mobile-overflow-menu a {
          justify-content: flex-start;
          min-height: 42px;
          padding: 0 12px;
          border-bottom: 0;
          border-radius: 8px;
          color: var(--md-sys-color-on-surface);
          font-size: 0.88rem;
        }

        .mobile-menu-group-label {
          margin: 5px 12px 3px;
          color: var(--md-sys-color-on-surface-variant);
          font-size: 0.7rem;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }

        .mobile-menu-divider {
          height: 1px;
          margin: 6px 4px;
          background: var(--md-sys-color-outline-variant);
        }

      }

      /* ÁREA DE CONTENIDO */
      main {
        flex: 1;
        width: 100%;
        margin: 0 auto;
        padding: 16px 0; /* Padding superior para separar del header */
        box-sizing: border-box;
      }

      /* ANIMACIÓN SUAVE PARA EL CAMBIO DE TABS */
      main > :not([hidden]) {
        transform: none;
        opacity: 1;
        animation: tabFadeIn 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
        display: block;
      }

      @keyframes tabFadeIn {
        from {
          opacity: 0;
          transform: translateY(15px); /* Empieza un poquito abajo */
        }
        to {
          opacity: 1;
          transform: none; /* Libera la transformación al terminar la entrada */
        }
      }

      /* BOTÓN SUBIR */
      .scrollTopButton {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 99;
        background: var(--md-sys-color-primary-container, #eaddff);
        color: var(--md-sys-color-on-primary-container, #21005d);
        border-radius: 50%;
        padding: 12px;
        cursor: pointer;
        box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
        transition:
          transform 0.2s,
          box-shadow 0.2s;
      }
      .scrollTopButton:hover {
        transform: translateY(-2px);
        box-shadow: 0 6px 12px rgba(0, 0, 0, 0.3);
      }
      @media (max-width: 600px) {
        .scrollTopButton {
          display: none !important;
        }
      }
      .skip-link {
        position: absolute;
        top: -56px;
        left: 12px;
        z-index: 200;
        padding: 12px 16px;
        border-radius: 8px;
        background: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
        font-weight: 700;
      }
      .skip-link:focus { top: 12px; }
      .content-message {
        max-width: 680px;
        margin: 32px auto;
        padding: 24px;
        text-align: center;
      }
      .data-warning {
        margin: 12px auto 0;
        max-width: 960px;
        padding: 10px 16px;
        border: 1px solid #a16207;
        border-radius: 8px;
        background: #fef3c7;
        color: #713f12;
        font-weight: 700;
      }
      /* FOOTER */
      .app-footer {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 12px 20px;
        width: 100%;
        box-sizing: border-box;
        margin-top: 24px;
        padding: 18px 24px;
        border-top: 1px solid var(--md-sys-color-outline-variant);
        background: var(--md-sys-color-surface);
        font-size: 0.82rem;
        color: var(--md-sys-color-on-surface-variant, #757575);
      }

      .footer-credit {
        margin: 0;
      }

      .footer-disclaimer {
        flex-basis: 100%;
        order: 2;
        margin: 0;
        color: var(--md-sys-color-on-surface-variant);
        font-size: 0.75rem;
      }

      .footer-version {
        font-weight: 800;
        color: var(--md-sys-color-primary);
      }

      .footer-divider {
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--md-sys-color-outline-variant);
      }

      .footer-links {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 8px;
      }

      .footer-link {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 36px;
        padding: 0 10px;
        border: 1px solid var(--md-sys-color-outline-variant);
        border-radius: 999px;
        color: var(--md-sys-color-on-surface);
        font-weight: 700;
        text-decoration: none;
        transition:
          background-color 0.2s ease,
          border-color 0.2s ease,
          color 0.2s ease,
          transform 0.2s ease;
      }

      .footer-link md-icon {
        font-size: 18px;
      }

      .footer-x-mark {
        display: inline-grid;
        width: 18px;
        height: 18px;
        place-items: center;
        font-size: 0.9rem;
        font-weight: 900;
        line-height: 1;
      }

      .footer-link:hover {
        border-color: var(--md-sys-color-primary);
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        transform: translateY(-1px);
      }

      .footer-link:focus-visible {
        outline: 3px solid var(--md-sys-color-primary);
        outline-offset: 3px;
      }

      @media (max-width: 560px) {
        .app-footer {
          flex-direction: column;
          gap: 10px;
          padding: 20px 16px;
        }

        .footer-divider {
          display: none;
        }
      }
    `,
  ];

  private readonly app: FirebaseApp;
  private analytics?: Analytics;
  private analyticsAuthReady = false;
  private trackedPageLocation: string | null = null;
  private trackedPublicView: string | null = null;

  @property({ attribute: false }) auth: Auth;

  @state() matchesList: Match[] = [];
  @state() teams: string[] = [];
  @state() stadiums: string[] = [];
  @state() players: PlayerTeam = new Map();
  @state() u23NationalTeamCallups: U23NationalTeamCallups = new Map();
  @state() adminRevisions: AdminRevisions = {};
  @state() table: TableEntry[] = [];
  @state() selectedTab: string = 'Inicio';
  @state() titleError: string = '';
  @state() contentError: string = '';
  @state() private publicDataError = '';
  @state() private publicDataStale = '';
  @state() private publicDataLoaded = false;
  @state() private showScrollTop = false;
  @state() private mobileMenuOpen = false;
  @state() user: User | null = null;
  @state() isAdmin: boolean = false;
  @state() routedMatchId: string | null = null;
  @state() routedTeamName: string | null = null;

  @query('#dialogLiga') dialog!: MdDialog;
  @query('#adminLoginDialog') adminLoginDialog!: MdDialog;

  private _unsubscribeMatches?: Unsubscribe;
  private _unsubscribeTeams?: Unsubscribe;
  private _unsubscribeStadiums?: Unsubscribe;
  private _unsubscribePlayers?: Unsubscribe;
  private _unsubscribeU23NationalTeamCallups?: Unsubscribe;
  private _unsubscribeAdminRevisions?: Unsubscribe;
  private _unsubscribeAuth?: Unsubscribe;
  private readonly _boundRouteChange = () => this._syncRouteFromUrl();
  private readonly _boundScroll = () => {
    this.showScrollTop = window.scrollY > (window.innerWidth <= 600 ? 120 : 320);
  };

  constructor() {
    super();
    this.app = initializeApp(FIREBASE_CONFIG);
    this.auth = getAuth(this.app);
    registerServiceWorker();
    this._initializeAnalytics();
  }

  override render() {
    const adminStatus = this.isAdmin ? 'Admin' : 'Sin permisos';
    return html`
      <a class="skip-link" href="#main-content">Saltar al contenido</a>
      <header>
        <div class="header-content ${this.showScrollTop ? 'has-scroll-top' : ''}">
          <nav class="main-navigation" aria-label="Navegación principal">
            ${this._navigationTabs.map((tab, index) => html`
              <a
                class=${index > 2 ? 'nav-overflow-link' : ''}
                href=${this._tabHref(tab.label)}
                aria-current=${this.selectedTab === tab.label ? 'page' : 'false'}
              >
                <md-icon>${tab.icon}</md-icon>
                ${tab.shortLabel || tab.label}
              </a>
            `)}
            <button
              class="mobile-menu-trigger ${this._isOverflowTabSelected() ? 'is-current' : ''}"
              type="button"
              aria-label="Más secciones"
              aria-haspopup="menu"
              aria-expanded=${this.mobileMenuOpen ? 'true' : 'false'}
              @click=${this._toggleMobileMenu}
              @keydown=${this._handleMobileMenuKeydown}
            >
              <md-icon>more_horiz</md-icon>
              <span class="mobile-menu-label">Más</span>
            </button>
            <div
              class="mobile-overflow-menu"
              role="menu"
              aria-label="Más secciones"
              ?hidden=${!this.mobileMenuOpen}
              @keydown=${this._handleMobileMenuKeydown}
            >
              ${NAVIGATION_TABS.slice(3).map(tab => this._renderMobileMenuLink(tab))}
              ${this.isAdmin ? html`
                <div class="mobile-menu-divider" role="separator"></div>
                <div class="mobile-menu-group-label">Administración</div>
                ${ADMIN_NAVIGATION_TABS.map(tab => this._renderMobileMenuLink(tab))}
              ` : ''}
            </div>
          </nav>
          <div class="admin-actions">
            ${
              this.showScrollTop
                ? html`
                    <md-icon-button
                      id="headerScrollTopButton"
                      class="header-scroll-top"
                      aria-label="Volver arriba"
                      @click=${() =>
                        window.scrollTo({ top: 0, behavior: 'smooth' })}
                    >
                      <md-icon>arrow_upward</md-icon>
                    </md-icon-button>
                  `
                : ''
            }
            ${
              this.user
                ? html`
                    <span class="admin-status"> ${adminStatus} </span>
                    <md-text-button
                      aria-label="Cerrar sesión"
                      title="Cerrar sesión"
                      @click=${this._logout}
                    >
                      <md-icon slot="icon">logout</md-icon>
                      <span class="admin-action-label">Salir</span>
                    </md-text-button>
                  `
                : html`
                    <md-outlined-button
                      aria-label="Abrir acceso admin"
                      title="Abrir acceso admin"
                      @click=${this._openAdminLogin}
                    >
                      <md-icon slot="icon">admin_panel_settings</md-icon>
                      <span class="admin-action-label">Admin</span>
                    </md-outlined-button>
                  `
            }
          </div>
        </div>
      </header>

      ${this.publicDataStale ? html`<p class="data-warning" role="status">${this.publicDataStale} Se muestra el último dato disponible.</p>` : ''}
      <main id="main-content" tabindex="-1">
        ${this.isAdmin ? html`
          <roster-import
            ?hidden=${this.selectedTab !== 'Plantillas' || this.routedMatchId !== null || this.routedTeamName !== null || !!this.publicDataError}
            .players=${this.players}
            .revisions=${this.adminRevisions}
          ></roster-import>
        ` : null}
        ${this._getTab()}
      </main>

      <md-icon-button
        id="scrollTopButton"
        class="scrollTopButton"
        aria-label="Volver arriba"
        ?hidden=${!this.showScrollTop}
        @click=${() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <md-icon>arrow_upward</md-icon>
      </md-icon-button>

      <footer class="app-footer">
        <p class="footer-credit">
          Made with love by HRLV ·
          <span class="footer-version" title=${APP_BUILD_DATE}
            >${APP_VERSION_LABEL}</span
          >
          · ${new Date().getFullYear()}
        </p>
        <span class="footer-divider" aria-hidden="true"></span>
        <nav class="footer-links" aria-label="Contacto y apoyo">
          <a
            class="footer-link"
            href="https://www.instagram.com/ligamx_hrlv"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Visitar Instagram de Liga MX HRLV"
          >
            <md-icon aria-hidden="true">photo_camera</md-icon>
            Instagram
          </a>
          <a
            class="footer-link"
            href="https://x.com/LigaMX_HRLV"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Visitar X de Liga MX HRLV"
          >
            <span class="footer-x-mark" aria-hidden="true">𝕏</span>
            X
          </a>
          <a
            class="footer-link"
            href="https://paypal.me/hectorrlv"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Apoyar a HRLV por PayPal"
          >
            <md-icon aria-hidden="true">volunteer_activism</md-icon>
            PayPal
          </a>
        </nav>
        <p class="footer-disclaimer">
          © ${new Date().getFullYear()} Héctor López · Sitio no oficial, con fines informativos.
        </p>
      </footer>

      <md-dialog id="dialogLiga" type="alert">
        <div slot="headline">${this.titleError}</div>
        <div slot="content">${this.contentError}</div>
        <div slot="actions">
          <md-text-button @click=${() => this.dialog.close()}
            >Cerrar</md-text-button
          >
        </div>
      </md-dialog>

      <md-dialog id="adminLoginDialog" type="modal">
        <div slot="headline">Acceso admin</div>
        <div slot="content">
          <login-page
            .auth="${this.auth}"
            @login-success="${this.loginSuccess}"
          ></login-page>
        </div>
        <div slot="actions">
          <md-text-button @click=${() => this.adminLoginDialog.close()}
            >Cerrar</md-text-button
          >
        </div>
      </md-dialog>
    `;
  }

  override willUpdate(changedProperties: PropertyValues) {
    if (changedProperties.has('matchesList') || changedProperties.has('teams')) {
      this.table =
        this.matchesList.length && this.teams.length
          ? calculateTable(this.teams, this.matchesList)
          : [];
    }
  }

  override updated(changedProperties: PropertyValues) {
    if (
      this.isAdmin &&
      this.table.length > 0 &&
      (changedProperties.has('matchesList') ||
        changedProperties.has('teams') ||
        changedProperties.has('isAdmin'))
    ) {
      const updates = POSTSEASON_FORMAT.playInSpots > 0
        ? calculatePlayIn(this.table, this.matchesList)
        : calculateQuarterFinal(this.table, this.matchesList);
      if (Object.keys(updates).length) void this._savePlayoffUpdates(updates);
    }
    this._syncDocumentTitle();
    this._trackPublicView();
  }

  private _getTab() {
    if (this.publicDataError) {
      return html`<section class="content-message" role="alert">
        <h1>No se pudieron actualizar los datos</h1>
        <p>${this.publicDataError}</p>
        <md-filled-button @click=${this._retryPublicData}>Reintentar</md-filled-button>
      </section>`;
    }
    if (this.routedMatchId !== null) {
      if (!/^\d+$/.test(this.routedMatchId)) return this._notFound('Partido');
      const routedMatch = this.matchesList.find(
        match => String(match.idMatch) === this.routedMatchId,
      );

      if (!routedMatch) return this.publicDataLoaded
        ? this._notFound('Partido')
        : html`<p class="content-message" aria-live="polite">Cargando detalles del partido…</p>`;

      return html`
        <match-detail-page
          .match=${routedMatch}
          .matchesList=${this.matchesList}
          .table=${this.table}
          .teams=${this.teams}
          .players=${this.players}
          .stadiums=${this.stadiums}
          .isAdmin=${this.isAdmin}
          @back-to-calendar=${() => this._closeRoutedMatch()}
          @edit-match=${this._editMatch}
        ></match-detail-page>
      `;
    }

    const routedTeamName = this.routedTeamName;
    if (routedTeamName !== null) {
      if (!routedTeamName) return this._notFound('Equipo');
      const team = this.table.find(entry => entry.equipo === routedTeamName);
      const teamPosition =
        this.table.findIndex(entry => entry.equipo === routedTeamName) + 1;

      if (!team) return this.publicDataLoaded
        ? this._notFound('Equipo')
        : html`<p class="content-message" aria-live="polite">Cargando detalles del equipo…</p>`;

      return html`
        <team-page
          .team=${team}
          .teamPosition=${teamPosition}
          .players=${this.players.get(routedTeamName.replaceAll('.', '')) || []}
          .matchesList=${this.matchesList.filter(
            match =>
              match.local === routedTeamName ||
              match.visitante === routedTeamName,
          )}
          .isAdmin=${this.isAdmin}
          @back=${() => this._closeRoutedTeam()}
          @edit-match=${this._editMatch}
        ></team-page>
      `;
    }

    switch (this.selectedTab) {
      case 'Inicio':
        return html`
          <home-page
            .matchesList=${this.matchesList}
            .table=${this.table}
            .teams=${this.teams}
            .stadiums=${this.stadiums}
            .players=${this.players}
            .isAdmin=${this.isAdmin}
            @edit-match="${this._editMatch}"
          ></home-page>
        `;
      case 'Calendario':
        return html`
          <matches-page
            .matchesList="${this.matchesList}"
            .table="${this.table}"
            .teams="${this.teams}"
            .stadiums="${this.stadiums}"
            .players="${this.players}"
            .isAdmin=${this.isAdmin}
            .filters=${this._calendarFiltersFromUrl()}
            @edit-match="${this._editMatch}"
          ></matches-page>
        `;
      case 'Tabla General':
        return html`
          <table-page
            .matchesList="${this.matchesList}"
            .table="${this.table}"
            .teams="${this.teams}"
            .players="${this.players}"
            .isAdmin=${this.isAdmin}
            @edit-match="${this._editMatch}"
          ></table-page>
        `;
      case 'Liguilla':
        return html`
          <bracket-page
            .matchesList=${this.matchesList}
            .table=${this.table}
            .teams=${this.teams}
            .stadiums=${this.stadiums}
            .players=${this.players}
            .isAdmin=${this.isAdmin}
            @edit-match=${this._editMatch}
          ></bracket-page>
        `;
      case 'Estadísticas':
        return html`
          <stats-page
            .matchesList=${this.matchesList}
            .teams=${this.teams}
            .players=${this.players}
            .u23NationalTeamCallups=${this.u23NationalTeamCallups}
            .isAdmin=${this.isAdmin}
            @edit-match=${this._editMatch}
          ></stats-page>
        `;
      case 'Redes':
        return this.isAdmin
          ? html`
              <social-page
                .matchesList=${this.matchesList}
                .table=${this.table}
                .players=${this.players}
              ></social-page>
            `
          : html``;
      case 'Consistencia':
        return this.isAdmin
          ? html`<consistency-page .matchesList=${this.matchesList} .players=${this.players} .teams=${this.teams}></consistency-page>`
          : html``;
      default:
        return html``;
    }
  }

  override connectedCallback() {
    super.connectedCallback();
    this._syncRouteFromUrl();
    this.addEventListener('click', this._navigateDuringImport);
    window.addEventListener('popstate', this._boundRouteChange);
    window.addEventListener('scroll', this._boundScroll, { passive: true });
    this._boundScroll();
    this._subscribePublicData();
    this._unsubscribeAuth = onAuthStateChanged(this.auth, async user => {
      this.analyticsAuthReady = true;
      this.user = user;
      this.requestUpdate();
      this.isAdmin = false;
      this._syncRouteFromUrl();

      this._unsubscribeAdminRevisions?.();
      this._unsubscribeAdminRevisions = undefined;
      this.adminRevisions = {};

      if (!user) return;

      const token = await user.getIdTokenResult(true);
      this.isAdmin = token.claims.admin === true;
      if (this.isAdmin) {
        this._unsubscribeAdminRevisions = fetchAdminRevisions(revisions => {
          this.adminRevisions = revisions;
        });
      }
      this._syncRouteFromUrl();
    });
  }

  private loginSuccess(e: CustomEvent<{ user: User }>) {
    this.user = e.detail.user;
    this.adminLoginDialog?.close();
  }

  private _subscribePublicData() {
    if (this._unsubscribeMatches) return;
    this._unsubscribeMatches = fetchMatches((matches: Match[]) => {
      this.matchesList = matches;
      this._markPublicDataLoaded();
    }, this._handlePublicDataError);
    this._unsubscribeTeams = fetchTeams((teams: string[]) => {
      this.teams = teams;
      this._markPublicDataLoaded();
    }, this._handlePublicDataError);
    this._unsubscribeStadiums = fetchStadiums((stadiums: string[]) => {
      this.stadiums = stadiums;
      this._markPublicDataLoaded();
    }, this._handlePublicDataError);
    this._unsubscribePlayers = fetchPlayers((players: PlayerTeam) => {
      this.players = players;
      this._markPublicDataLoaded();
    }, this._handlePublicDataError);
    this._unsubscribeU23NationalTeamCallups = fetchU23NationalTeamCallups(
      (callups: U23NationalTeamCallups) => {
        this.u23NationalTeamCallups = callups;
      },
      this._handlePublicDataError,
    );
  }

  private _markPublicDataLoaded() {
    this.publicDataLoaded = true;
    this.publicDataError = '';
    this.publicDataStale = '';
  }

  private _handlePublicDataError = (error: Error) => {
    if (this.publicDataLoaded) {
      this.publicDataStale = error.message;
      return;
    }
    this.publicDataError = error.message;
  };

  private _retryPublicData = () => {
    this.publicDataError = '';
    this.publicDataStale = '';
    this._unsubscribeMatches?.();
    this._unsubscribeTeams?.();
    this._unsubscribeStadiums?.();
    this._unsubscribePlayers?.();
    this._unsubscribeU23NationalTeamCallups?.();
    this._unsubscribeMatches = undefined;
    this._subscribePublicData();
  };

  private _notFound(entity: 'Partido' | 'Equipo') {
    return html`<section class="content-message" role="status">
      <h1>${entity} no encontrado</h1>
      <p>La dirección no corresponde a un registro disponible.</p>
      <md-filled-button @click=${entity === 'Partido' ? this._closeRoutedMatch : this._closeRoutedTeam}>Volver</md-filled-button>
    </section>`;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.analyticsAuthReady = false;
    this.trackedPublicView = null;
    this.removeEventListener('click', this._navigateDuringImport);
    window.removeEventListener('popstate', this._boundRouteChange);
    window.removeEventListener('scroll', this._boundScroll);
    this._unsubscribeAuth?.();
    this._unsubscribeMatches?.();
    this._unsubscribeTeams?.();
    this._unsubscribeStadiums?.();
    this._unsubscribePlayers?.();
    this._unsubscribeU23NationalTeamCallups?.();
    this._unsubscribeAdminRevisions?.();
  }

  private async _editMatch(e: CustomEvent<AdminUpdateEventDetail>) {
    if (!this.isAdmin) {
      this.titleError = 'Permiso requerido';
      this.contentError =
        'Debes iniciar sesión con un usuario admin para guardar cambios.';
      this.dialog?.show();
      e.detail.onResult?.({
        ok: false,
        code: 'error',
        message: this.contentError,
      });
      return;
    }
    try {
      const result = await saveUpdates(e.detail.updates, this.adminRevisions);
      if (!result.ok) {
        this.titleError = 'Cambios por revisar';
        this.contentError =
          result.code === 'conflict'
            ? `Otro administrador modificó ${Object.keys(result.current).join(', ')}. Recarga la página antes de volver a guardar.`
            : result.message;
        this.dialog?.show();
      }
      e.detail.onResult?.(result);
    } catch (error) {
      this.titleError = 'No se guardaron los cambios';
      this.contentError =
        error instanceof Error
          ? error.message
          : 'Firebase rechazó la actualización del partido.';
      this.dialog?.show();
      e.detail.onResult?.({
        ok: false,
        code: 'error',
        message: this.contentError,
      });
    }
  }

  private async _savePlayoffUpdates(updates: Record<string, unknown>) {
    try {
      await saveUpdates(updates, this.adminRevisions);
    } catch (error) {
      console.error('No se pudieron guardar los cruces de liguilla:', error);
    }
  }

  private _openAdminLogin() {
    this.adminLoginDialog?.show();
  }

  private async _logout() {
    await signOut(this.auth);
    this.isAdmin = false;
    this.user = null;
    this._syncRouteFromUrl();
  }

  // Mantener la consulta al seguir enlaces internos, incluso dentro del Shadow DOM.
  private readonly _navigateDuringImport = (event: MouseEvent) => {
    if (!this.isAdmin || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
        !this.renderRoot.querySelector('roster-import[active]')) return;
    const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
    if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname ||
        !['tab', 'match', 'team'].some(key => url.searchParams.has(key))) return;
    event.preventDefault();
    history.pushState({}, '', url);
    this._syncRouteFromUrl();
    window.scrollTo(0, 0);
    this.renderRoot.querySelector<HTMLElement>('#main-content')?.focus();
  };

  private _syncRouteFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const matchParam = params.get('match');
    this.routedMatchId = params.has('match') ? (matchParam?.trim() ?? '') : null;
    this.routedTeamName = params.has('team') ? (params.get('team')?.trim() ?? '') : null;

    const tab = params.get('tab');
    this.selectedTab = this._navigationTabs.some(item => item.label === tab)
      ? tab!
      : 'Inicio';
    this._syncDocumentTitle();
    this._trackPageView();
  }

  private _initializeAnalytics() {
    isAnalyticsSupported()
      .then(supported => {
        if (!supported) return;

        this.analytics = initializeAnalytics(this.app, {
          config: { send_page_view: false },
        });
        this._trackPageView();
        this.requestUpdate();
      })
      .catch(() => undefined);
  }

  private _trackPageView() {
    if (!this.analytics) return;

    const { origin, pathname, search } = window.location;
    const pagePath = pathname + search;
    const pageLocation = origin + pagePath;
    // Auth and data initialization can resynchronize the same route. Count
    // only a transition to a different page, retaining the full UTM query.
    if (this.trackedPageLocation === pageLocation) return;
    logEvent(this.analytics, 'page_view', {
      page_location: pageLocation,
      page_path: pagePath,
      page_title: document.title,
    });
    this.trackedPageLocation = pageLocation;
  }

  // Count visible destinations, not data refreshes or arbitrary URL changes.
  private _trackPublicView() {
    const matchId = this.routedMatchId;
    const viewingTable =
      matchId === null && this.routedTeamName === null && this.selectedTab === 'Tabla General';
    const view = matchId !== null ? `match:${matchId}` : viewingTable ? 'table' : null;

    if (view !== this.trackedPublicView) this.trackedPublicView = null;
    if (
      !view ||
      view === this.trackedPublicView ||
      !this.analytics ||
      !this.analyticsAuthReady ||
      this.user ||
      window.location.origin !== 'https://ligamx.hectorrlove.com'
    ) return;

    const pageLocation = window.location.origin + window.location.pathname;
    if (matchId !== null) {
      const match = this.matchesList.find(item => String(item.idMatch) === matchId);
      if (!match || !this.renderRoot.querySelector('match-detail-page')) return;
      logEvent(this.analytics, 'match_detail_view', {
        ...getPublicViewAnalyticsParams(match),
        page_location: pageLocation,
      });
    } else {
      if (!this.table.length || !this.renderRoot.querySelector('table-page')) return;
      logEvent(this.analytics, 'standings_view', {
        ...getPublicViewAnalyticsParams(),
        page_location: pageLocation,
      });
    }
    this.trackedPublicView = view;
  }

  private _tabHref(tab: string): string {
    return `?tab=${encodeURIComponent(tab)}`;
  }

  private _renderMobileMenuLink(tab: NavigationTab) {
    return html`
      <a
        href=${this._tabHref(tab.label)}
        role="menuitem"
        aria-current=${this.selectedTab === tab.label ? 'page' : 'false'}
        @click=${this._closeMobileMenu}
      >
        <md-icon>${tab.icon}</md-icon>
        ${tab.shortLabel || tab.label}
      </a>
    `;
  }

  private _isOverflowTabSelected(): boolean {
    return this._navigationTabs.slice(3).some(tab => tab.label === this.selectedTab);
  }

  private _toggleMobileMenu = () => {
    this.mobileMenuOpen = !this.mobileMenuOpen;
  };

  private _closeMobileMenu = () => {
    this.mobileMenuOpen = false;
  };

  private _handleMobileMenuKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.mobileMenuOpen = false;
    const trigger = this.renderRoot.querySelector<HTMLButtonElement>('.mobile-menu-trigger');
    trigger?.focus();
  };

  private get _navigationTabs(): readonly NavigationTab[] {
    return this.isAdmin
      ? [...NAVIGATION_TABS, ...ADMIN_NAVIGATION_TABS]
      : NAVIGATION_TABS;
  }

  private _closeRoutedMatch() {
    this._clearMatchRoute();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  private _closeRoutedTeam() {
    this._clearMatchRoute();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  private _clearMatchRoute() {
    this.routedMatchId = null;
    this.routedTeamName = null;

    const url = new URL(window.location.href);
    if (!url.searchParams.has('match') && !url.searchParams.has('team')) {
      this._syncDocumentTitle();
      return;
    }

    url.searchParams.delete('match');
    url.searchParams.delete('team');
    if (!url.searchParams.has('tab')) {
      url.searchParams.set('tab', this.selectedTab);
    }
    window.history.replaceState(
      {},
      '',
      `${url.pathname}${url.search}${url.hash}`,
    );
    this._syncDocumentTitle();
    this._trackPageView();
  }

  private _calendarFiltersFromUrl(): MatchFilters {
    const params = new URLSearchParams(window.location.search);
    return {
      team: params.get('filterTeam') ?? undefined,
      jornada: params.get('filterJornada') ?? undefined,
      playoff: params.get('filterPlayoff') === '1' ? true : undefined,
      today: params.get('filterToday') === '1' ? true : undefined,
    };
  }

  private _syncDocumentTitle() {
    document.title = `liga-mx-hrlv - ${this._documentTitleSuffix()}`;
  }

  private _documentTitleSuffix(): string {
    if (this.routedTeamName) return this.routedTeamName;

    if (this.routedMatchId !== null) {
      const match = this.matchesList.find(
        candidate => String(candidate.idMatch) === this.routedMatchId,
      );
      if (match) return `${match.local} vs ${match.visitante}`;
    }

    switch (this.selectedTab) {
      case 'Tabla General':
        return 'Tabla';
      case 'Inicio':
      case 'Calendario':
      case 'Liguilla':
      case 'Estadísticas':
      case 'Redes':
      case 'Plantillas':
      case 'Consistencia':
        return this.selectedTab;
      default:
        return 'Inicio';
    }
  }
}
