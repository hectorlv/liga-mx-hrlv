import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import { MdDialog } from '@material/web/dialog/dialog.js';
import '@material/web/icon/icon.js';
import { MdFilledSelect } from '@material/web/select/filled-select.js';
import { MdFilledTextField } from '@material/web/textfield/filled-text-field.js';
import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { FirebaseUpdates, Match, Player, TeamSide } from '../types';
import { fetchOfficialPlayerProfile } from '../services/firebaseService';
import type { OfficialLineupPlayer } from '../utils/officialLineups';
import { dispatchEventMatchUpdated } from '../utils/functionUtils';
import {
  getPlayerImageErrorMessage,
  readImageFromClipboard,
  uploadPlayerImage,
  validatePlayerImageForPreview,
} from '../utils/playerImageUpload';

const POSITION_ORDER = ['Portero', 'Defensa', 'Medio', 'Delantero'];

export interface PlayerCreatedDetail {
  side: TeamSide;
  player: Player;
  players: Player[];
}

@customElement('player-registration-dialog')
export class PlayerRegistrationDialog extends LitElement {
  static override readonly styles = css`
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
  `;

  @property({ type: Object }) match: Match | null = null;
  @property({ type: String }) side: TeamSide | null = null;
  @property({ type: Array }) players: Player[] = [];
  @property({ type: Boolean }) isAdmin = false;
  @property({ attribute: false }) additionalUpdates: FirebaseUpdates = {};
  @query('#dialogAddPlayer') private readonly dialog!: MdDialog;
  @query('#newPlayerName')
  private readonly newPlayerNameField!: MdFilledTextField;
  @query('#newPlayerPosition')
  private readonly newPlayerPositionField!: MdFilledSelect;
  @query('#newPlayerNumber')
  private readonly newPlayerNumberField!: MdFilledTextField;
  @query('#newPlayerBirthDate')
  private readonly newPlayerBirthDateField!: MdFilledTextField;
  @query('#newPlayerFullName')
  private readonly newPlayerFullNameField!: MdFilledTextField;
  @query('#newPlayerNationality')
  private readonly newPlayerNationalityField!: MdFilledTextField;
  @query('#newPlayerImageFile')
  private readonly newPlayerImageFile!: HTMLInputElement;

  private importedRegistration = false;
  private session = 0;
  private photoEdited = false;
  private readonly edited = new Set<string>();
  @state() private profileId?: number;
  @state() private loadingProfile = false;
  @state() private profileWarning = '';
  @state() private pastedImageBlob: Blob | null = null;
  @state() private pastedImagePreviewUrl = '';
  @state() private isUploadingImage = false;
  @state() private isReadingClipboardImage = false;
  @state() private imageError = '';
  @state() private saveState: 'idle' | 'saving' | 'error' | 'conflict' = 'idle';
  @state() private saveMessage = '';

  private get _isSaving() {
    return this.isUploadingImage || this.saveState === 'saving';
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.session++;
    this._revokePreviewUrl();
  }

  override render() {
    const sideLabel = this.side === 'local' ? 'local' : 'visitante';

    return html`
      <md-dialog
        id="dialogAddPlayer"
        type="modal"
        @closed=${this._onDialogClosed}
      >
        <div slot="headline">Agregar jugador ${sideLabel}</div>
        <div slot="content" class="dialog-form">
          ${
            this.loadingProfile || this.profileWarning
              ? html`<div class="full-width" role="status">
                  ${
                    this.loadingProfile
                      ? 'Consultando ficha y fotografía de Liga MX…'
                      : this.profileWarning
                  }
                  ${
                    this.profileId && !this.loadingProfile
                      ? html`<div class="image-actions">
                          <md-outlined-button
                            ?disabled=${this._isSaving}
                            @click=${this._loadProfile}
                            >Reintentar</md-outlined-button
                          >
                          <a
                            href="https://ligamx.net/cancha/jugador/${this.profileId}"
                            target="_blank"
                            rel="noopener noreferrer"
                            >Abrir ficha</a
                          >
                        </div>`
                      : null
                  }
                </div>`
              : null
          }
          <md-filled-text-field
            id="newPlayerName"
            label="Nombre corto"
            required
          ></md-filled-text-field>
          <md-filled-text-field
            id="newPlayerNumber"
            label="Número de jersey"
            type="number"
            required
          ></md-filled-text-field>
          <md-filled-select
            id="newPlayerPosition"
            label="Posición"
            class="full-width"
          >
            <md-select-option value="Portero"
              ><div slot="headline">Portero</div></md-select-option
            >
            <md-select-option value="Defensa"
              ><div slot="headline">Defensa</div></md-select-option
            >
            <md-select-option value="Medio"
              ><div slot="headline">Medio</div></md-select-option
            >
            <md-select-option value="Delantero"
              ><div slot="headline">Delantero</div></md-select-option
            >
          </md-filled-select>
          <md-filled-text-field
            id="newPlayerFullName"
            @input=${() => this.edited.add('FullName')}
            label="Nombre Completo"
            class="full-width"
          ></md-filled-text-field>
          <md-filled-text-field
            id="newPlayerNationality"
            @input=${() => this.edited.add('Nationality')}
            label="Nacionalidad"
          ></md-filled-text-field>
          <md-filled-text-field
            id="newPlayerBirthDate"
            @input=${() => this.edited.add('BirthDate')}
            label="Nacimiento"
            type="date"
          ></md-filled-text-field>
          <div class="image-input-section full-width">
            <input
              id="newPlayerImageFile"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              @change=${this._handleImageFile}
              hidden
            />
            <div
              class="image-paste-zone ${
                this.pastedImagePreviewUrl ? 'has-image' : ''
              }"
              tabindex="0"
              role="button"
              @paste=${this._handleImagePaste}
              title="Haz click aquí y pega una imagen con Ctrl+V o Cmd+V"
            >
              ${
                this.pastedImagePreviewUrl
                  ? html`<img
                      class="image-preview"
                      src=${this.pastedImagePreviewUrl}
                      alt="Vista previa de la foto del jugador"
                    />`
                  : html`<div>
                      <md-icon>content_paste</md-icon>
                      <p>Pega o elige la foto del jugador</p>
                      <p class="image-help">
                        En escritorio usa Ctrl+V o Cmd+V. En móvil usa el botón
                        Leer portapapeles.
                      </p>
                    </div>`
              }
            </div>
            <div class="image-actions">
              <p class=${this.imageError ? 'image-error' : 'image-help'}>
                ${
                  this.imageError ||
                  'La imagen se convertirá a JPEG y se subirá al guardar.'
                }
              </p>
              ${
                this.pastedImagePreviewUrl
                  ? html`
                      <md-outlined-button
                        @click=${() => {
                          this.photoEdited = true;
                          this._clearPastedImage();
                        }}
                      >
                        Quitar imagen
                      </md-outlined-button>
                    `
                  : null
              }
              <md-outlined-button
                @click=${() => this.newPlayerImageFile?.click()}
                ?disabled=${this._isSaving}
              >
                <md-icon slot="icon">image</md-icon>
                Elegir imagen
              </md-outlined-button>
              <md-outlined-button
                @click=${this._readImageFromClipboard}
                ?disabled=${this.isReadingClipboardImage || this._isSaving}
              >
                <md-icon slot="icon">content_paste_go</md-icon>
                ${
                  this.isReadingClipboardImage
                    ? 'Leyendo...'
                    : 'Leer portapapeles'
                }
              </md-outlined-button>
            </div>
          </div>
        </div>
        <div slot="actions">
          ${
            this.saveMessage
              ? html`<p
                  role="status"
                  aria-live="polite"
                  class=${
                    this.saveState === 'error' || this.saveState === 'conflict'
                      ? 'image-error'
                      : 'image-help'
                  }
                >
                  ${this.saveMessage}
                </p>`
              : null
          }
          <md-outlined-button @click=${this._cancel} ?disabled=${this._isSaving}
            >Cancelar</md-outlined-button
          >
          <md-filled-button
            @click=${this._save}
            ?disabled=${this._isSaving || this.loadingProfile}
            >${this.saveState === 'saving' ? 'Guardando…' : 'Guardar'}</md-filled-button
          >
        </div>
      </md-dialog>
    `;
  }

  /** Opens a fresh registration form once the host has supplied its team. */
  open(prefill?: OfficialLineupPlayer) {
    this._resetForm();
    this.importedRegistration = Boolean(prefill);
    const session = this.session;
    this.updateComplete.then(() => {
      if (session !== this.session) return;
      if (prefill) {
        this.newPlayerNameField.value = prefill.name;
        this.newPlayerPositionField.value = prefill.position ?? '';
        this.profileId = prefill.playerId;
        if (this.profileId) void this._loadProfile();
        else
          this.profileWarning =
            'Sin enlace a la ficha. Completa los datos manualmente.';
        this.newPlayerNumberField.value = String(prefill.number);
        this.newPlayerNumberField.readOnly = true;
      }
      this.renderRoot.querySelector<MdDialog>('#dialogAddPlayer')?.show();
    });
  }

  close() {
    this._cancel();
  }

  private async _loadProfile() {
    if (!this.profileId || this.loadingProfile || this._isSaving) return;
    const session = this.session;
    this.loadingProfile = true;
    this.profileWarning = '';
    try {
      const data = await fetchOfficialPlayerProfile(this.profileId);
      if (session !== this.session) return;
      const missing: string[] = [];
      for (const [key, field, value, label] of [
        [
          'FullName',
          this.newPlayerFullNameField,
          data.fullName,
          'nombre completo',
        ],
        [
          'Nationality',
          this.newPlayerNationalityField,
          data.nationality,
          'nacionalidad',
        ],
        [
          'BirthDate',
          this.newPlayerBirthDateField,
          data.birthDate,
          'fecha de nacimiento',
        ],
      ] as const) {
        if (this.edited.has(key) || field.value) continue;
        if (value) field.value = value;
        else missing.push(label);
      }
      if (!this.photoEdited && !this.pastedImageBlob && data.photo) {
        const bytes = Uint8Array.from(atob(data.photo.base64), c =>
          c.charCodeAt(0),
        );
        await this._setPastedImage(
          new Blob([bytes], { type: data.photo.mime }),
          true,
        );
      }
      if (session !== this.session) return;
      if (!this.photoEdited && !this.pastedImageBlob)
        missing.push('fotografía');
      if (missing.length) {
        this.profileWarning = `No se pudo obtener: ${missing.join(', ')}. Puedes continuar manualmente.`;
      }
    } catch {
      if (session === this.session) {
        this.profileWarning =
          'No se pudo consultar Liga MX. Puedes continuar manualmente.';
      }
    } finally {
      if (session === this.session) this.loadingProfile = false;
    }
  }

  private _resetForm() {
    this.session++;
    this.edited.clear();
    this.photoEdited = false;
    this.profileId = undefined;
    this.loadingProfile = false;
    this.profileWarning = '';
    if (this.newPlayerNameField) this.newPlayerNameField.value = '';
    if (this.newPlayerPositionField) this.newPlayerPositionField.value = '';
    if (this.newPlayerNumberField) {
      this.newPlayerNumberField.readOnly = false;
      this.newPlayerNumberField.value = '';
      this.newPlayerNumberField.setCustomValidity('');
    }
    if (this.newPlayerFullNameField) this.newPlayerFullNameField.value = '';
    if (this.newPlayerNationalityField)
      this.newPlayerNationalityField.value = '';
    if (this.newPlayerBirthDateField) this.newPlayerBirthDateField.value = '';
    this._clearPastedImage();
    this.imageError = '';
    this.isUploadingImage = false;
    this.isReadingClipboardImage = false;
    this.saveState = 'idle';
    this.saveMessage = '';
  }

  private _cancel() {
    this._resetForm();
    this.dialog?.close();
  }

  private _onDialogClosed() {
    this._resetForm();
    this.dispatchEvent(
      new CustomEvent('player-registration-dialog-closed', {
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _teamKey() {
    const teamName =
      this.side === 'local'
        ? this.match?.local || ''
        : this.match?.visitante || '';
    return teamName.replaceAll('.', '');
  }

  private _positionIndex(position: string) {
    const index = POSITION_ORDER.indexOf(position);
    return index === -1 ? POSITION_ORDER.length : index;
  }

  private async _save() {
    if (this.loadingProfile || this._isSaving) return;
    if (!this.isAdmin || !this.match || !this.side) return;
    const side = this.side;
    const teamKey = this._teamKey();
    const importing = this.importedRegistration;

    const name = this.newPlayerNameField?.value?.trim();
    const position = this.newPlayerPositionField?.value?.trim();
    const number = Number(this.newPlayerNumberField?.value);
    const birthDateInput = this.newPlayerBirthDateField?.value || '';
    const birthDate = birthDateInput.includes('-')
      ? birthDateInput.split('-').reverse().join('/')
      : birthDateInput;
    const fullName = this.newPlayerFullNameField?.value?.trim() || '';
    const nationality = this.newPlayerNationalityField?.value?.trim() || '';

    if (!name || !position || !Number.isInteger(number) || number < 1) {
      this.newPlayerNumberField?.setCustomValidity(
        !Number.isInteger(number) || number < 1
          ? 'Indica un número de jersey entero mayor que cero'
          : '',
      );
      this.newPlayerNumberField?.reportValidity();
      return;
    }
    if (this.players.some(player => player.number === number)) {
      this.newPlayerNumberField?.setCustomValidity(
        'Ese número ya está registrado en este equipo',
      );
      this.newPlayerNumberField?.reportValidity();
      return;
    }
    this.newPlayerNumberField?.setCustomValidity('');
    this.saveState = 'saving';
    this.saveMessage = 'Guardando jugador…';

    let imgSrc = '';
    if (this.pastedImageBlob) {
      this.isUploadingImage = true;
      this.imageError = '';
      try {
        imgSrc = await uploadPlayerImage(this.pastedImageBlob, teamKey, number);
      } catch (error) {
        console.error('Error uploading player image:', error);
        this.imageError = getPlayerImageErrorMessage(error);
        this.isUploadingImage = false;
        this.saveState = 'error';
        this.saveMessage = this.imageError;
        return;
      }
    }
    this.isUploadingImage = false;
    if (
      importing &&
      (!this.isAdmin || !this.dialog.open || teamKey !== this._teamKey())
    )
      return;

    const player: Player = {
      id: crypto.randomUUID(),
      name,
      position,
      number,
      imgSrc,
      birthDate,
      fullName,
      nationality,
    };
    const players = [...this.players, player].sort((a, b) => {
      const positionDifference =
        this._positionIndex(a.position) - this._positionIndex(b.position);
      if (positionDifference !== 0) return positionDifference;
      return a.number - b.number;
    });
    this.dispatchEvent(
      dispatchEventMatchUpdated(
        {
          ...(importing ? {} : this.additionalUpdates),
          [`/players/${teamKey}`]: players,
        },
        result => {
          if (!result.ok) {
            this.saveState = result.code === 'conflict' ? 'conflict' : 'error';
            this.saveMessage =
              (result.code === 'error' ? result.message : '') ||
              (this.saveState === 'conflict'
                ? 'Hay cambios remotos. Revisa antes de volver a guardar.'
                : 'No se pudo guardar el jugador. Inténtalo de nuevo.');
            return;
          }
          this.saveState = 'idle';
          this.saveMessage = '';
          this.dispatchEvent(
            new CustomEvent<PlayerCreatedDetail>('player-created', {
              detail: { side, player, players },
              bubbles: true,
              composed: true,
            }),
          );
          this._cancel();
        },
      ),
    );
  }

  private async _handleImagePaste(event: ClipboardEvent) {
    const imageItem = event.clipboardData?.items
      ? Array.from(event.clipboardData.items).find(item =>
          item.type.startsWith('image/'),
        )
      : null;
    if (!imageItem) {
      this.imageError = 'El portapapeles no contiene una imagen.';
      return;
    }
    const blob = imageItem.getAsFile();
    if (!blob) {
      this.imageError = 'No fue posible leer la imagen pegada.';
      return;
    }
    event.preventDefault();
    await this._setPastedImage(blob);
  }

  private async _readImageFromClipboard() {
    const session = this.session;
    this.isReadingClipboardImage = true;
    this.imageError = '';
    try {
      const image = await readImageFromClipboard();
      if (session === this.session) await this._setPastedImage(image);
    } catch (error) {
      if (session !== this.session) return;
      this.imageError =
        error instanceof Error
          ? error.message
          : 'No fue posible leer la imagen del portapapeles.';
    } finally {
      if (session === this.session) this.isReadingClipboardImage = false;
    }
  }

  private async _handleImageFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this._setPastedImage(file);
  }

  private async _setPastedImage(blob: Blob, fromProfile = false) {
    const session = this.session;
    if (!fromProfile) this.photoEdited = true;
    try {
      await validatePlayerImageForPreview(blob);
    } catch (error) {
      if (session === this.session && !fromProfile)
        this.imageError = getPlayerImageErrorMessage(error);
      return;
    }
    if (session !== this.session || (fromProfile && this.photoEdited)) return;
    this._revokePreviewUrl();
    this.pastedImageBlob = blob;
    this.pastedImagePreviewUrl = URL.createObjectURL(blob);
    this.imageError = '';
  }

  private readonly _clearPastedImage = () => {
    this._revokePreviewUrl();
    this.pastedImageBlob = null;
  };

  private _revokePreviewUrl() {
    if (!this.pastedImagePreviewUrl) return;
    URL.revokeObjectURL(this.pastedImagePreviewUrl);
    this.pastedImagePreviewUrl = '';
  }
}
