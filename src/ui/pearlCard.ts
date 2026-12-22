import type {
  AtlasLabel,
  CrosshairSelection,
  PearlEntry,
  PearlsFile,
  SimulationResult,
} from '../types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rgbCss(color: [number, number, number]): string {
  return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
}

function findMatchingPearl(
  selection: CrosshairSelection,
  pearls: PearlsFile
): PearlEntry | null {
  if (selection.arterialSubLabel) {
    const subId = selection.arterialSubLabel.id;
    const hit = pearls.entries.find(
      (e) => e.matchType === 'arterial_sub' && e.matchIds?.includes(subId)
    );
    if (hit) return hit;
  }

  if (selection.arterialMajorLabel) {
    const majId = selection.arterialMajorLabel.id;
    const hit = pearls.entries.find(
      (e) => e.matchType === 'arterial_major' && e.matchIds?.includes(majId)
    );
    if (hit) return hit;
  }

  if (selection.hoLabel) {
    const hoName = selection.hoLabel.name.toLowerCase();
    const hit = pearls.entries.find(
      (e) =>
        e.matchType === 'harvard_oxford' &&
        (e.matchIds?.includes(selection.hoLabel!.id) ||
          (e.matchPattern && hoName.includes(e.matchPattern.toLowerCase())))
    );
    if (hit) return hit;
  }

  return null;
}

function renderLabelPill(label: AtlasLabel | null): string {
  if (!label) {
    return '<span class="empty-hint">None / outside label</span>';
  }
  return `
    <span class="label-pill">
      <span class="swatch" style="background:${rgbCss(label.color)}"></span>
      <span>${escapeHtml(label.name)}</span>
    </span>
  `;
}

function renderSimulationCard(sim: SimulationResult): string {
  const warningHtml =
    sim.variantWarnings.length > 0
      ? `<div class="sim-warning">${sim.variantWarnings.map(escapeHtml).join(' ')}</div>`
      : '';

  const infarctHtml =
    sim.infarctedLabels.length > 0
      ? `
        <div>
          <p class="pearl-section-label">Infarcted Territories (${sim.infarctedLabels.length})</p>
          <div class="chip-list">
            ${sim.infarctedLabels.map((l) => `<span class="chip infarct">${escapeHtml(l)}</span>`).join('')}
          </div>
        </div>
      `
      : '';

  const riskHtml =
    sim.atRiskLabels.length > 0
      ? `
        <div>
          <p class="pearl-section-label">At-Risk / Collateral-Dependent (${sim.atRiskLabels.length})</p>
          <div class="chip-list">
            ${sim.atRiskLabels.map((l) => `<span class="chip risk">${escapeHtml(l)}</span>`).join('')}
          </div>
        </div>
      `
      : '';

  const watershedHtml =
    sim.watershedLabels.length > 0
      ? `
        <div>
          <p class="pearl-section-label">Watershed / Border Zones (${sim.watershedLabels.length})</p>
          <div class="chip-list">
            ${sim.watershedLabels.map((l) => `<span class="chip watershed">${escapeHtml(l)}</span>`).join('')}
          </div>
        </div>
      `
      : '';

  const sparedHtml =
    sim.sparedNotes.length > 0
      ? `
        <div>
          <p class="pearl-section-label">Collateral Rescue</p>
          <ul class="pearl-list spared-list">
            ${sim.sparedNotes.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ul>
        </div>
      `
      : '';

  const deficitsHtml =
    sim.keyDeficits.length > 0
      ? `
        <div>
          <p class="pearl-section-label">Classic Syndrome / Deficits</p>
          <ul class="pearl-list">
            ${sim.keyDeficits.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}
          </ul>
        </div>
      `
      : '';

  const kickerLabel = sim.occludedVessel ? 'Clot Dropper' : 'Perfusion Mode';

  return `
    <h2 class="panel-heading">Stroke / Flow Summary</h2>
    <div class="pearl-box sim-box">
      <div class="pearl-kicker">
        <span class="tag tag-danger">${kickerLabel}</span>
        <span class="tag review">Educational Schematic</span>
      </div>
      <h3 class="pearl-title">${escapeHtml(sim.syndromeTitle)}</h3>
      <p class="pearl-body">${escapeHtml(sim.syndromeSummary)}</p>
      ${warningHtml}
      ${infarctHtml}
      ${riskHtml}
      ${watershedHtml}
      ${sparedHtml}
      ${deficitsHtml}
      <p class="layer-desc">${escapeHtml(sim.mechanismNote)}</p>
    </div>
  `;
}

export class PearlCard {
  private container: HTMLElement;
  private pearls: PearlsFile;

  constructor(container: HTMLElement, pearls: PearlsFile) {
    this.container = container;
    this.pearls = pearls;
    this.render(null, null);
  }

  render(
    selection: CrosshairSelection | null,
    simulation: SimulationResult | null = null
  ): void {
    const simHtml =
      simulation && simulation.isActive ? renderSimulationCard(simulation) : '';

    if (!selection) {
      this.container.innerHTML = `
        ${simHtml}
        <h2 class="panel-heading">Click-to-Learn Pearl</h2>
        <div class="pearl-box">
          <p class="empty-hint">
            Click anywhere on the 3D brain or 2D axial, coronal, or sagittal slices
            to inspect MNI152 coordinates, structural label, arterial territory, and
            vascular supply notes.
          </p>
        </div>
        <div class="disclaimer-box">
          <strong>Educational Use Only · Zero PHI</strong><br />
          ${escapeHtml(this.pearls.disclaimer)}
        </div>
      `;
      return;
    }

    const [mx, my, mz] = selection.mm;
    const [vx, vy, vz] = selection.vox;
    const pearl = findMatchingPearl(selection, this.pearls);

    const primaryTitle =
      pearl?.title ??
      selection.hoLabel?.name ??
      selection.arterialSubLabel?.name ??
      selection.arterialMajorLabel?.name ??
      'Outside labeled atlas';

    const pearlBodyHtml = pearl
      ? `
        <div class="pearl-box">
          <div class="pearl-kicker">
            <span class="tag">${escapeHtml(pearl.territory)}</span>
            <span class="tag review">${escapeHtml(pearl.reviewStatus)}</span>
          </div>
          <h3 class="pearl-title">${escapeHtml(pearl.title)}</h3>
          <div>
            <p class="pearl-section-label">Vascular Supply Summary</p>
            <p class="pearl-body">${escapeHtml(pearl.vascularSupply)}</p>
          </div>
          <div>
            <p class="pearl-section-label">Key Structures</p>
            <ul class="pearl-list">
              ${pearl.keyStructures.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
            </ul>
          </div>
          <div>
            <p class="pearl-section-label">Clinical Correlate</p>
            <p class="pearl-body">${escapeHtml(pearl.clinicalCorrelate)}</p>
          </div>
          <p class="layer-desc">
            Editable in <code>/public/data/pearls.json</code> · ${escapeHtml(this.pearls.note)}
          </p>
        </div>
      `
      : `
        <div class="pearl-box">
          <h3 class="pearl-title">${escapeHtml(primaryTitle)}</h3>
          <p class="empty-hint">
            No starter pearl matches this exact region yet. You can add an entry to
            <code>/public/data/pearls.json</code> using its label ID or name pattern.
          </p>
        </div>
      `;

    this.container.innerHTML = `
      ${simHtml}
      <h2 class="panel-heading">Selected Coordinate</h2>
      <div class="pearl-box">
        <div class="readout-row">
          <span class="readout-key">MNI (mm)</span>
          <span class="readout-val mono">${mx.toFixed(1)}, ${my.toFixed(1)}, ${mz.toFixed(1)}</span>
        </div>
        <div class="readout-row">
          <span class="readout-key">Voxel (ijk)</span>
          <span class="readout-val mono">${vx}, ${vy}, ${vz}</span>
        </div>
        <div class="readout-row">
          <span class="readout-key">Structure</span>
          <span class="readout-val">${renderLabelPill(selection.hoLabel)}</span>
        </div>
        <div class="readout-row">
          <span class="readout-key">Territory</span>
          <span class="readout-val">${renderLabelPill(selection.arterialMajorLabel)}</span>
        </div>
        <div class="readout-row">
          <span class="readout-key">Sub-region</span>
          <span class="readout-val">${renderLabelPill(selection.arterialSubLabel)}</span>
        </div>
      </div>

      <h2 class="panel-heading">Vascular Pearl</h2>
      ${pearlBodyHtml}

      <div class="disclaimer-box">
        <strong>Educational Use Only · Zero PHI</strong><br />
        ${escapeHtml(this.pearls.disclaimer)}
      </div>
    `;
  }
}
