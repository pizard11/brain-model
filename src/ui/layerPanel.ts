import type { ArterialLevel, BaseModality, LayerState } from '../types';
import { formatWindowLevelSummary } from './nativeCasePanel';

export type LayerChangeHandler = (next: LayerState) => void;

function pct(val: number): string {
  return `${Math.round(val * 100)}%`;
}

function baseDescription(modality: BaseModality): string {
  if (modality === 'ct_brain') {
    return 'Rorden et al. (2012) scct_unsmooth · Brain Window (WL 40 / WW 80 HU)';
  }
  if (modality === 'ct_bone') {
    return 'Rorden et al. (2012) scct_unsmooth · Bone / Wide Window (-300..1350 HU)';
  }
  return 'FSL MNI152_T1_1mm_brain · 182×218×182 · LAS';
}

export class LayerPanel {
  private container: HTMLElement;
  private state: LayerState;
  private onChange: LayerChangeHandler;
  private onResetWl?: () => void;

  constructor(
    container: HTMLElement,
    initialState: LayerState,
    onChange: LayerChangeHandler,
    onResetWl?: () => void
  ) {
    this.container = container;
    this.state = { ...initialState };
    this.onChange = onChange;
    this.onResetWl = onResetWl;
    this.render();
  }

  updateState(next: LayerState): void {
    this.state = { ...next };
    this.syncControls();
  }

  updateWindowReadout(calMin: number, calMax: number): void {
    this.state.calMin = calMin;
    this.state.calMax = calMax;
    const wlEl = this.container.querySelector<HTMLElement>('#mni-wl-readout');
    if (wlEl) {
      const unit = this.state.baseModality === 'mri' ? 'arb' : 'HU';
      wlEl.textContent = formatWindowLevelSummary(calMin, calMax, unit);
    }
  }

  private emit(patch: Partial<LayerState>): void {
    this.state = { ...this.state, ...patch };
    this.syncControls();
    this.onChange({ ...this.state });
  }

  private syncControls(): void {
    const q = <T extends HTMLElement>(sel: string) =>
      this.container.querySelector<T>(sel);

    const setCheck = (id: string, val: boolean) => {
      const el = q<HTMLInputElement>(id);
      if (el) el.checked = val;
    };
    const setRange = (id: string, valId: string, val: number, suffix?: string) => {
      const el = q<HTMLInputElement>(id);
      const lbl = q<HTMLElement>(valId);
      if (el) el.value = String(val);
      if (lbl) lbl.textContent = suffix !== undefined ? `${val}${suffix}` : pct(val);
    };

    setCheck('#chk-base', this.state.baseVisible);
    setRange('#rng-base', '#val-base', this.state.baseOpacity);

    const baseBadge = q<HTMLElement>('#badge-base');
    if (baseBadge) {
      baseBadge.textContent =
        this.state.baseModality === 'mri' ? 'MNI152' : 'Rorden CT';
    }
    const baseDesc = q<HTMLElement>('#desc-base');
    if (baseDesc) {
      baseDesc.textContent = baseDescription(this.state.baseModality);
    }

    if (this.state.calMin !== undefined && this.state.calMax !== undefined) {
      this.updateWindowReadout(this.state.calMin, this.state.calMax);
    }

    q<HTMLButtonElement>('#btn-mod-mri')?.classList.toggle(
      'active',
      this.state.baseModality === 'mri'
    );
    q<HTMLButtonElement>('#btn-mod-ct-brain')?.classList.toggle(
      'active',
      this.state.baseModality === 'ct_brain'
    );
    q<HTMLButtonElement>('#btn-mod-ct-bone')?.classList.toggle(
      'active',
      this.state.baseModality === 'ct_bone'
    );

    setCheck('#chk-ho', this.state.hoVisible);
    setRange('#rng-ho', '#val-ho', this.state.hoOpacity);

    setCheck('#chk-art', this.state.arterialVisible);
    setRange('#rng-art', '#val-art', this.state.arterialOpacity);

    setCheck('#chk-ws', this.state.watershedVisible);
    setRange('#rng-ws', '#val-ws', this.state.watershedOpacity);

    setCheck('#chk-vasc', this.state.vascularVisible);
    setRange('#rng-vasc', '#val-vasc', this.state.vascularOpacity);
    setRange('#rng-vasc-thr', '#val-vasc-thr', this.state.vascularThreshold, '%');

    const glassBtn = q<HTMLButtonElement>('#btn-glass-brain');
    if (glassBtn) {
      const isGlass = this.state.baseOpacity <= 0.45;
      glassBtn.classList.toggle('active', isGlass);
      glassBtn.textContent = isGlass ? 'Solid Brain' : '3D Glass Brain';
    }

    setCheck('#chk-cta', this.state.ctaVisible);
    setRange('#rng-cta', '#val-cta', this.state.ctaOpacity);

    q<HTMLButtonElement>('#btn-art-major')?.classList.toggle(
      'active',
      this.state.arterialLevel === 'major'
    );
    q<HTMLButtonElement>('#btn-art-sub')?.classList.toggle(
      'active',
      this.state.arterialLevel === 'sub'
    );
  }

  private render(): void {
    const vascBadge = this.state.vascularAvailable
      ? `<span class="layer-badge ready">${this.state.vascularSourceLabel}</span>`
      : '<span class="layer-badge slot">Drop-in slot</span>';

    const isGlass = this.state.baseOpacity <= 0.45;
    const defaultMin =
      this.state.calMin ??
      (this.state.baseModality === 'mri'
        ? 3000
        : this.state.baseModality === 'ct_brain'
          ? 0
          : -300);
    const defaultMax =
      this.state.calMax ??
      (this.state.baseModality === 'mri'
        ? 8000
        : this.state.baseModality === 'ct_brain'
          ? 80
          : 1350);

    const vascBody = this.state.vascularAvailable
      ? `
        <p class="layer-desc">
          Statistical TOF-MRA arterial probability atlas (Circle of Willis &amp; major branches).
        </p>
        <div class="slider-row">
          <label for="rng-vasc">Opacity</label>
          <input id="rng-vasc" type="range" min="0" max="1" step="0.05" value="${this.state.vascularOpacity}" />
          <span class="slider-val" id="val-vasc">${pct(this.state.vascularOpacity)}</span>
        </div>
        <div class="slider-row">
          <label for="rng-vasc-thr">Thresh</label>
          <input id="rng-vasc-thr" type="range" min="5" max="60" step="5" value="${this.state.vascularThreshold}" />
          <span class="slider-val" id="val-vasc-thr">${this.state.vascularThreshold}%</span>
        </div>
        <div class="layer-actions">
          <button type="button" id="btn-glass-brain" class="btn-pill ${isGlass ? 'active' : ''}">
            ${isGlass ? 'Solid Brain' : '3D Glass Brain'}
          </button>
        </div>
      `
      : `
        <p class="layer-desc">
          No local MRA / Circle of Willis NIfTI found yet. Place an MNI152-aligned file at:
        </p>
        <div class="slot-hint">/public/data/vascular/${this.state.vascularFilename}</div>
      `;

    const ctaCard = this.state.ctaAvailable
      ? `
        <section class="layer-card">
          <div class="layer-header">
            <label class="layer-toggle">
              <input type="checkbox" id="chk-cta" ${this.state.ctaVisible ? 'checked' : ''} />
              <span>CT Angiography (CTA)</span>
            </label>
            <span class="layer-badge ready">Loaded</span>
          </div>
          <div class="slider-row">
            <label for="rng-cta">Opacity</label>
            <input id="rng-cta" type="range" min="0" max="1" step="0.05" value="${this.state.ctaOpacity}" />
            <span class="slider-val" id="val-cta">${pct(this.state.ctaOpacity)}</span>
          </div>
        </section>
      `
      : `
        <div class="future-item" title="Drop-in path: /public/data/vascular/${this.state.ctaFilename}">
          <span>CT Angiography (CTA)</span>
          <span class="layer-badge slot">Drop-in</span>
        </div>
      `;

    this.container.innerHTML = `
      <section class="layer-card">
        <div class="layer-header">
          <label class="layer-toggle">
            <input type="checkbox" id="chk-base" ${this.state.baseVisible ? 'checked' : ''} />
            <span>Base Volume</span>
          </label>
          <span class="layer-badge ready" id="badge-base">${this.state.baseModality === 'mri' ? 'MNI152' : 'Rorden CT'}</span>
        </div>
        <div class="segmented three" role="group" aria-label="Base modality">
          <button type="button" id="btn-mod-mri" class="${this.state.baseModality === 'mri' ? 'active' : ''}">
            MRI (T1)
          </button>
          <button type="button" id="btn-mod-ct-brain" class="${this.state.baseModality === 'ct_brain' ? 'active' : ''}" ${this.state.ctAvailable ? '' : 'disabled'}>
            CT Brain
          </button>
          <button type="button" id="btn-mod-ct-bone" class="${this.state.baseModality === 'ct_bone' ? 'active' : ''}" ${this.state.ctAvailable ? '' : 'disabled'}>
            CT Bone
          </button>
        </div>
        <p class="layer-desc" id="desc-base">${baseDescription(this.state.baseModality)}</p>
        <div class="wl-box compact">
          <div class="wl-head">
            <span class="wl-title">Window / Level (Right-drag 2D)</span>
            <button type="button" id="btn-mni-reset-wl" class="btn-link">Reset W/L</button>
          </div>
          <div class="wl-readout mono" id="mni-wl-readout">
            ${formatWindowLevelSummary(
              defaultMin,
              defaultMax,
              this.state.baseModality === 'mri' ? 'arb' : 'HU'
            )}
          </div>
        </div>
        <div class="slider-row">
          <label for="rng-base">Opacity</label>
          <input id="rng-base" type="range" min="0" max="1" step="0.05" value="${this.state.baseOpacity}" />
          <span class="slider-val" id="val-base">${pct(this.state.baseOpacity)}</span>
        </div>
      </section>

      <section class="layer-card blind-hide ${this.state.vascularAvailable ? '' : 'disabled'}">
        <div class="layer-header">
          <label class="layer-toggle">
            <input
              type="checkbox"
              id="chk-vasc"
              ${this.state.vascularVisible ? 'checked' : ''}
              ${this.state.vascularAvailable ? '' : 'disabled'}
            />
            <span>Vascular (MRA / Vessels)</span>
          </label>
          ${vascBadge}
        </div>
        ${vascBody}
      </section>

      <section class="layer-card blind-hide">
        <div class="layer-header">
          <label class="layer-toggle">
            <input type="checkbox" id="chk-art" ${this.state.arterialVisible ? 'checked' : ''} />
            <span>Arterial Territories</span>
          </label>
          <span class="layer-badge ready">JHU 2023</span>
        </div>
        <p class="layer-desc">Liu et al., Sci Data 2023 · Atlas_182 (discrete LUT)</p>
        <div class="segmented" role="group" aria-label="Arterial territory granularity">
          <button type="button" id="btn-art-major" class="${this.state.arterialLevel === 'major' ? 'active' : ''}">
            Major (4)
          </button>
          <button type="button" id="btn-art-sub" class="${this.state.arterialLevel === 'sub' ? 'active' : ''}">
            Sub (30)
          </button>
        </div>
        <div class="slider-row">
          <label for="rng-art">Opacity</label>
          <input id="rng-art" type="range" min="0" max="1" step="0.05" value="${this.state.arterialOpacity}" />
          <span class="slider-val" id="val-art">${pct(this.state.arterialOpacity)}</span>
        </div>
        <div class="legend-grid">
          <div class="legend-item"><span class="swatch" style="background:rgb(239,68,68)"></span>ACA</div>
          <div class="legend-item"><span class="swatch" style="background:rgb(56,189,248)"></span>MCA</div>
          <div class="legend-item"><span class="swatch" style="background:rgb(52,211,153)"></span>PCA</div>
          <div class="legend-item"><span class="swatch" style="background:rgb(245,158,11)"></span>Vertebrobasilar</div>
        </div>
      </section>

      <section class="layer-card blind-hide">
        <div class="layer-header">
          <label class="layer-toggle">
            <input type="checkbox" id="chk-ws" ${this.state.watershedVisible ? 'checked' : ''} />
            <span>Watershed Border Zones</span>
          </label>
          <span class="layer-badge ready">Anatomy</span>
        </div>
        <p class="layer-desc">3 mm morphological junctions between JHU arterial beds</p>
        <div class="slider-row">
          <label for="rng-ws">Opacity</label>
          <input id="rng-ws" type="range" min="0" max="1" step="0.05" value="${this.state.watershedOpacity}" />
          <span class="slider-val" id="val-ws">${pct(this.state.watershedOpacity)}</span>
        </div>
        <div class="legend-grid">
          <div class="legend-item"><span class="swatch" style="background:rgb(250,204,21)"></span>ACA–MCA</div>
          <div class="legend-item"><span class="swatch" style="background:rgb(249,115,22)"></span>MCA–PCA</div>
          <div class="legend-item"><span class="swatch" style="background:rgb(236,72,153)"></span>Deep MCA–LS</div>
          <div class="legend-item"><span class="swatch" style="background:rgb(45,212,191)"></span>Cerebellar</div>
        </div>
      </section>

      <section class="layer-card blind-hide">
        <div class="layer-header">
          <label class="layer-toggle">
            <input type="checkbox" id="chk-ho" ${this.state.hoVisible ? 'checked' : ''} />
            <span>Lobes / Structures</span>
          </label>
          <span class="layer-badge ready">H-O 1mm</span>
        </div>
        <p class="layer-desc">Harvard-Oxford cortical &amp; subcortical (thr 25%, 113 labels)</p>
        <div class="slider-row">
          <label for="rng-ho">Opacity</label>
          <input id="rng-ho" type="range" min="0" max="1" step="0.05" value="${this.state.hoOpacity}" />
          <span class="slider-val" id="val-ho">${pct(this.state.hoOpacity)}</span>
        </div>
      </section>

      <h2 class="panel-heading blind-hide">Optional &amp; Planned Slots</h2>
      <div class="future-list blind-hide">
        ${ctaCard}
        <div class="future-item" title="/public/data/v3/${this.state.deepNucleiFilename ?? 'harvard_oxford_subcortical_182.nii.gz'}">
          <span>Deep Nuclei (H-O Subcortical)</span>
          <span class="layer-badge slot">v3 Hook</span>
        </div>
        <div class="future-item" title="/public/data/v3/${this.state.wmTractsFilename ?? 'jhu_icbm_dti_81_182.nii.gz'}">
          <span>White-Matter Tracts (JHU-DTI-81)</span>
          <span class="layer-badge slot">v3 Hook</span>
        </div>
        <div class="future-item">
          <span>Meninges / Dural Folds</span>
          <span class="layer-badge">Future</span>
        </div>
      </div>

      <h2 class="panel-heading">Shortcuts</h2>
      <p class="layer-desc">
        <strong>Left-click / drag</strong> any view to snap crosshair.<br />
        <strong>Right-click + drag</strong> any 2D slice for live Window/Level.<br />
        <strong>Scroll</strong> inside a 2D slice to step slices.<br />
        <strong>R</strong> to reset view &amp; crosshair.
      </p>
    `;

    // Bind controls
    this.container
      .querySelector<HTMLInputElement>('#chk-base')
      ?.addEventListener('change', (e) =>
        this.emit({ baseVisible: (e.target as HTMLInputElement).checked })
      );
    this.container
      .querySelector<HTMLInputElement>('#rng-base')
      ?.addEventListener('input', (e) =>
        this.emit({ baseOpacity: Number((e.target as HTMLInputElement).value) })
      );

    const setModality = (baseModality: BaseModality) =>
      this.emit({ baseModality, baseVisible: true, calMin: undefined, calMax: undefined });
    this.container
      .querySelector<HTMLButtonElement>('#btn-mod-mri')
      ?.addEventListener('click', () => setModality('mri'));
    this.container
      .querySelector<HTMLButtonElement>('#btn-mod-ct-brain')
      ?.addEventListener('click', () => setModality('ct_brain'));
    this.container
      .querySelector<HTMLButtonElement>('#btn-mod-ct-bone')
      ?.addEventListener('click', () => setModality('ct_bone'));

    this.container
      .querySelector<HTMLButtonElement>('#btn-mni-reset-wl')
      ?.addEventListener('click', () => this.onResetWl?.());

    this.container
      .querySelector<HTMLInputElement>('#chk-ho')
      ?.addEventListener('change', (e) =>
        this.emit({ hoVisible: (e.target as HTMLInputElement).checked })
      );
    this.container
      .querySelector<HTMLInputElement>('#rng-ho')
      ?.addEventListener('input', (e) =>
        this.emit({ hoOpacity: Number((e.target as HTMLInputElement).value) })
      );

    this.container
      .querySelector<HTMLInputElement>('#chk-art')
      ?.addEventListener('change', (e) =>
        this.emit({ arterialVisible: (e.target as HTMLInputElement).checked })
      );
    this.container
      .querySelector<HTMLInputElement>('#rng-art')
      ?.addEventListener('input', (e) =>
        this.emit({
          arterialOpacity: Number((e.target as HTMLInputElement).value),
        })
      );

    const setLevel = (level: ArterialLevel) =>
      this.emit({ arterialLevel: level, arterialVisible: true });
    this.container
      .querySelector<HTMLButtonElement>('#btn-art-major')
      ?.addEventListener('click', () => setLevel('major'));
    this.container
      .querySelector<HTMLButtonElement>('#btn-art-sub')
      ?.addEventListener('click', () => setLevel('sub'));

    this.container
      .querySelector<HTMLInputElement>('#chk-ws')
      ?.addEventListener('change', (e) =>
        this.emit({ watershedVisible: (e.target as HTMLInputElement).checked })
      );
    this.container
      .querySelector<HTMLInputElement>('#rng-ws')
      ?.addEventListener('input', (e) =>
        this.emit({
          watershedOpacity: Number((e.target as HTMLInputElement).value),
        })
      );

    this.container
      .querySelector<HTMLInputElement>('#chk-vasc')
      ?.addEventListener('change', (e) =>
        this.emit({ vascularVisible: (e.target as HTMLInputElement).checked })
      );
    this.container
      .querySelector<HTMLInputElement>('#rng-vasc')
      ?.addEventListener('input', (e) =>
        this.emit({
          vascularOpacity: Number((e.target as HTMLInputElement).value),
        })
      );
    this.container
      .querySelector<HTMLInputElement>('#rng-vasc-thr')
      ?.addEventListener('input', (e) =>
        this.emit({
          vascularThreshold: Number((e.target as HTMLInputElement).value),
        })
      );
    this.container
      .querySelector<HTMLButtonElement>('#btn-glass-brain')
      ?.addEventListener('click', () => {
        const nextOpacity = this.state.baseOpacity <= 0.45 ? 1 : 0.35;
        this.emit({ baseOpacity: nextOpacity, baseVisible: true, vascularVisible: true });
      });

    this.container
      .querySelector<HTMLInputElement>('#chk-cta')
      ?.addEventListener('change', (e) =>
        this.emit({ ctaVisible: (e.target as HTMLInputElement).checked })
      );
    this.container
      .querySelector<HTMLInputElement>('#rng-cta')
      ?.addEventListener('input', (e) =>
        this.emit({ ctaOpacity: Number((e.target as HTMLInputElement).value) })
      );
  }
}
