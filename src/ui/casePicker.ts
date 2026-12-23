import type { CaseEntry, CasesManifest, SequenceKey } from '../types';

export type CaseSelectHandler = (caseEntry: CaseEntry) => void;

const SEQUENCE_COLS: SequenceKey[] = ['CT', 'CTA', 'MRA', 'T1', 'DWI', 'ADC'];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCheckCell(hasSeq: boolean, label: string): string {
  if (hasSeq) {
    return `<td class="seq-cell has-seq" aria-label="${label} available"><span class="seq-check" aria-hidden="true">✓</span></td>`;
  }
  return `<td class="seq-cell no-seq" aria-label="${label} not available"><span class="seq-dash" aria-hidden="true">—</span></td>`;
}

export class CasePicker {
  private container: HTMLElement;
  private manifest: CasesManifest;
  private readiness: Record<string, boolean>;
  private onSelect: CaseSelectHandler;

  constructor(
    container: HTMLElement,
    manifest: CasesManifest,
    readiness: Record<string, boolean>,
    onSelect: CaseSelectHandler
  ) {
    this.container = container;
    this.manifest = manifest;
    this.readiness = readiness;
    this.onSelect = onSelect;
    this.render();
  }

  private render(): void {
    const rowsHtml = this.manifest.cases
      .map((c, idx) => {
        const isReady = this.readiness[c.id] !== false;
        const rowBadge = c.isMniReference
          ? `<span class="case-tag ref">Row 0 · Teaching Atlas</span>`
          : `<span class="case-tag ${c.dataset.startsWith('TopBrain') ? 'topbrain' : 'isles'}">${escapeHtml(c.dataset)}</span>`;
        const statusBadge = isReady
          ? ''
          : `<span class="case-tag missing" title="Run scripts/prepare_cases.py --fetch to download local git-ignored NIfTI volumes">Run prep script</span>`;

        return `
          <tr
            class="case-row ${isReady ? 'is-ready' : 'is-missing'} ${c.isMniReference ? 'is-mni' : ''}"
            data-case-id="${escapeHtml(c.id)}"
            tabindex="0"
            role="button"
            aria-label="Open ${escapeHtml(c.title)}"
          >
            <td class="subj-cell">
              <div class="subj-top">
                <span class="row-idx">${idx}</span>
                <span class="subj-title">${escapeHtml(c.title)}</span>
                ${rowBadge}
                ${statusBadge}
              </div>
              <div class="subj-meta">
                <code>${escapeHtml(c.subjectCode)}</code>
                <span>·</span>
                <span>${escapeHtml(c.coordinateSpaceLabel)}</span>
              </div>
            </td>
            ${SEQUENCE_COLS.map((seq) => renderCheckCell(Boolean(c.availability[seq]), seq)).join('')}
            <td class="notes-cell">
              <div class="notes-main">${escapeHtml(c.pathologyNotes)}</div>
            </td>
          </tr>
        `;
      })
      .join('');

    const missingAny = this.manifest.cases.some(
      (c) => !c.isMniReference && this.readiness[c.id] === false
    );

    const prepHintHtml = missingAny
      ? `
        <div class="case-prep-banner">
          <strong>Local Case Volumes Missing:</strong> Raw multi-subject NIfTIs in
          <code>public/data/cases/</code> are git-ignored to stay under GitHub's 100 MB limit.
          Fetch and validate all 5 real subjects (~270 MB total, no multi-GB archive download needed):
          <code>uv run --with nibabel --with numpy --with remotezip python scripts/prepare_cases.py --fetch</code>
        </div>
      `
      : '';

    const attributionsHtml = this.manifest.attributions
      .map(
        (a) => `
          <div class="attr-item">
            <strong>${escapeHtml(a.dataset)}:</strong> ${escapeHtml(a.license)}
            (<a href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.url)}</a>)
          </div>
        `
      )
      .join('');

    this.container.innerHTML = `
      <div class="picker-shell">
        <header class="picker-header">
          <div class="brand">
            <div class="brand-mark" aria-hidden="true"></div>
            <div>
              <h1>NeuroAtlas Multi-Subject Correlate Viewer</h1>
              <span class="subtitle">
                MNI152 Teaching Reference + Native-Space Vascular (TopBrain TB56) &amp; Acute Stroke (ISLES'24) Cases
              </span>
            </div>
          </div>
          <div class="picker-badges">
            <span class="layer-badge ready">${this.manifest.cases.length} Subjects Configured</span>
            <span class="layer-badge">Lazy NIfTI Loading</span>
            <span class="layer-badge slot">Educational · Zero PHI</span>
          </div>
        </header>

        <main class="picker-main">
          <div class="picker-card">
            <div class="picker-card-head">
              <div>
                <h2>Select a Subject or Reference Atlas</h2>
                <p>
                  Click any row below to lazy-load its verified NIfTI volumes into the synchronized 3D + 2D viewer.
                  MNI152 stereotaxic overlays automatically disable on native-space clinical scans.
                </p>
              </div>
            </div>

            ${prepHintHtml}

            <div class="case-table-wrap">
              <table class="case-table" aria-label="Neuroimaging subjects and available sequences">
                <thead>
                  <tr>
                    <th class="col-subj">Subject</th>
                    <th class="col-seq">CT</th>
                    <th class="col-seq">CTA</th>
                    <th class="col-seq">MRA</th>
                    <th class="col-seq">T1</th>
                    <th class="col-seq">DWI</th>
                    <th class="col-seq">ADC</th>
                    <th class="col-notes">Pathology / Notes</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml}
                </tbody>
              </table>
            </div>
          </div>
        </main>

        <footer class="picker-footer">
          <div class="attr-grid">
            ${attributionsHtml}
            <div class="attr-item">
              <strong>MNI152 Reference Atlases:</strong> FSL MNI152 T1 · Johns Hopkins Arterial Territories Atlas (Liu et al., 2023, CC BY-SA 4.0) ·
              Rorden Clinical CT (BSD) · Mouches &amp; Forkert TOF-MRA (CC0).
              <span class="status-edu">Educational use only · Not for clinical diagnosis · Zero PHI.</span>
            </div>
          </div>
        </footer>
      </div>
    `;

    this.container.querySelectorAll<HTMLTableRowElement>('.case-row').forEach((tr) => {
      const id = tr.dataset.caseId;
      const entry = this.manifest.cases.find((c) => c.id === id);
      if (!entry) return;
      const activate = () => {
        if (this.readiness[entry.id] === false) {
          alert(
            `Local NIfTI files for ${entry.title} are not present in public/data/cases/${entry.id}/.\n\nRun:\nuv run --with nibabel --with numpy --with remotezip python scripts/prepare_cases.py --fetch`
          );
          return;
        }
        this.onSelect(entry);
      };
      tr.addEventListener('click', activate);
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      });
    });
  }
}
