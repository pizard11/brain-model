import type {
  CaseEntry,
  NativeCaseState,
  SequenceKey,
  WindowLevelPreset,
} from '../types';

export interface NativePanelCallbacks {
  onSelectSequence: (seq: SequenceKey) => void;
  onSelectPreset: (preset: WindowLevelPreset) => void;
  onResetWindow: () => void;
  onBaseVisibilityOpacity: (visible: boolean, opacity: number) => void;
  onMaskChange: (maskId: string, visible: boolean, opacity: number) => void;
  onJumpLandmark: (mm: [number, number, number]) => void;
}

const SEQ_ORDER: SequenceKey[] = ['CT', 'CTA', 'MRA', 'T1', 'T2', 'FLAIR', 'DWI', 'ADC'];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pct(val: number): string {
  return `${Math.round(val * 100)}%`;
}

function fmtNum(val: number): string {
  const abs = Math.abs(val);
  if (abs > 0 && abs < 0.05) return val.toFixed(5);
  if (abs > 0 && abs < 10) return val.toFixed(2);
  if (abs < 100) return val.toFixed(1);
  return String(Math.round(val));
}

export function formatWindowLevelSummary(
  calMin: number,
  calMax: number,
  unit: string
): string {
  const ww = Math.max(0, calMax - calMin);
  const wl = 0.5 * (calMin + calMax);
  const u = unit && unit !== 'arb' && unit !== 'intensity' ? ` ${unit}` : '';
  return `WL ${fmtNum(wl)} / WW ${fmtNum(ww)}${u} (${fmtNum(calMin)}..${fmtNum(calMax)})`;
}

export class NativeCasePanel {
  private container: HTMLElement;
  private caseEntry: CaseEntry;
  private state: NativeCaseState;
  private callbacks: NativePanelCallbacks;

  constructor(
    container: HTMLElement,
    caseEntry: CaseEntry,
    state: NativeCaseState,
    callbacks: NativePanelCallbacks
  ) {
    this.container = container;
    this.caseEntry = caseEntry;
    this.state = state;
    this.callbacks = callbacks;
    this.render();
  }

  updateState(next: NativeCaseState, rerender = false): void {
    const seqChanged = next.activeSequence !== this.state.activeSequence;
    this.state = next;
    if (rerender || seqChanged) {
      this.render();
    } else {
      this.syncLiveValues();
    }
  }

  updateWindowOnly(calMin: number, calMax: number, presetId = 'custom'): void {
    this.state = {
      ...this.state,
      calMin,
      calMax,
      activePresetId: presetId,
    };
    const seqSpec = this.caseEntry.sequences[this.state.activeSequence];
    const wlEl = this.container.querySelector<HTMLElement>('#native-wl-readout');
    if (wlEl) {
      wlEl.textContent = formatWindowLevelSummary(
        calMin,
        calMax,
        seqSpec?.unit ?? ''
      );
    }
    this.container
      .querySelectorAll<HTMLButtonElement>('[data-preset-id]')
      .forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.presetId === presetId);
      });
  }

  private syncLiveValues(): void {
    const seqSpec = this.caseEntry.sequences[this.state.activeSequence];
    const wlEl = this.container.querySelector<HTMLElement>('#native-wl-readout');
    if (wlEl) {
      wlEl.textContent = formatWindowLevelSummary(
        this.state.calMin,
        this.state.calMax,
        seqSpec?.unit ?? ''
      );
    }

    const chkBase = this.container.querySelector<HTMLInputElement>('#chk-native-base');
    if (chkBase) chkBase.checked = this.state.baseVisible;
    const rngBase = this.container.querySelector<HTMLInputElement>('#rng-native-base');
    if (rngBase) rngBase.value = String(this.state.baseOpacity);
    const valBase = this.container.querySelector<HTMLElement>('#val-native-base');
    if (valBase) valBase.textContent = pct(this.state.baseOpacity);

    const glassBtn = this.container.querySelector<HTMLButtonElement>('#btn-native-glass');
    if (glassBtn) {
      const isGlass = this.state.baseOpacity <= 0.45;
      glassBtn.classList.toggle('active', isGlass);
      glassBtn.textContent = isGlass ? 'Solid Scan (100%)' : '3D Glass Scan (35%)';
    }
  }

  private render(): void {
    const availSeqs = SEQ_ORDER.filter((k) => Boolean(this.caseEntry.sequences[k]));
    const activeSeqSpec = this.caseEntry.sequences[this.state.activeSequence];
    const activeSpaceId = activeSeqSpec?.spaceId ?? '';
    const presets = activeSeqSpec?.presets ?? [];
    const isGlass = this.state.baseOpacity <= 0.45;

    const seqButtonsHtml = availSeqs
      .map((k) => {
        const spec = this.caseEntry.sequences[k]!;
        const isActive = k === this.state.activeSequence;
        return `
          <button
            type="button"
            class="seq-switch-btn ${isActive ? 'active' : ''}"
            data-seq="${k}"
          >
            ${escapeHtml(spec.label)}
          </button>
        `;
      })
      .join('');

    const presetButtonsHtml = presets
      .map(
        (p) => `
          <button
            type="button"
            class="preset-chip ${this.state.activePresetId === p.id ? 'active' : ''}"
            data-preset-id="${escapeHtml(p.id)}"
          >
            ${escapeHtml(p.label)}
          </button>
        `
      )
      .join('');

    const activeMasks = this.caseEntry.nativeMasks.filter(
      (m) => m.spaceId === activeSpaceId
    );

    const masksHtml =
      activeMasks.length > 0
        ? activeMasks
            .map((m) => {
              const ms = this.state.masks[m.id] ?? {
                visible: m.defaultVisible,
                opacity: m.defaultOpacity,
              };
              const swatchHtml = m.color
                ? `<span class="swatch" style="background:rgb(${m.color[0]},${m.color[1]},${m.color[2]})"></span>`
                : '';
              return `
                <section class="layer-card blind-hide">
                  <div class="layer-header">
                    <label class="layer-toggle">
                      <input
                        type="checkbox"
                        data-mask-chk="${escapeHtml(m.id)}"
                        ${ms.visible ? 'checked' : ''}
                      />
                      ${swatchHtml}
                      <span>${escapeHtml(m.name)}</span>
                    </label>
                    <span class="layer-badge ready">${escapeHtml(m.badge)}</span>
                  </div>
                  <p class="layer-desc">${escapeHtml(m.description)}</p>
                  <div class="slider-row">
                    <label>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value="${ms.opacity}"
                      data-mask-rng="${escapeHtml(m.id)}"
                    />
                    <span class="slider-val" data-mask-val="${escapeHtml(m.id)}">${pct(ms.opacity)}</span>
                  </div>
                </section>
              `;
            })
            .join('')
        : `
          <section class="layer-card blind-hide">
            <p class="layer-desc">No native segmentation masks registered for this sequence space.</p>
          </section>
        `;

    const activeLandmarks = this.caseEntry.landmarks.filter(
      (lm) => !lm.spaceId || lm.spaceId === activeSpaceId
    );

    const landmarksHtml =
      activeLandmarks.length > 0
        ? `
          <section class="layer-card blind-hide">
            <div class="layer-header">
              <span class="card-title">Snap to Target / Finding</span>
              <span class="layer-badge">Native mm</span>
            </div>
            <div class="landmark-list">
              ${activeLandmarks
                .map(
                  (lm, i) => `
                    <button type="button" class="btn-pill landmark-btn" data-lm-idx="${i}">
                      ⌖ ${escapeHtml(lm.label)}
                    </button>
                  `
                )
                .join('')}
            </div>
          </section>
        `
        : '';

    this.container.innerHTML = `
      <section class="layer-card">
        <div class="layer-header">
          <label class="layer-toggle">
            <input type="checkbox" id="chk-native-base" ${this.state.baseVisible ? 'checked' : ''} />
            <span>Active Sequence</span>
          </label>
          <span class="layer-badge ready">${escapeHtml(this.caseEntry.dataset)}</span>
        </div>

        <div class="seq-switch-grid cols-${Math.min(availSeqs.length, 4)}" role="group" aria-label="Available subject sequences">
          ${seqButtonsHtml}
        </div>

        <p class="layer-desc">${escapeHtml(activeSeqSpec?.description ?? '')}</p>

        <div class="wl-box">
          <div class="wl-head">
            <span class="wl-title">Window / Level</span>
            <button type="button" id="btn-native-reset-wl" class="btn-link">Reset W/L</button>
          </div>
          <div class="wl-readout mono" id="native-wl-readout">
            ${escapeHtml(
              formatWindowLevelSummary(
                this.state.calMin,
                this.state.calMax,
                activeSeqSpec?.unit ?? ''
              )
            )}
          </div>
          <div class="preset-grid">
            ${presetButtonsHtml}
          </div>
        </div>

        <div class="slider-row">
          <label for="rng-native-base">Opacity</label>
          <input id="rng-native-base" type="range" min="0" max="1" step="0.05" value="${this.state.baseOpacity}" />
          <span class="slider-val" id="val-native-base">${pct(this.state.baseOpacity)}</span>
        </div>

        <div class="layer-actions">
          <button type="button" id="btn-native-glass" class="btn-pill ${isGlass ? 'active' : ''}">
            ${isGlass ? 'Solid Scan (100%)' : '3D Glass Scan (35%)'}
          </button>
        </div>
      </section>

      <h2 class="panel-heading blind-hide">Subject-Native Masks</h2>
      ${masksHtml}

      ${landmarksHtml}

      <section class="layer-card safety-card blind-hide">
        <div class="layer-header">
          <span class="card-title">Native-Space Guardrail</span>
          <span class="layer-badge slot">MNI152 Off</span>
        </div>
        <p class="layer-desc">
          MNI152 stereotaxic overlays (JHU arterial territories, watershed border zones, Harvard-Oxford labels &amp; CoW simulator)
          are automatically disabled in patient-native space to prevent spatial misregistration.
        </p>
        <p class="layer-desc">${escapeHtml(this.caseEntry.alignmentSummary)}</p>
      </section>

      <h2 class="panel-heading">Shortcuts</h2>
      <p class="layer-desc">
        <strong>Left-click / drag</strong> any view to snap crosshair.<br />
        <strong>Right-click + drag</strong> any 2D slice for live Window/Level (↔ Width, ↕ Level).<br />
        <strong>Scroll</strong> inside a 2D slice to step slices.<br />
        <strong>R</strong> to reset view &amp; crosshair.
      </p>
    `;

    // Bind sequence switchers
    this.container
      .querySelectorAll<HTMLButtonElement>('[data-seq]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const seq = btn.dataset.seq as SequenceKey | undefined;
          if (seq && seq !== this.state.activeSequence) {
            this.callbacks.onSelectSequence(seq);
          }
        });
      });

    // Bind W/L presets & reset
    this.container
      .querySelectorAll<HTMLButtonElement>('[data-preset-id]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const pid = btn.dataset.presetId;
          const preset = presets.find((p) => p.id === pid);
          if (preset) this.callbacks.onSelectPreset(preset);
        });
      });

    this.container
      .querySelector<HTMLButtonElement>('#btn-native-reset-wl')
      ?.addEventListener('click', () => this.callbacks.onResetWindow());

    // Bind base visibility / opacity / glass
    this.container
      .querySelector<HTMLInputElement>('#chk-native-base')
      ?.addEventListener('change', (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        this.callbacks.onBaseVisibilityOpacity(checked, this.state.baseOpacity);
      });

    this.container
      .querySelector<HTMLInputElement>('#rng-native-base')
      ?.addEventListener('input', (e) => {
        const op = Number((e.target as HTMLInputElement).value);
        this.callbacks.onBaseVisibilityOpacity(this.state.baseVisible, op);
      });

    this.container
      .querySelector<HTMLButtonElement>('#btn-native-glass')
      ?.addEventListener('click', () => {
        const nextOp = this.state.baseOpacity <= 0.45 ? 1 : 0.35;
        this.callbacks.onBaseVisibilityOpacity(true, nextOp);
      });

    // Bind native masks
    this.container
      .querySelectorAll<HTMLInputElement>('[data-mask-chk]')
      .forEach((chk) => {
        chk.addEventListener('change', () => {
          const id = chk.dataset.maskChk!;
          const cur = this.state.masks[id];
          this.callbacks.onMaskChange(id, chk.checked, cur?.opacity ?? 0.75);
        });
      });

    this.container
      .querySelectorAll<HTMLInputElement>('[data-mask-rng]')
      .forEach((rng) => {
        rng.addEventListener('input', () => {
          const id = rng.dataset.maskRng!;
          const op = Number(rng.value);
          const lbl = this.container.querySelector<HTMLElement>(
            `[data-mask-val="${id}"]`
          );
          if (lbl) lbl.textContent = pct(op);
          const cur = this.state.masks[id];
          this.callbacks.onMaskChange(id, cur?.visible ?? true, op);
        });
      });

    // Bind landmarks
    this.container
      .querySelectorAll<HTMLButtonElement>('[data-lm-idx]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.lmIdx);
          const lm = activeLandmarks[idx];
          if (lm) this.callbacks.onJumpLandmark(lm.mm);
        });
      });
  }
}
