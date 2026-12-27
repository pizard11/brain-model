import {
  ALL_VESSEL_IDS,
  DEFAULT_COW_VARIANTS,
  VESSEL_SEGMENTS,
} from '../data/arterialGraph';
import type {
  CoWVariants,
  DisplayConvention,
  SimulationConfig,
  SimulationResult,
  VesselFlowStatus,
  VesselId,
} from '../types';
import type { NeuroBoiTimePhase } from '../utils/simulationToNeuroBoi';

export type SimulationChangeHandler = (config: SimulationConfig) => void;

export interface NeuroBoiBridgeCallbacks {
  onExamine: () => void;
  onTimePhaseChange: (phase: NeuroBoiTimePhase) => void;
}

interface SvgSegmentSpec {
  id: VesselId;
  d: string;
  width?: number;
  labelX?: number;
  labelY?: number;
  label?: string;
}

/**
 * Schematic SVG geometry in anatomical radiological orientation:
 * Patient Right (R) is on the viewer's LEFT; Patient Left (L) is on the viewer's RIGHT.
 */
const SVG_SEGMENTS: SvgSegmentSpec[] = [
  // Vertebrobasilar / Posterior fossa
  { id: 'R_VERT', d: 'M 100 250 L 116 206', width: 4, labelX: 80, labelY: 238, label: 'R VA' },
  { id: 'L_VERT', d: 'M 140 250 L 124 206', width: 4, labelX: 162, labelY: 238, label: 'L VA' },
  { id: 'R_PICA', d: 'M 106 232 L 70 238', width: 2.5, labelX: 52, labelY: 241, label: 'PICA' },
  { id: 'L_PICA', d: 'M 134 232 L 170 238', width: 2.5, labelX: 189, labelY: 241, label: 'PICA' },
  { id: 'BASILAR', d: 'M 120 206 L 120 144', width: 5, labelX: 120, labelY: 182, label: 'BA' },
  { id: 'R_AICA', d: 'M 120 190 L 76 196', width: 2.5, labelX: 56, labelY: 199, label: 'AICA' },
  { id: 'L_AICA', d: 'M 120 190 L 164 196', width: 2.5, labelX: 184, labelY: 199, label: 'AICA' },
  { id: 'R_SCA', d: 'M 120 156 L 74 166', width: 2.75, labelX: 55, labelY: 169, label: 'SCA' },
  { id: 'L_SCA', d: 'M 120 156 L 166 166', width: 2.75, labelX: 185, labelY: 169, label: 'SCA' },

  // PCA (P1, P2)
  { id: 'R_P1', d: 'M 120 144 L 84 134', width: 3.5 },
  { id: 'L_P1', d: 'M 120 144 L 156 134', width: 3.5 },
  { id: 'R_P2', d: 'M 84 134 L 40 150', width: 3.25, labelX: 30, labelY: 158, label: 'R P2' },
  { id: 'L_P2', d: 'M 156 134 L 200 150', width: 3.25, labelX: 210, labelY: 158, label: 'L P2' },

  // PCom bridges
  { id: 'R_PCOM', d: 'M 84 134 L 78 92', width: 2.75, labelX: 60, labelY: 117, label: 'PCom' },
  { id: 'L_PCOM', d: 'M 156 134 L 162 92', width: 2.75, labelX: 181, labelY: 117, label: 'PCom' },

  // ICA trunks (curved slightly from lateral)
  { id: 'R_ICA', d: 'M 58 118 L 78 92', width: 4.5, labelX: 43, labelY: 108, label: 'R ICA' },
  { id: 'L_ICA', d: 'M 182 118 L 162 92', width: 4.5, labelX: 197, labelY: 108, label: 'L ICA' },

  // MCA (M1, Lenticulostriate, M2 sup/inf)
  { id: 'R_M1', d: 'M 78 92 L 38 86', width: 4, labelX: 57, labelY: 79, label: 'M1' },
  { id: 'L_M1', d: 'M 162 92 L 202 86', width: 4, labelX: 183, labelY: 79, label: 'M1' },
  { id: 'R_LENT', d: 'M 58 89 L 60 66', width: 2.2, labelX: 58, labelY: 59, label: 'LS' },
  { id: 'L_LENT', d: 'M 182 89 L 180 66', width: 2.2, labelX: 182, labelY: 59, label: 'LS' },
  { id: 'R_M2_SUP', d: 'M 38 86 L 16 64', width: 2.8, labelX: 19, labelY: 55, label: 'M2s' },
  { id: 'R_M2_INF', d: 'M 38 86 L 14 104', width: 2.8, labelX: 19, labelY: 116, label: 'M2i' },
  { id: 'L_M2_SUP', d: 'M 202 86 L 224 64', width: 2.8, labelX: 221, labelY: 55, label: 'M2s' },
  { id: 'L_M2_INF', d: 'M 202 86 L 226 104', width: 2.8, labelX: 221, labelY: 116, label: 'M2i' },

  // ACA (A1, ACom, A2)
  { id: 'R_A1', d: 'M 78 92 L 100 54', width: 3.5 },
  { id: 'L_A1', d: 'M 162 92 L 140 54', width: 3.5 },
  { id: 'ACOM', d: 'M 100 54 L 140 54', width: 3, labelX: 120, labelY: 46, label: 'ACom' },
  { id: 'R_A2', d: 'M 100 54 L 94 18', width: 3.25, labelX: 76, labelY: 22, label: 'R A2' },
  { id: 'L_A2', d: 'M 140 54 L 146 18', width: 3.25, labelX: 164, labelY: 22, label: 'L A2' },
];

const STATUS_STYLE: Record<
  VesselFlowStatus,
  { stroke: string; dash?: string; opacity: number }
> = {
  normal: { stroke: '#60a5fa', opacity: 0.92 },
  collateral: { stroke: '#f59e0b', dash: '5 3', opacity: 1 },
  occluded: { stroke: '#ef4444', opacity: 1 },
  unperfused: { stroke: '#f43f5e', dash: '4 3', opacity: 0.95 },
  absent: { stroke: '#475569', dash: '2 4', opacity: 0.45 },
};

function buildDropdownOptions(
  selected: VesselId | null,
  vesselStatus: Record<VesselId, VesselFlowStatus>
): string {
  const groups: Array<
    'Anterior (Left)' | 'Anterior (Right)' | 'Circle of Willis' | 'Posterior'
  > = ['Anterior (Left)', 'Anterior (Right)', 'Circle of Willis', 'Posterior'];

  let html = `<option value="" ${selected === null ? 'selected' : ''}>None — Patent Circle</option>`;
  for (const grp of groups) {
    const items = ALL_VESSEL_IDS.filter(
      (id) => VESSEL_SEGMENTS[id].group === grp
    );
    html += `<optgroup label="${grp}">`;
    for (const id of items) {
      const m = VESSEL_SEGMENTS[id];
      const isAbsent = vesselStatus[id] === 'absent';
      html += `<option value="${id}" ${selected === id && !isAbsent ? 'selected' : ''} ${isAbsent ? 'disabled' : ''}>${m.shortLabel} — ${m.name}${isAbsent ? ' (Absent)' : ''}</option>`;
    }
    html += '</optgroup>';
  }
  return html;
}

export class ClotPanel {
  private container: HTMLElement;
  private config: SimulationConfig;
  private result: SimulationResult;
  private convention: DisplayConvention;
  private onChange: SimulationChangeHandler;
  private timePhase: NeuroBoiTimePhase;
  private bridge?: NeuroBoiBridgeCallbacks;

  constructor(
    container: HTMLElement,
    initialConfig: SimulationConfig,
    initialResult: SimulationResult,
    convention: DisplayConvention,
    onChange: SimulationChangeHandler,
    timePhase: NeuroBoiTimePhase = 'chronic',
    bridge?: NeuroBoiBridgeCallbacks
  ) {
    this.container = container;
    this.config = {
      ...initialConfig,
      variants: { ...initialConfig.variants },
    };
    this.result = initialResult;
    this.convention = convention;
    this.onChange = onChange;
    this.timePhase = timePhase;
    this.bridge = bridge;
    this.render();
  }

  updateResult(
    config: SimulationConfig,
    result: SimulationResult,
    convention: DisplayConvention,
    timePhase?: NeuroBoiTimePhase
  ): void {
    this.config = {
      ...config,
      variants: { ...config.variants },
    };
    this.result = result;
    this.convention = convention;
    if (timePhase) this.timePhase = timePhase;
    this.render();
  }

  private emit(patch: Partial<SimulationConfig>): void {
    this.config = {
      ...this.config,
      ...patch,
      variants: patch.variants ? { ...patch.variants } : { ...this.config.variants },
    };
    this.onChange({
      ...this.config,
      variants: { ...this.config.variants },
    });
  }

  private emitVariant(key: keyof CoWVariants, checked: boolean): void {
    const nextVariants: CoWVariants = {
      ...this.config.variants,
      [key]: checked,
    };
    const occ = this.config.occludedVessel;
    const becomesAbsent =
      (nextVariants.leftFetalPCA && occ === 'L_P1') ||
      (nextVariants.rightFetalPCA && occ === 'R_P1') ||
      (nextVariants.absentACom && occ === 'ACOM') ||
      (nextVariants.absentLPCom && occ === 'L_PCOM') ||
      (nextVariants.absentRPCom && occ === 'R_PCOM');
    this.emit({
      occludedVessel: becomesAbsent ? null : occ,
      variants: nextVariants,
    });
  }

  private renderSvg(): string {
    const isRad = this.convention === 'radiological';
    const leftSideText = isRad ? 'R' : 'L';
    const rightSideText = isRad ? 'L' : 'R';
    // Mirror horizontally around x=120 when neurological convention is active
    const groupTransform = isRad ? '' : 'transform="translate(240, 0) scale(-1, 1)"';

    const paths = SVG_SEGMENTS.map((seg) => {
      const status = this.result.vesselStatus[seg.id];
      const st = STATUS_STYLE[status];
      const isAbsent = status === 'absent';
      const isOccluded = !isAbsent && this.config.occludedVessel === seg.id;
      const meta = VESSEL_SEGMENTS[seg.id];
      const dashAttr = st.dash ? `stroke-dasharray="${st.dash}"` : '';
      const ariaLabel = isAbsent
        ? `${meta.name} (Congenitally absent under active variant)`
        : `Drop thrombus on ${meta.name}`;
      const titleText = isAbsent
        ? `${meta.name} (Congenitally absent under active variant)`
        : `${meta.name} (${status}) — Click to ${isOccluded ? 'clear' : 'drop thrombus'}`;
      return `
        <g class="cow-seg ${isOccluded ? 'is-occluded' : ''} ${isAbsent ? 'is-absent' : ''}" data-vessel="${seg.id}" role="button" tabindex="${isAbsent ? '-1' : '0'}" aria-disabled="${isAbsent ? 'true' : 'false'}" aria-label="${ariaLabel}">
          <title>${titleText}</title>
          <path d="${seg.d}" fill="none" stroke="transparent" stroke-width="13" stroke-linecap="round" />
          <path
            d="${seg.d}"
            fill="none"
            stroke="${st.stroke}"
            stroke-width="${isOccluded ? (seg.width ?? 3.5) + 1.5 : seg.width ?? 3.5}"
            stroke-linecap="round"
            opacity="${st.opacity}"
            ${dashAttr}
          />
          ${
            isOccluded
              ? `<path d="${seg.d}" class="clot-pulse" fill="none" stroke="#fecaca" stroke-width="1.6" stroke-dasharray="2 8" stroke-linecap="round" />`
              : ''
          }
        </g>
      `;
    }).join('');

    const labels = SVG_SEGMENTS.filter((s) => s.label && s.labelX !== undefined && s.labelY !== undefined)
      .map((s) => {
        const x = isRad ? s.labelX! : 240 - s.labelX!;
        const txt = isRad
          ? s.label!
          : s.label!;
        return `<text x="${x}" y="${s.labelY}" class="cow-label" text-anchor="middle">${txt}</text>`;
      })
      .join('');

    return `
      <svg class="cow-svg" viewBox="0 0 240 264" role="img" aria-label="Interactive Circle of Willis schematic">
        <text x="12" y="16" class="cow-hemi">${leftSideText}</text>
        <text x="228" y="16" class="cow-hemi" text-anchor="end">${rightSideText}</text>
        <text x="120" y="260" class="cow-sub" text-anchor="middle">
          ${isRad ? 'Radiological (L on Right)' : 'Neurological (L on Left)'}
        </text>
        <g ${groupTransform}>
          ${paths}
          <circle cx="120" cy="144" r="3" fill="#94a3b8" opacity="0.6" />
          <circle cx="120" cy="206" r="3" fill="#94a3b8" opacity="0.6" />
          <circle cx="78" cy="92" r="3.2" fill="#cbd5e1" opacity="0.85" />
          <circle cx="162" cy="92" r="3.2" fill="#cbd5e1" opacity="0.85" />
        </g>
        ${labels}
      </svg>
    `;
  }

  private render(): void {
    const v = this.config.variants;
    const anyVariant =
      v.absentACom || v.absentLPCom || v.absentRPCom || v.leftFetalPCA || v.rightFetalPCA;
    const isEmbedded =
      new URL(window.location.href).searchParams.get('embed') === '1' ||
      window.parent !== window;

    this.container.innerHTML = `
      <section class="layer-card">
        <div class="layer-header">
          <span class="card-title">Circle of Willis Clot Dropper</span>
          ${
            this.config.occludedVessel
              ? `<button type="button" id="btn-clear-clot" class="btn-mini">Clear Clot</button>`
              : `<span class="layer-badge ready">Interactive</span>`
          }
        </div>
        <p class="layer-desc">Click any artery segment below (or pick from the list) to drop a thrombus.</p>
        ${this.renderSvg()}
        <div class="cow-legend">
          <span><i class="dot" style="background:#60a5fa"></i>Perfused</span>
          <span><i class="dot" style="background:#f59e0b"></i>Collateral</span>
          <span><i class="dot" style="background:#ef4444"></i>Occluded / Infarct</span>
          <span><i class="dot" style="background:#475569"></i>Absent</span>
        </div>
        <label class="field-label" for="sel-vessel">Occluded segment</label>
        <select id="sel-vessel" class="select-input">
          ${buildDropdownOptions(this.config.occludedVessel, this.result.vesselStatus)}
        </select>
        ${
          this.bridge && !isEmbedded
            ? `
              <div class="neuroboi-bridge-box">
                <div class="segmented" role="group" aria-label="Neuro Boi clinical time phase">
                  <button type="button" id="btn-phase-acute" class="${this.timePhase === 'acute' ? 'active' : ''}">
                    Acute (Shock)
                  </button>
                  <button type="button" id="btn-phase-chronic" class="${this.timePhase === 'chronic' ? 'active' : ''}">
                    Chronic
                  </button>
                </div>
                <div class="layer-actions">
                  <button type="button" id="btn-examine-neuroboi" class="btn-pill active">
                    Examine in Neuro Boi ↗
                  </button>
                  <a href="/workbench.html" class="btn-pill btn-link-pill" title="Open side-by-side split-screen workbench">Workbench ⧉</a>
                </div>
              </div>
            `
            : ''
        }
      </section>

      <section class="layer-card">
        <div class="layer-header">
          <span class="card-title">CoW Anatomic Variants</span>
          ${
            anyVariant
              ? `<button type="button" id="btn-reset-variants" class="btn-mini">Reset</button>`
              : `<span class="layer-badge">Complete</span>`
          }
        </div>
        <div class="variant-list">
          <label class="check-row">
            <input type="checkbox" id="var-acom" ${v.absentACom ? 'checked' : ''} />
            <span>Absent ACom</span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="var-lpcom" ${v.absentLPCom ? 'checked' : ''} />
            <span>Hypoplastic / Absent L PCom</span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="var-rpcom" ${v.absentRPCom ? 'checked' : ''} />
            <span>Hypoplastic / Absent R PCom</span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="var-lfetal" ${v.leftFetalPCA ? 'checked' : ''} />
            <span>Left Fetal PCA</span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="var-rfetal" ${v.rightFetalPCA ? 'checked' : ''} />
            <span>Right Fetal PCA</span>
          </label>
        </div>
        <p class="sim-disclaimer">
          Educational schematic — graph-based Circle of Willis connectivity only, not patient-specific hemodynamics.
        </p>
      </section>
    `;

    // Bind SVG clicks & keyboard activation
    this.container.querySelectorAll<SVGGElement>('.cow-seg').forEach((g) => {
      const id = g.dataset.vessel as VesselId | undefined;
      if (!id) return;
      const toggle = () => {
        if (this.result.vesselStatus[id] === 'absent') return;
        this.emit({
          occludedVessel: this.config.occludedVessel === id ? null : id,
        });
      };
      g.addEventListener('click', toggle);
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
    });

    this.container
      .querySelector<HTMLSelectElement>('#sel-vessel')
      ?.addEventListener('change', (e) => {
        const val = (e.target as HTMLSelectElement).value as VesselId | '';
        this.emit({ occludedVessel: val === '' ? null : val });
      });

    this.container
      .querySelector<HTMLButtonElement>('#btn-clear-clot')
      ?.addEventListener('click', () => this.emit({ occludedVessel: null }));

    this.container
      .querySelector<HTMLButtonElement>('#btn-examine-neuroboi')
      ?.addEventListener('click', () => this.bridge?.onExamine());

    this.container
      .querySelector<HTMLButtonElement>('#btn-phase-acute')
      ?.addEventListener('click', () => {
        if (this.timePhase !== 'acute') {
          this.timePhase = 'acute';
          this.bridge?.onTimePhaseChange('acute');
        }
      });

    this.container
      .querySelector<HTMLButtonElement>('#btn-phase-chronic')
      ?.addEventListener('click', () => {
        if (this.timePhase !== 'chronic') {
          this.timePhase = 'chronic';
          this.bridge?.onTimePhaseChange('chronic');
        }
      });

    this.container
      .querySelector<HTMLButtonElement>('#btn-reset-variants')
      ?.addEventListener('click', () =>
        this.emit({ variants: { ...DEFAULT_COW_VARIANTS } })
      );

    const bindVar = (id: string, key: keyof CoWVariants) => {
      this.container
        .querySelector<HTMLInputElement>(id)
        ?.addEventListener('change', (e) =>
          this.emitVariant(key, (e.target as HTMLInputElement).checked)
        );
    };
    bindVar('#var-acom', 'absentACom');
    bindVar('#var-lpcom', 'absentLPCom');
    bindVar('#var-rpcom', 'absentRPCom');
    bindVar('#var-lfetal', 'leftFetalPCA');
    bindVar('#var-rfetal', 'rightFetalPCA');
  }
}
