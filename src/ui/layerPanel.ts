import type { ArterialLevel, LayerState } from '../types';

export type LayerChangeHandler = (next: LayerState) => void;

function pct(val: number): string {
  return `${Math.round(val * 100)}%`;
}

export class LayerPanel {
  private container: HTMLElement;
  private state: LayerState;
  private onChange: LayerChangeHandler;

  constructor(
    container: HTMLElement,
    initialState: LayerState,
    onChange: LayerChangeHandler
  ) {
    this.container = container;
    this.state = { ...initialState };
    this.onChange = onChange;
    this.render();
  }

  updateState(next: LayerState): void {
    this.state = { ...next };
    this.syncControls();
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
    const setRange = (id: string, valId: string, val: number) => {
      const el = q<HTMLInputElement>(id);
      const lbl = q<HTMLElement>(valId);
      if (el) el.value = String(val);
      if (lbl) lbl.textContent = pct(val);
    };

    setCheck('#chk-base', this.state.baseVisible);
    setRange('#rng-base', '#val-base', this.state.baseOpacity);

    setCheck('#chk-ho', this.state.hoVisible);
    setRange('#rng-ho', '#val-ho', this.state.hoOpacity);

    setCheck('#chk-art', this.state.arterialVisible);
    setRange('#rng-art', '#val-art', this.state.arterialOpacity);

    setCheck('#chk-vasc', this.state.vascularVisible);
    setRange('#rng-vasc', '#val-vasc', this.state.vascularOpacity);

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
      ? '<span class="layer-badge ready">Loaded</span>'
      : '<span class="layer-badge slot">Drop-in slot</span>';

    const vascBody = this.state.vascularAvailable
      ? `
        <div class="slider-row">
          <label for="rng-vasc">Opacity</label>
          <input id="rng-vasc" type="range" min="0" max="1" step="0.05" value="${this.state.vascularOpacity}" />
          <span class="slider-val" id="val-vasc">${pct(this.state.vascularOpacity)}</span>
        </div>
      `
      : `
        <p class="layer-desc">
          No local Circle of Willis NIfTI found yet. To enable this layer, place an
          MNI152-aligned file at:
        </p>
        <div class="slot-hint">/public/data/vascular/${this.state.vascularFilename}</div>
      `;

    this.container.innerHTML = `
      <section class="layer-card">
        <div class="layer-header">
          <label class="layer-toggle">
            <input type="checkbox" id="chk-base" ${this.state.baseVisible ? 'checked' : ''} />
            <span>Base MRI (T1)</span>
          </label>
          <span class="layer-badge ready">MNI152</span>
        </div>
        <p class="layer-desc">FSL MNI152_T1_1mm_brain · 182×218×182 · LAS</p>
        <div class="slider-row">
          <label for="rng-base">Opacity</label>
          <input id="rng-base" type="range" min="0" max="1" step="0.05" value="${this.state.baseOpacity}" />
          <span class="slider-val" id="val-base">${pct(this.state.baseOpacity)}</span>
        </div>
      </section>

      <section class="layer-card">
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

      <section class="layer-card">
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

      <section class="layer-card ${this.state.vascularAvailable ? '' : 'disabled'}">
        <div class="layer-header">
          <label class="layer-toggle">
            <input
              type="checkbox"
              id="chk-vasc"
              ${this.state.vascularVisible ? 'checked' : ''}
              ${this.state.vascularAvailable ? '' : 'disabled'}
            />
            <span>Vascular (Circle of Willis)</span>
          </label>
          ${vascBadge}
        </div>
        ${vascBody}
      </section>

      <h2 class="panel-heading">v3 Ready Hooks</h2>
      <div class="future-list">
        <div class="future-item" title="/public/data/v3/${this.state.deepNucleiFilename ?? 'harvard_oxford_subcortical_182.nii.gz'}">
          <span>Deep Nuclei (H-O Subcortical)</span>
          <span class="layer-badge slot">v3 Hook</span>
        </div>
        <div class="future-item" title="/public/data/v3/${this.state.wmTractsFilename ?? 'jhu_icbm_dti_81_182.nii.gz'}">
          <span>White-Matter Tracts (JHU-ICBM-DTI-81)</span>
          <span class="layer-badge slot">v3 Hook</span>
        </div>
      </div>

      <h2 class="panel-heading">Planned Slots</h2>
      <div class="future-list">
        <div class="future-item">
          <span>Meninges / Dural Folds</span>
          <span class="layer-badge">Future</span>
        </div>
        <div class="future-item">
          <span>Non-contrast CT</span>
          <span class="layer-badge">Future</span>
        </div>
        <div class="future-item">
          <span>CT Angiography (CTA)</span>
          <span class="layer-badge">Future</span>
        </div>
      </div>

      <h2 class="panel-heading">Shortcuts</h2>
      <p class="layer-desc">
        <strong>Click / drag</strong> any view to snap crosshair.<br />
        <strong>Scroll</strong> inside a 2D slice to step slices.<br />
        <strong>Drag</strong> inside the 3D pane to rotate.<br />
        <strong>R</strong> to reset view &amp; crosshair.
      </p>
    `;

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
  }
}
