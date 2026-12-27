import './style.css';
import {
  ALL_VESSEL_IDS,
  DEFAULT_COW_VARIANTS,
  simulateOcclusion,
} from './data/arterialGraph';
import {
  loadAtlasMetadata,
  loadCasesManifest,
  loadPearls,
  loadTopBrainLabels,
  probeCasesReadiness,
  probeOptionalVolumes,
  probeV3Slots,
  type OptionalVolumesProbe,
} from './data/loader';
import type {
  AtlasLabel,
  AtlasMetadata,
  BaseModality,
  CaseEntry,
  CasesManifest,
  CoWVariants,
  CrosshairSelection,
  DisplayConvention,
  LayerState,
  NativeCaseState,
  PearlsFile,
  SequenceKey,
  SimulationConfig,
  SimulationResult,
  VesselId,
  WindowLevelPreset,
} from './types';
import { CasePicker } from './ui/casePicker';
import { ClotPanel } from './ui/clotPanel';
import { LayerPanel } from './ui/layerPanel';
import {
  formatWindowLevelSummary,
  NativeCasePanel,
} from './ui/nativeCasePanel';
import { PearlCard } from './ui/pearlCard';
import {
  atlasLookup,
  resolveTarget,
  type CoordSpace,
} from './utils/atlasLookup';
import {
  BLIND_MODE_STATUS_TEXT,
  sanitizeBrainStateForBlindMode,
} from './utils/blindMode';
import {
  DEFAULT_NEURO_BOI_URL,
  buildNeuroBoiUrl,
  mapSimulationToNeuroBoi,
  type NeuroBoiTimePhase,
} from './utils/simulationToNeuroBoi';
import {
  calRangeToWlWw,
  detectWindowLevelUnits,
  findMatchingPresetId,
  presetToBridgeWindowPreset,
  resolveWindowPresetForUnits,
  wlWwToCalRange,
  type BridgeWindowLevelState,
  type WindowLevelUnits,
} from './utils/windowLevel';
import {
  NiiVueController,
  type BrainSliceLayout,
} from './viewer/niivueController';

const COW_VARIANT_KEYS = Object.keys(DEFAULT_COW_VARIANTS) as Array<keyof CoWVariants>;

function isTrustedLocalOrigin(origin: string): boolean {
  if (origin === window.location.origin) return true;
  try {
    const u = new URL(origin);
    return (
      (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

const DIRECT_BRAIN_ACTION_TYPES = new Set([
  'requestBrainState',
  'getBrainState',
  'setBrainCrosshair',
  'setCrosshair',
  'focusTarget',
  'setBrainModality',
  'setModality',
  'setBrainView',
  'setSliceType',
  'setBrainLayer',
  'setLayer',
  'setBrainWindowLevel',
  'setWindowLevel',
  'setClot',
  'setBrainClot',
  'setBrainCase',
  'setCase',
]);

function resolveVesselId(raw: unknown): VesselId | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    trimmed.toLowerCase() === 'none' ||
    trimmed.toLowerCase() === 'clear' ||
    trimmed.toLowerCase() === 'null'
  ) {
    return null;
  }
  const upper = trimmed.toUpperCase().replace(/[\s-]+/g, '_');
  if (upper === 'BA' || upper === 'BASILAR_ARTERY') return 'BASILAR';
  if (upper === 'R_MCA') return 'R_M1';
  if (upper === 'L_MCA') return 'L_M1';
  if (upper === 'R_ACA') return 'R_A2';
  if (upper === 'L_ACA') return 'L_A2';
  if (upper === 'R_PCA') return 'R_P2';
  if (upper === 'L_PCA') return 'L_P2';
  return ALL_VESSEL_IDS.find((id) => id.toUpperCase() === upper);
}

function resolveCowVariantKey(raw: string): keyof CoWVariants | undefined {
  const norm = raw.trim().toLowerCase();
  return COW_VARIANT_KEYS.find((k) => k.toLowerCase() === norm);
}

interface AvailableModalityOption {
  id: string;
  label: string;
  mniModality?: BaseModality;
  nativeSequence?: SequenceKey;
}

interface ActionResult {
  ok: boolean;
  action: string;
  reason?: string;
}

function formatBridgeModality(
  mod: BaseModality
): 'mri_t1' | 'ct_brain' | 'ct_bone' {
  return mod === 'mri' ? 'mri_t1' : mod;
}

function formatNativeSequenceId(seqKey: SequenceKey, label: string): string {
  const lbl = label.toLowerCase();
  if (seqKey === 'MRA' && lbl.includes('tof')) return 'tof_mra';
  return seqKey.toLowerCase();
}

function buildAvailableModalities(
  caseEntry: CaseEntry | null,
  mniState: LayerState | null
): AvailableModalityOption[] {
  if (!caseEntry) return [];
  if (caseEntry.isMniReference) {
    const list: AvailableModalityOption[] = [
      { id: 'mri_t1', label: 'MRI (T1)', mniModality: 'mri' },
    ];
    if (mniState?.ctAvailable) {
      list.push(
        { id: 'ct_brain', label: 'CT Brain', mniModality: 'ct_brain' },
        { id: 'ct_bone', label: 'CT Bone', mniModality: 'ct_bone' }
      );
    }
    return list;
  }

  const out: AvailableModalityOption[] = [];
  for (const [key, spec] of Object.entries(caseEntry.sequences)) {
    if (!spec) continue;
    const seqKey = key as SequenceKey;
    out.push({
      id: formatNativeSequenceId(seqKey, spec.label),
      label: spec.label,
      nativeSequence: seqKey,
    });
  }
  return out;
}

function resolveAvailableModality(
  raw: unknown,
  options: AvailableModalityOption[]
): AvailableModalityOption | null {
  if (typeof raw !== 'string' || options.length === 0) return null;
  const norm = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const normSpace = norm.replace(/_/g, ' ');
  if (!norm) return null;

  // 1. Exact match on canonical id, sequence key, or label
  for (const opt of options) {
    const idNorm = opt.id.toLowerCase();
    const lblNorm = opt.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const seqNorm = opt.nativeSequence?.toLowerCase();
    if (norm === idNorm || norm === lblNorm || (seqNorm && norm === seqNorm)) {
      return opt;
    }
  }

  // 2. Light generic family matching against the active case's actual options
  const findByPred = (pred: (o: AvailableModalityOption) => boolean) =>
    options.find(pred) ?? null;

  if (norm === 't1' || norm === 'mri_t1') {
    return findByPred((o) => o.id === 'mri_t1' || o.id === 't1');
  }
  if (norm === 't2' || norm === 't2w') {
    return findByPred((o) => o.id === 't2');
  }
  if (norm === 'flair' || norm === 't2_flair' || norm === 't2flair') {
    return findByPred((o) => o.id === 'flair');
  }
  if (norm === 'mri') {
    return (
      findByPred((o) => o.id === 'mri_t1' || o.id === 't1') ??
      findByPred(
        (o) =>
          o.id === 't2' ||
          o.id === 'flair' ||
          o.id === 'dwi' ||
          o.id.includes('mri') ||
          o.id.includes('mra')
      )
    );
  }
  if (norm === 'mra' || norm === 'tof' || norm === 'tof_mra' || normSpace === 'tof mra') {
    return findByPred((o) => o.id.includes('mra') || o.label.toLowerCase().includes('mra'));
  }
  if (norm === 'ncct') {
    return findByPred((o) => o.id === 'ct' || o.label.toLowerCase().includes('ncct'));
  }
  if (norm === 'ct') {
    return (
      findByPred((o) => o.id === 'ct_brain' || o.id === 'ct') ??
      findByPred((o) => o.id === 'cta' || o.id.startsWith('ct'))
    );
  }
  if (norm === 'ct_brain' || norm === 'brain') {
    return findByPred((o) => o.id === 'ct_brain' || o.id === 'ct');
  }
  if (norm === 'ct_bone' || norm === 'bone') {
    return findByPred((o) => o.id === 'ct_bone');
  }
  if (norm === 'cta' || norm === 'angio' || norm === 'ct_angio') {
    return findByPred((o) => o.id === 'cta' || o.label.toLowerCase().includes('cta'));
  }
  if (norm === 'dwi' || norm === 'diffusion') {
    return findByPred((o) => o.id === 'dwi');
  }
  if (norm === 'adc') {
    return findByPred((o) => o.id === 'adc');
  }

  // 3. Substring fallback on id/label
  return findByPred(
    (o) =>
      o.id.toLowerCase().includes(norm) ||
      o.label.toLowerCase().includes(normSpace)
  );
}

function resolveSliceLayout(raw: unknown): BrainSliceLayout | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase();
  if (norm === 'axial' || norm === 'ax') return 'axial';
  if (norm === 'coronal' || norm === 'cor') return 'coronal';
  if (norm === 'sagittal' || norm === 'sag') return 'sagittal';
  if (norm === 'multiplanar' || norm === 'multi' || norm === 'grid') {
    return 'multiplanar';
  }
  if (norm === 'render' || norm === '3d') return 'render';
  return undefined;
}

function parseMniTuple(raw: unknown): [number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const x = Number(raw[0]);
  const y = Number(raw[1]);
  const z = Number(raw[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return null;
  }
  return [x, y, z];
}

declare global {
  interface Window {
    __neuroDebug?: {
      getSnapshot: () => ReturnType<NiiVueController['getDebugSnapshot']>;
      getBrainState: () => Record<string, unknown>;
      sampleMm: (mm: [number, number, number]) => CrosshairSelection;
      setCrosshairMm: (mm: [number, number, number]) => void;
      setBaseWindow: (calMin: number, calMax: number) => void;
      setBlindMode: (enabled: boolean) => void;
      openCase: (caseId: string) => Promise<void>;
      backToCases: () => Promise<void>;
    };
  }
}

function fmtShortWl(calMin: number, calMax: number): string {
  const fmt = (n: number) => {
    const a = Math.abs(n);
    if (a > 0 && a < 0.05) return n.toFixed(5);
    if (a > 0 && a < 10) return n.toFixed(2);
    if (a < 100) return n.toFixed(1);
    return String(Math.round(n));
  };
  return `${fmt(calMin)}..${fmt(calMax)}`;
}

async function bootstrap(): Promise<void> {
  const pickerView = document.getElementById('case-picker-view');
  const viewerView = document.getElementById('viewer-view');
  const workspaceEl = document.querySelector<HTMLElement>('.workspace');
  const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement | null;
  const sidebarEl = document.getElementById('layer-panel');
  const pearlEl = document.getElementById('pearl-card');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingText = document.getElementById('loading-text');
  const viewerTitle = document.getElementById('viewer-title');
  const viewerSubtitle = document.getElementById('viewer-subtitle');
  const coordSpaceLabel = document.getElementById('coord-space-label');
  const coordX = document.getElementById('coord-x');
  const coordY = document.getElementById('coord-y');
  const coordZ = document.getElementById('coord-z');
  const topbarWlText = document.getElementById('topbar-wl-text');
  const defaceBadgeEl = document.getElementById('canvas-deface-badge');
  const wlHudEl = document.getElementById('canvas-wl-hud');
  const statusHover = document.getElementById('status-hover');
  const btnBackCases = document.getElementById('btn-back-cases');
  const btnToggleLeft = document.getElementById('btn-toggle-left');
  const btnToggleRight = document.getElementById('btn-toggle-right');
  const btnConvention = document.getElementById('btn-convention');
  const btnReset = document.getElementById('btn-reset');
  const sliceViewButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      '#slice-view-toggle [data-slice-layout]'
    )
  );

  if (!pickerView || !viewerView || !canvas || !sidebarEl || !pearlEl) {
    throw new Error('Required DOM containers are missing from index.html');
  }

  const isEmbedded =
    new URL(window.location.href).searchParams.get('embed') === '1' ||
    window.parent !== window;
  if (isEmbedded) {
    document.getElementById('app')?.classList.add('is-embedded');
  }

  let manifest: CasesManifest;
  let readiness: Record<string, boolean>;

  try {
    manifest = await loadCasesManifest();
    readiness = await probeCasesReadiness(manifest.cases);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    pickerView.innerHTML = `<div class="picker-shell"><div class="error-banner">Failed to load case manifest: ${msg}</div></div>`;
    return;
  }

  // Lazy-cached metadata (only loaded when needed)
  let mniMetaCache: AtlasMetadata | null = null;
  let pearlsCache: PearlsFile | null = null;
  let mniOptVolsCache: OptionalVolumesProbe | null = null;
  let mniV3Cache: { deepNucleiAvailable: boolean; wmTractsAvailable: boolean } | null = null;
  let tb56LabelsCache: AtlasLabel[] | null = null;

  // Shared display state
  let activeCase: CaseEntry | null = null;
  let convention: DisplayConvention = 'radiological';
  let lastSelection: CrosshairSelection | null = null;
  let blindMode = false;
  let savedRightCollapsedBeforeBlind: boolean | null = null;
  let activeMniTab: 'layers' | 'clot' = 'layers';
  let savedMniTabBeforeBlind: 'layers' | 'clot' | null = null;

  // Active UI panel instances
  const pearlCard = new PearlCard(pearlEl, null);
  let activeLayerPanel: LayerPanel | null = null;
  let activeClotPanel: ClotPanel | null = null;
  let activeNativePanel: NativeCasePanel | null = null;
  let activeMniState: LayerState | null = null;
  let activeSimConfig: SimulationConfig | null = null;
  let activeSimResult: SimulationResult | null = null;
  let activeNativeState: NativeCaseState | null = null;
  let activeSetMniTab: ((tab: 'layers' | 'clot') => void) | null = null;
  let activeSwitchNativeSequence: ((nextSeq: SequenceKey) => Promise<void>) | null = null;
  let lastActionResult: ActionResult | null = null;
  let suppressIntermediateBroadcastDepth = 0;
  let nativeSeqReqId = 0;
  let commandQueue: Promise<void> = Promise.resolve();
  const enqueueViewerTask = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = commandQueue.then(fn, fn);
    commandQueue = run.then(
      () => undefined,
      (err) => console.error('[brain-model] viewer task error:', err)
    );
    return run;
  };
  let neuroBoiTimePhase: NeuroBoiTimePhase = 'chronic';
  let neuroBoiPopup: Window | null = null;

  const computeNeuroBoiBridgePayload = () => {
    const occluded = activeSimConfig?.occludedVessel
      ? [activeSimConfig.occludedVessel]
      : [];
    const infarcted = activeSimResult ? activeSimResult.infarctedSubIds : [];
    const mapped = mapSimulationToNeuroBoi(occluded, infarcted, neuroBoiTimePhase);
    return {
      mapped,
      message: {
        source: 'brain-model' as const,
        version: 1 as const,
        type: 'setLesions' as const,
        stateHash: mapped.stateHash,
        targetPane: 'A' as const,
        meta: {
          vessel: activeSimConfig?.occludedVessel ?? null,
          timePhase: neuroBoiTimePhase,
          summaryTags: mapped.summaryTags,
        },
      },
    };
  };

  const getActiveVolumeUnits = (): WindowLevelUnits => {
    if (!activeCase) return 'intensity';
    const seqKey: SequenceKey | undefined = activeCase.isMniReference
      ? activeMniState?.baseModality === 'mri'
        ? 'T1'
        : 'CT'
      : activeNativeState?.activeSequence;
    return detectWindowLevelUnits({
      unit: seqKey ? activeCase.sequences[seqKey]?.unit : undefined,
      isMniReference: activeCase.isMniReference,
      mniModality: activeMniState?.baseModality,
      nativeSequence: activeNativeState?.activeSequence,
    });
  };

  const getActiveVolumePresets = (): WindowLevelPreset[] => {
    if (!activeCase) return [];
    if (activeCase.isMniReference) {
      const seqKey: SequenceKey =
        activeMniState?.baseModality === 'mri' ? 'T1' : 'CT';
      return activeCase.sequences[seqKey]?.presets ?? [];
    }
    if (!activeNativeState) return [];
    return activeCase.sequences[activeNativeState.activeSequence]?.presets ?? [];
  };

  const getActiveCaseFindings = (): string[] => {
    if (!activeCase || !activeCase.landmarks?.length) return [];
    const activeSpaceId = activeCase.isMniReference
      ? 'mni152'
      : activeNativeState
        ? (activeCase.sequences[activeNativeState.activeSequence]?.spaceId ?? '')
        : '';
    return activeCase.landmarks
      .filter((lm) => !lm.spaceId || lm.spaceId === activeSpaceId)
      .map((lm) => lm.label);
  };

  const buildBrainStatePayload = () => {
    const coordSpace: CoordSpace = activeCase?.isMniReference ? 'mni152' : 'native';
    const availableOpts = buildAvailableModalities(activeCase, activeMniState);
    const availableModalities = availableOpts.map(({ id, label }) => ({ id, label }));
    const availableCases = manifest.cases
      .filter((c) => readiness[c.id] !== false)
      .map((c) => ({
        id: c.id,
        label: c.title,
        commercialOk: Boolean(c.commercialOk),
        ...(typeof c.isNormal === 'boolean' ? { isNormal: c.isNormal } : {}),
      }));
    const availableFindings = getActiveCaseFindings();

    let modality: string | null = null;
    if (activeCase?.isMniReference) {
      modality = formatBridgeModality(activeMniState?.baseModality ?? 'mri');
    } else if (activeCase && activeNativeState) {
      const seqSpec = activeCase.sequences[activeNativeState.activeSequence];
      modality = formatNativeSequenceId(
        activeNativeState.activeSequence,
        seqSpec?.label ?? activeNativeState.activeSequence
      );
    }

    const activePresets = getActiveVolumePresets();
    const availableWindowPresets = activePresets.map(presetToBridgeWindowPreset);

    const volWin = controller.getBaseVolumeWindowInfo();
    let windowLevel: BridgeWindowLevelState | null = null;
    if (activeCase && volWin) {
      const { wl, ww } = calRangeToWlWw(volWin.calMin, volWin.calMax);
      const units = getActiveVolumeUnits();
      const matchedPreset = findMatchingPresetId(
        volWin.calMin,
        volWin.calMax,
        activePresets
      );
      windowLevel = {
        wl,
        ww,
        units,
        dataRange: volWin.dataRange,
        ...(matchedPreset ? { preset: matchedPreset } : {}),
      };
    }

    const occludedVessels: VesselId[] =
      activeCase?.isMniReference && activeSimConfig?.occludedVessel
        ? [activeSimConfig.occludedVessel]
        : [];
    const collateralVessels: VesselId[] =
      activeCase?.isMniReference && activeSimResult
        ? ALL_VESSEL_IDS.filter(
            (id) => activeSimResult!.vesselStatus[id] === 'collateral'
          )
        : [];
    const infarctedSubIds: number[] =
      activeCase?.isMniReference && activeSimResult
        ? Array.from(activeSimResult.infarctedSubIds).sort((a, b) => a - b)
        : [];

    const sliceType = controller.getSliceLayout();
    const rawMm = lastSelection?.mm ?? controller.getCurrentCrosshairMm();
    const coords: [number, number, number] = [
      Math.round(rawMm[0] * 10) / 10,
      Math.round(rawMm[1] * 10) / 10,
      Math.round(rawMm[2] * 10) / 10,
    ];
    const mni: [number, number, number] | null =
      coordSpace === 'mni152' ? coords : null;

    const labelSet = new Set<string>();
    if (lastSelection) {
      if (lastSelection.isMniReference) {
        if (lastSelection.hoLabel?.name) labelSet.add(lastSelection.hoLabel.name);
        if (lastSelection.arterialMajorLabel?.name) {
          labelSet.add(lastSelection.arterialMajorLabel.name);
        }
        if (lastSelection.arterialSubLabel?.name) {
          labelSet.add(lastSelection.arterialSubLabel.name);
        }
      } else {
        for (const hit of lastSelection.nativeMaskHits) {
          const hitName = hit.label ? hit.label.name : hit.maskName;
          if (hitName) labelSet.add(hitName);
        }
      }
    }
    const activeLabels = Array.from(labelSet);

    return sanitizeBrainStateForBlindMode(
      {
        source: 'brain-model' as const,
        version: 1 as const,
        type: 'brainState' as const,
        caseId: activeCase?.id ?? null,
        caseLabel: activeCase?.title ?? null,
        availableCases,
        availableFindings,
        coordSpace,
        modality,
        availableModalities,
        windowLevel,
        availableWindowPresets,
        sliceType,
        coords,
        mni,
        activeLabels,
        occludedVessels,
        collateralVessels,
        infarctedSubIds,
        indexedTargetCount: atlasLookup.getDynamicEntryCount(),
        lastActionResult,
      },
      blindMode
    );
  };

  const broadcastBrainState = () => {
    const msg = buildBrainStatePayload();
    if (window.parent !== window) {
      window.parent.postMessage(msg, window.location.origin);
    }
    if (neuroBoiPopup && !neuroBoiPopup.closed) {
      neuroBoiPopup.postMessage(msg, DEFAULT_NEURO_BOI_URL);
    }
  };

  const pushLiveSyncToNeuroBoi = () => {
    const { message } = computeNeuroBoiBridgePayload();
    if (window.parent !== window) {
      window.parent.postMessage(message, window.location.origin);
    }
    if (neuroBoiPopup && !neuroBoiPopup.closed) {
      neuroBoiPopup.postMessage(
        {
          source: message.source,
          version: message.version,
          type: message.type,
          stateHash: message.stateHash,
          targetPane: message.targetPane,
        },
        DEFAULT_NEURO_BOI_URL
      );
    }
    broadcastBrainState();
  };

  const examineInNeuroBoi = () => {
    const { mapped } = computeNeuroBoiBridgePayload();
    if (window.parent !== window) {
      pushLiveSyncToNeuroBoi();
      return;
    }
    if (neuroBoiPopup && !neuroBoiPopup.closed) {
      pushLiveSyncToNeuroBoi();
      neuroBoiPopup.focus();
      return;
    }
    neuroBoiPopup = window.open(
      buildNeuroBoiUrl(mapped.stateHash, DEFAULT_NEURO_BOI_URL),
      'neuro-boi-exam'
    );
  };

  const applyMniSimulation = (nextConfig: SimulationConfig) => {
    if (!activeMniState) return;
    activeSimConfig = {
      occludedVessel: nextConfig.occludedVessel,
      variants: { ...nextConfig.variants },
    };
    activeSimResult = simulateOcclusion(activeSimConfig);
    activeClotPanel?.updateResult(
      activeSimConfig,
      activeSimResult,
      activeMniState.convention,
      neuroBoiTimePhase
    );
    controller.applySimulation(activeSimResult, activeMniState);
    pearlCard.render(lastSelection, activeSimResult);
    pushLiveSyncToNeuroBoi();
  };

  window.addEventListener('message', (event: MessageEvent) => {
    const d = event.data as {
      source?: unknown;
      version?: unknown;
      type?: unknown;
      enabled?: unknown;
      timePhase?: unknown;
      fromNeuroBoi?: unknown;
      action?: {
        type?: unknown;
        caseId?: unknown;
        vessel?: unknown;
        segment?: unknown;
        clot?: unknown;
        tab?: unknown;
        layout?: unknown;
        sliceType?: unknown;
        view?: unknown;
        variant?: unknown;
        enabled?: unknown;
        target?: unknown;
        query?: unknown;
        mni?: unknown;
        modality?: unknown;
        value?: unknown;
        layer?: unknown;
        name?: unknown;
        visible?: unknown;
        opacity?: unknown;
        level?: unknown;
        wl?: unknown;
        ww?: unknown;
        width?: unknown;
        reset?: unknown;
        preset?: unknown;
      };
    } | null;
    if (!d || typeof d !== 'object') return;

    if (
      d.source === 'workbench' &&
      d.version === 1 &&
      d.type === 'setTimePhase' &&
      event.origin === window.location.origin &&
      (d.timePhase === 'acute' || d.timePhase === 'chronic')
    ) {
      neuroBoiTimePhase = d.timePhase;
      if (activeClotPanel && activeSimConfig && activeSimResult) {
        activeClotPanel.updateResult(
          activeSimConfig,
          activeSimResult,
          convention,
          neuroBoiTimePhase
        );
      }
      if (d.fromNeuroBoi === true) {
        broadcastBrainState();
      } else {
        pushLiveSyncToNeuroBoi();
      }
      return;
    }

    const handleBrainCommand = async (action: {
      type?: unknown;
      caseId?: unknown;
      vessel?: unknown;
      segment?: unknown;
      clot?: unknown;
      clear?: unknown;
      tab?: unknown;
      layout?: unknown;
      sliceType?: unknown;
      view?: unknown;
      mode?: unknown;
      variant?: unknown;
      enabled?: unknown;
      target?: unknown;
      query?: unknown;
      label?: unknown;
      structure?: unknown;
      region?: unknown;
      mni?: unknown;
      coords?: unknown;
      mm?: unknown;
      x?: unknown;
      y?: unknown;
      z?: unknown;
      modality?: unknown;
      sequence?: unknown;
      id?: unknown;
      value?: unknown;
      layer?: unknown;
      name?: unknown;
      mask?: unknown;
      visible?: unknown;
      show?: unknown;
      opacity?: unknown;
      alpha?: unknown;
      level?: unknown;
      wl?: unknown;
      ww?: unknown;
      width?: unknown;
      windowCenter?: unknown;
      windowWidth?: unknown;
      reset?: unknown;
      preset?: unknown;
    }) => {
      const actionType = typeof action.type === 'string' ? action.type : 'unknown';
      console.debug('[brain-model] incoming brainCommand:', action);

      if (actionType === 'requestBrainState' || actionType === 'getBrainState') {
        broadcastBrainState();
        return;
      }

      if (actionType === 'brainBlindMode' && typeof action.enabled === 'boolean') {
        applyBlindMode(action.enabled);
        return;
      }

      if (actionType === 'setBrainCase' || actionType === 'setCase') {
        const resultAction = 'setBrainCase';
        const rawCaseId = action.caseId ?? action.id ?? action.value;
        if (typeof rawCaseId !== 'string' || !rawCaseId.trim()) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'Missing caseId',
          };
          broadcastBrainState();
          return;
        }
        const trimmed = rawCaseId.trim();
        const trimmedLower = trimmed.toLowerCase();
        const match = manifest.cases.find(
          (c) => c.id === trimmed || c.id.toLowerCase() === trimmedLower
        );
        if (!match) {
          const validIds = manifest.cases
            .filter((c) => readiness[c.id] !== false)
            .map((c) => c.id)
            .join(', ');
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: `Case "${trimmed}" not found (available: ${validIds || 'none'})`,
          };
          broadcastBrainState();
          return;
        }
        if (readiness[match.id] === false) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: `Case "${match.id}" is not locally available`,
          };
          broadcastBrainState();
          return;
        }
        if (activeCase?.id === match.id) {
          lastActionResult = { ok: true, action: resultAction };
          broadcastBrainState();
          return;
        }
        suppressIntermediateBroadcastDepth += 1;
        try {
          const res = await openCase(match);
          lastActionResult = res.ok
            ? { ok: true, action: resultAction }
            : {
                ok: false,
                action: resultAction,
                reason: res.error ?? `Failed to load case "${match.id}"`,
              };
        } finally {
          suppressIntermediateBroadcastDepth = Math.max(
            0,
            suppressIntermediateBroadcastDepth - 1
          );
        }
        broadcastBrainState();
        return;
      }

      if (actionType === 'setClot' || actionType === 'setBrainClot') {
        const resultAction = 'setClot';
        if (!activeCase?.isMniReference || !activeSimConfig) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'Clot simulation is only available on the MNI152 Reference Atlas',
          };
          console.debug('[brain-model] ignoring setClot:', lastActionResult.reason);
          broadcastBrainState();
          return;
        }
        const rawVessel =
          action.clear === true
            ? null
            : action.vessel !== undefined
              ? action.vessel
              : action.segment !== undefined
                ? action.segment
                : action.clot !== undefined
                  ? action.clot
                  : action.value;
        const resolved = resolveVesselId(rawVessel);
        if (resolved === undefined) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: `Unrecognized vessel "${String(rawVessel)}"`,
          };
          console.debug('[brain-model] unhandled setClot vessel:', rawVessel);
          broadcastBrainState();
          return;
        }
        lastActionResult = { ok: true, action: resultAction };
        applyMniSimulation({
          ...activeSimConfig,
          occludedVessel: resolved,
        });
        return;
      }

      if (
        actionType === 'setBrainCrosshair' ||
        actionType === 'setCrosshair' ||
        actionType === 'focusTarget'
      ) {
        const resultAction = 'setBrainCrosshair';
        if (!activeCase) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'No case is currently loaded',
          };
          broadcastBrainState();
          return;
        }

        const directMni = parseMniTuple(action.mni);
        const directCoords =
          parseMniTuple(action.coords) ??
          parseMniTuple(action.mm) ??
          (action.x !== undefined && action.y !== undefined && action.z !== undefined
            ? parseMniTuple([action.x, action.y, action.z])
            : null);

        if (directMni && !activeCase.isMniReference) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: `Cannot apply MNI152 coordinates on native-space case "${activeCase.title}"`,
          };
          console.debug('[brain-model] blocked MNI coords on native case:', action);
          broadcastBrainState();
          return;
        }

        const explicitCoords = directMni ?? directCoords;
        if (explicitCoords) {
          lastActionResult = { ok: true, action: resultAction };
          snapViewerToTargetMm(explicitCoords);
          return;
        }

        const targetQuery =
          typeof action.target === 'string'
            ? action.target
            : typeof action.query === 'string'
              ? action.query
              : typeof action.label === 'string'
                ? action.label
                : typeof action.structure === 'string'
                  ? action.structure
                  : typeof action.region === 'string'
                    ? action.region
                    : typeof action.name === 'string'
                      ? action.name
                      : typeof action.vessel === 'string'
                        ? action.vessel
                        : typeof action.value === 'string'
                          ? action.value
                          : null;

        if (!targetQuery) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'Missing target name or coordinates',
          };
          broadcastBrainState();
          return;
        }

        const res = resolveTarget(targetQuery);
        if (res.ok && res.coords) {
          lastActionResult = { ok: true, action: resultAction };
          snapViewerToTargetMm(res.coords);
        } else {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason:
              res.reason ??
              `Target "${targetQuery}" not indexed on this case; available: ${atlasLookup.getAvailableTargetsSummary()}`,
          };
          console.debug('[brain-model] target lookup failed:', lastActionResult.reason);
          broadcastBrainState();
        }
        return;
      }

      if (actionType === 'setBrainModality' || actionType === 'setModality') {
        const resultAction = 'setBrainModality';
        if (!activeCase) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'No case is currently loaded',
          };
          broadcastBrainState();
          return;
        }

        const rawMod =
          action.modality ?? action.sequence ?? action.id ?? action.value;
        const availableOpts = buildAvailableModalities(activeCase, activeMniState);
        const matched = resolveAvailableModality(rawMod, availableOpts);

        if (!matched) {
          const validIds = availableOpts.map((o) => o.id).join(', ');
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: `Modality "${String(rawMod)}" is not available on ${activeCase.title} (available: ${validIds || 'none'})`,
          };
          console.debug('[brain-model] unhandled modality:', lastActionResult.reason);
          broadcastBrainState();
          return;
        }

        if (activeCase.isMniReference && activeMniState && matched.mniModality) {
          const savedMm: [number, number, number] = lastSelection?.mm
            ? [...lastSelection.mm]
            : controller.getCurrentCrosshairMm();
          activeMniState.baseModality = matched.mniModality;
          activeMniState.baseVisible = true;
          activeMniState.calMin = undefined;
          activeMniState.calMax = undefined;
          activeLayerPanel?.updateState(activeMniState);
          controller.applyState(activeMniState, true);
          lastActionResult = { ok: true, action: resultAction };
          snapViewerToTargetMm(savedMm);
          return;
        }

        if (!activeCase.isMniReference && matched.nativeSequence && activeSwitchNativeSequence) {
          suppressIntermediateBroadcastDepth += 1;
          try {
            await activeSwitchNativeSequence(matched.nativeSequence);
            lastActionResult = { ok: true, action: resultAction };
          } catch (err) {
            lastActionResult = {
              ok: false,
              action: resultAction,
              reason:
                err instanceof Error
                  ? err.message
                  : `Failed to switch sequence to "${matched.nativeSequence}"`,
            };
          } finally {
            suppressIntermediateBroadcastDepth = Math.max(
              0,
              suppressIntermediateBroadcastDepth - 1
            );
          }
          broadcastBrainState();
          return;
        }

        lastActionResult = {
          ok: false,
          action: resultAction,
          reason: `Unable to switch modality to "${matched.id}" on ${activeCase.title}`,
        };
        broadcastBrainState();
        return;
      }

      if (
        actionType === 'setBrainWindowLevel' ||
        actionType === 'setWindowLevel'
      ) {
        const resultAction = 'setBrainWindowLevel';
        if (!activeCase || !controller.getBaseVolumeWindowInfo()) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'No case is currently loaded',
          };
          broadcastBrainState();
          return;
        }

        if (action.reset === true) {
          if (activeCase.isMniReference) {
            controller.resetMniWindow();
          } else if (activeNativeState) {
            const firstPreset =
              activeCase.sequences[activeNativeState.activeSequence]?.presets[0];
            if (firstPreset) {
              controller.setBaseWindow(
                firstPreset.calMin,
                firstPreset.calMax,
                true
              );
            } else {
              const info = controller.getBaseVolumeWindowInfo();
              if (info) {
                controller.setBaseWindow(
                  info.dataRange[0],
                  info.dataRange[1],
                  true
                );
              }
            }
          }
          lastActionResult = { ok: true, action: resultAction };
          broadcastBrainState();
          return;
        }

        if (action.preset !== undefined && action.preset !== null) {
          const activePresets = getActiveVolumePresets();
          const activeUnits = getActiveVolumeUnits();
          const presetRes = resolveWindowPresetForUnits(
            action.preset,
            activePresets,
            activeUnits
          );
          if (!presetRes.ok) {
            lastActionResult = {
              ok: false,
              action: resultAction,
              reason: presetRes.reason,
            };
            broadcastBrainState();
            return;
          }
          if (
            activeCase.isMniReference &&
            activeMniState &&
            activeMniState.baseModality !== 'mri'
          ) {
            if (presetRes.preset.id === 'ct_bone') {
              activeMniState.baseModality = 'ct_bone';
              activeLayerPanel?.updateState(activeMniState);
            } else if (presetRes.preset.id === 'ct_brain') {
              activeMniState.baseModality = 'ct_brain';
              activeLayerPanel?.updateState(activeMniState);
            }
          }
          controller.setBaseWindow(
            presetRes.preset.calMin,
            presetRes.preset.calMax,
            true
          );
          lastActionResult = { ok: true, action: resultAction };
          broadcastBrainState();
          return;
        }

        const rawWl =
          action.wl !== undefined
            ? action.wl
            : action.level !== undefined
              ? action.level
              : action.windowCenter;
        const rawWw =
          action.ww !== undefined
            ? action.ww
            : action.width !== undefined
              ? action.width
              : action.windowWidth;
        const conv = wlWwToCalRange(rawWl, rawWw);
        if (!conv.ok) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: conv.reason,
          };
          broadcastBrainState();
          return;
        }

        controller.setBaseWindow(conv.calMin, conv.calMax, true);
        lastActionResult = { ok: true, action: resultAction };
        broadcastBrainState();
        return;
      }

      if (actionType === 'setBrainLayer' || actionType === 'setLayer') {
        const resultAction = 'setBrainLayer';
        if (!activeCase) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'No case is currently loaded',
          };
          broadcastBrainState();
          return;
        }
        const rawLayer =
          typeof action.layer === 'string'
            ? action.layer
            : typeof action.name === 'string'
              ? action.name
              : typeof action.mask === 'string'
                ? action.mask
                : typeof action.id === 'string'
                  ? action.id
                  : null;
        if (!rawLayer) {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason: 'Missing layer name',
          };
          console.debug('[brain-model] unhandled setLayer (missing layer):', action);
          broadcastBrainState();
          return;
        }
        const layerNorm = rawLayer.trim().toLowerCase();
        const explicitVis =
          typeof action.enabled === 'boolean'
            ? action.enabled
            : typeof action.visible === 'boolean'
              ? action.visible
              : typeof action.show === 'boolean'
                ? action.show
                : typeof action.value === 'boolean'
                  ? action.value
                  : undefined;
        const rawOp =
          typeof action.opacity === 'number'
            ? action.opacity
            : typeof action.alpha === 'number'
              ? action.alpha
              : undefined;
        const nextOpacity =
          rawOp !== undefined && Number.isFinite(rawOp)
            ? Math.min(1, Math.max(0, rawOp > 1 && rawOp <= 100 ? rawOp / 100 : rawOp))
            : undefined;
        const resolveVis = (curVis: boolean): boolean =>
          explicitVis !== undefined
            ? explicitVis
            : nextOpacity !== undefined
              ? nextOpacity > 0
              : !curVis;

        if (activeCase.isMniReference && activeMniState) {
          let changed = false;
          if (layerNorm === 'base' || layerNorm === 'scan' || layerNorm === 'anatomy') {
            activeMniState.baseVisible = resolveVis(activeMniState.baseVisible);
            if (nextOpacity !== undefined) activeMniState.baseOpacity = nextOpacity;
            changed = true;
          } else if (layerNorm === 'vessels' || layerNorm === 'vascular' || layerNorm === 'mra') {
            if (activeMniState.vascularAvailable) {
              activeMniState.vascularVisible = resolveVis(
                activeMniState.vascularVisible
              );
              if (nextOpacity !== undefined) activeMniState.vascularOpacity = nextOpacity;
              changed = true;
            }
          } else if (layerNorm === 'territories' || layerNorm === 'arterial') {
            activeMniState.arterialVisible = resolveVis(
              activeMniState.arterialVisible
            );
            if (action.level === 'major' || action.level === 'sub') {
              activeMniState.arterialLevel = action.level;
            }
            if (nextOpacity !== undefined) activeMniState.arterialOpacity = nextOpacity;
            changed = true;
          } else if (layerNorm === 'watershed' || layerNorm === 'borderzone') {
            activeMniState.watershedVisible = resolveVis(
              activeMniState.watershedVisible
            );
            if (nextOpacity !== undefined) activeMniState.watershedOpacity = nextOpacity;
            changed = true;
          } else if (
            layerNorm === 'lobes' ||
            layerNorm === 'structures' ||
            layerNorm === 'ho' ||
            layerNorm === 'harvard_oxford'
          ) {
            activeMniState.hoVisible = resolveVis(activeMniState.hoVisible);
            if (nextOpacity !== undefined) activeMniState.hoOpacity = nextOpacity;
            changed = true;
          }

          if (changed) {
            activeLayerPanel?.updateState(activeMniState);
            controller.applyState(activeMniState);
            lastActionResult = { ok: true, action: resultAction };
          } else {
            lastActionResult = {
              ok: false,
              action: resultAction,
              reason: `Layer "${rawLayer}" is not available on MNI152`,
            };
            console.debug('[brain-model] unhandled layer name:', rawLayer);
          }
          broadcastBrainState();
          return;
        }

        if (!activeCase.isMniReference && activeNativeState) {
          if (layerNorm === 'base' || layerNorm === 'scan' || layerNorm === 'anatomy') {
            activeNativeState.baseVisible = resolveVis(
              activeNativeState.baseVisible
            );
            if (nextOpacity !== undefined) activeNativeState.baseOpacity = nextOpacity;
            activeNativePanel?.updateState({ ...activeNativeState }, false);
            controller.applyNativeState(activeNativeState);
            lastActionResult = { ok: true, action: resultAction };
            broadcastBrainState();
            return;
          }

          const curSeqSpec = activeCase.sequences[activeNativeState.activeSequence];
          const spaceMasks = activeCase.nativeMasks.filter(
            (m) => !curSeqSpec || m.spaceId === curSeqSpec.spaceId
          );
          const matchedMask = spaceMasks.find((m) => {
            const idL = m.id.toLowerCase();
            const nameL = m.name.toLowerCase();
            if (idL === layerNorm || nameL.includes(layerNorm)) return true;
            if (
              (layerNorm === 'vessels' ||
                layerNorm === 'vascular' ||
                layerNorm === 'cow' ||
                layerNorm === 'arteries') &&
              (idL.includes('tb56') || idL.includes('cow') || nameL.includes('vessel'))
            ) {
              return true;
            }
            if (
              (layerNorm === 'infarct' ||
                layerNorm === 'lesion' ||
                layerNorm === 'core') &&
              (idL.includes('infarct') || nameL.includes('infarct') || nameL.includes('lesion'))
            ) {
              return true;
            }
            if (
              (layerNorm === 'clot' ||
                layerNorm === 'thrombus' ||
                layerNorm === 'lvo') &&
              (idL.includes('lvo') || idL.includes('clot') || nameL.includes('thrombus'))
            ) {
              return true;
            }
            return false;
          });

          if (matchedMask) {
            const cur = activeNativeState.masks[matchedMask.id] ?? {
              visible: matchedMask.defaultVisible,
              opacity: matchedMask.defaultOpacity,
            };
            activeNativeState.masks[matchedMask.id] = {
              visible: resolveVis(cur.visible),
              opacity: nextOpacity ?? cur.opacity,
            };
            activeNativePanel?.updateState({ ...activeNativeState }, false);
            controller.applyNativeState(activeNativeState);
            lastActionResult = { ok: true, action: resultAction };
          } else {
            const availMasks = spaceMasks.map((m) => m.id).join(', ') || 'none';
            lastActionResult = {
              ok: false,
              action: resultAction,
              reason: `Layer "${rawLayer}" not found on ${activeCase.title} (available: ${availMasks})`,
            };
          }
          broadcastBrainState();
          return;
        }
        return;
      }

      if (actionType === 'setBrainView' || actionType === 'setSliceType') {
        const resultAction = 'setBrainView';
        let viewUpdated = false;
        if (action.tab === 'layers' || action.tab === 'clot') {
          if (blindMode && action.tab === 'clot') {
            savedMniTabBeforeBlind = 'clot';
          } else {
            activeSetMniTab?.(action.tab);
          }
          viewUpdated = true;
        }
        const resolvedLayout = resolveSliceLayout(
          action.sliceType ??
            action.layout ??
            action.view ??
            action.mode ??
            action.value
        );
        if (resolvedLayout) {
          applySliceLayout(resolvedLayout, false);
          viewUpdated = true;
        }
        if (
          typeof action.variant === 'string' &&
          activeCase?.isMniReference &&
          activeSimConfig
        ) {
          const variantKey = resolveCowVariantKey(action.variant);
          if (variantKey) {
            const nextEnabled =
              typeof action.enabled === 'boolean'
                ? action.enabled
                : !activeSimConfig.variants[variantKey];
            lastActionResult = { ok: true, action: resultAction };
            applyMniSimulation({
              ...activeSimConfig,
              variants: {
                ...activeSimConfig.variants,
                [variantKey]: nextEnabled,
              },
            });
            return;
          }
        }
        if (viewUpdated) {
          lastActionResult = { ok: true, action: resultAction };
        } else {
          lastActionResult = {
            ok: false,
            action: resultAction,
            reason:
              'Invalid or missing sliceType/view (expected: axial, coronal, sagittal, multiplanar, render)',
          };
        }
        broadcastBrainState();
        return;
      }

      lastActionResult = {
        ok: false,
        action: actionType,
        reason: `Unhandled brainCommand action "${actionType}"`,
      };
      console.debug('[brain-model] unhandled brainCommand action:', action);
      broadcastBrainState();
    };

    if (!isTrustedLocalOrigin(event.origin)) return;
    if (d.source === 'brain-model') return;
    if (d.version !== undefined && d.version !== 1) return;

    if (d.type === 'brainBlindMode' && typeof d.enabled === 'boolean') {
      const nextBlind = d.enabled;
      commandQueue = commandQueue
        .then(() => {
          applyBlindMode(nextBlind);
        })
        .catch((err) => {
          console.error('[brain-model] brainBlindMode failed:', err);
        });
      return;
    }

    let incomingAction: Record<string, unknown> | null = null;
    if (d.type === 'brainCommand') {
      if (d.action && typeof d.action === 'object') {
        incomingAction = d.action as Record<string, unknown>;
      } else if (typeof d.action === 'string') {
        incomingAction = { ...(d as Record<string, unknown>), type: d.action };
      }
    } else if (typeof d.type === 'string' && DIRECT_BRAIN_ACTION_TYPES.has(d.type)) {
      incomingAction = d as Record<string, unknown>;
    }

    if (incomingAction) {
      const actionToRun = incomingAction;
      commandQueue = commandQueue
        .then(() => handleBrainCommand(actionToRun))
        .catch((err) => {
          console.error('[brain-model] brainCommand failed:', err);
        });
    }
  });

  const setLoading = (visible: boolean, msg?: string) => {
    if (msg && loadingText) loadingText.textContent = msg;
    loadingOverlay?.classList.toggle('hidden', !visible);
  };

  const syncConventionButton = () => {
    if (!btnConvention) return;
    const isRad = convention === 'radiological';
    btnConvention.textContent = isRad
      ? 'Radiological (L on R)'
      : 'Neurological (L on L)';
    btnConvention.classList.toggle('active', !isRad);
  };
  syncConventionButton();

  const handleWindowChange = (calMin: number, calMax: number) => {
    if (topbarWlText) {
      topbarWlText.textContent = fmtShortWl(calMin, calMax);
    }
    if (activeCase?.isMniReference && activeLayerPanel && activeMniState) {
      activeMniState.calMin = calMin;
      activeMniState.calMax = calMax;
      activeLayerPanel.updateWindowReadout(calMin, calMax);
    } else if (activeCase && !activeCase.isMniReference && activeNativePanel && activeNativeState) {
      const seqSpec = activeCase.sequences[activeNativeState.activeSequence];
      const matchedPresetId = findMatchingPresetId(
        calMin,
        calMax,
        seqSpec?.presets ?? []
      );
      activeNativeState.calMin = calMin;
      activeNativeState.calMax = calMax;
      activeNativeState.activePresetId = matchedPresetId ?? 'custom';
      activeNativePanel.updateWindowOnly(
        calMin,
        calMax,
        activeNativeState.activePresetId
      );
    }
  };

  const handleWlDragState = (
    isDragging: boolean,
    calMin: number,
    calMax: number
  ) => {
    if (!wlHudEl) return;
    if (!isDragging) {
      wlHudEl.classList.add('hidden');
      if (activeCase) broadcastBrainState();
      return;
    }
    const unit =
      activeCase && !activeCase.isMniReference
        ? (activeCase.sequences[activeNativeState?.activeSequence ?? 'CT']?.unit ?? '')
        : activeMniState?.baseModality === 'mri'
          ? 'arb'
          : 'HU';
    wlHudEl.textContent = formatWindowLevelSummary(calMin, calMax, unit);
    wlHudEl.classList.remove('hidden');
  };

  const updateStatusHover = (sel: CrosshairSelection | null) => {
    if (!statusHover) return;
    if (blindMode) {
      statusHover.textContent = BLIND_MODE_STATUS_TEXT;
      return;
    }
    const parts: string[] = [];
    if (sel) {
      if (sel.isMniReference) {
        if (sel.arterialSubLabel) parts.push(sel.arterialSubLabel.name);
        else if (sel.arterialMajorLabel) parts.push(sel.arterialMajorLabel.name);
        if (sel.hoLabel) parts.push(sel.hoLabel.name);
      } else {
        for (const h of sel.nativeMaskHits) {
          parts.push(h.label ? h.label.name : h.maskName);
        }
      }
    }
    statusHover.textContent =
      parts.length > 0
        ? parts.join(' · ')
        : 'Left-click/drag to snap crosshair · Right-click/drag 2D slice for live Window/Level.';
  };

  const handleSelection = (sel: CrosshairSelection) => {
    lastSelection = sel;
    if (coordX) coordX.textContent = sel.mm[0].toFixed(1);
    if (coordY) coordY.textContent = sel.mm[1].toFixed(1);
    if (coordZ) coordZ.textContent = sel.mm[2].toFixed(1);

    pearlCard.render(sel, activeCase?.isMniReference ? activeSimResult : null);

    updateStatusHover(sel);

    if (activeCase && suppressIntermediateBroadcastDepth === 0) {
      broadcastBrainState();
    }
  };

  const controller = new NiiVueController(
    handleSelection,
    handleWindowChange,
    handleWlDragState
  );

  const syncSliceViewButtons = (
    layout: BrainSliceLayout = controller.getSliceLayout()
  ) => {
    for (const btn of sliceViewButtons) {
      const isActive = btn.dataset.sliceLayout === layout;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  };

  const applySliceLayout = (layout: BrainSliceLayout, broadcast = true) => {
    controller.setSliceLayout(layout);
    syncSliceViewButtons(layout);
    if (broadcast) {
      broadcastBrainState();
    }
  };

  syncSliceViewButtons();
  for (const btn of sliceViewButtons) {
    btn.addEventListener('click', () => {
      const layout = resolveSliceLayout(btn.dataset.sliceLayout);
      if (layout) {
        applySliceLayout(layout, true);
      }
    });
  }

  /**
   * Single verified crosshair snap entry point shared by sidebar
   * "Snap to Target / Finding" buttons and AI `setBrainCrosshair` / `focusTarget`.
   */
  const snapViewerToTargetMm = (
    mm: [number, number, number]
  ): [number, number, number] => controller.snapToTargetMm(mm);

  // Collapsible sidebars (auto-collapse right Details panel when <1050px or embedded in workbench)
  let leftCollapsed = false;
  let rightCollapsed = isEmbedded || window.innerWidth < 1050;

  const syncSidebarLayout = (triggerResize = true) => {
    workspaceEl?.classList.toggle('left-collapsed', leftCollapsed);
    workspaceEl?.classList.toggle('right-collapsed', rightCollapsed);
    if (btnToggleLeft) {
      btnToggleLeft.classList.toggle('active', !leftCollapsed);
      btnToggleLeft.setAttribute('aria-pressed', String(!leftCollapsed));
    }
    if (btnToggleRight) {
      btnToggleRight.classList.toggle('active', !rightCollapsed);
      btnToggleRight.setAttribute('aria-pressed', String(!rightCollapsed));
    }
    if (triggerResize) {
      controller.resize();
    }
  };
  syncSidebarLayout(false);

  btnToggleLeft?.addEventListener('click', () => {
    leftCollapsed = !leftCollapsed;
    if (!leftCollapsed && window.innerWidth <= 860) {
      rightCollapsed = true;
    }
    syncSidebarLayout(true);
  });

  btnToggleRight?.addEventListener('click', () => {
    rightCollapsed = !rightCollapsed;
    if (!rightCollapsed && window.innerWidth <= 860) {
      leftCollapsed = true;
    }
    syncSidebarLayout(true);
  });

  const applyBlindMode = (enabled: boolean) => {
    blindMode = enabled;
    document.getElementById('app')?.classList.toggle('is-blind-mode', enabled);
    controller.setBlindMode(enabled);

    if (enabled) {
      if (savedRightCollapsedBeforeBlind === null) {
        savedRightCollapsedBeforeBlind = rightCollapsed;
      }
      rightCollapsed = true;
      if (activeCase?.isMniReference) {
        if (savedMniTabBeforeBlind === null) {
          savedMniTabBeforeBlind = activeMniTab;
        }
        activeSetMniTab?.('layers');
      }
      if (viewerTitle) {
        viewerTitle.textContent = 'Blind Raw-Scan Mode';
      }
    } else {
      if (savedRightCollapsedBeforeBlind !== null) {
        rightCollapsed = savedRightCollapsedBeforeBlind;
        savedRightCollapsedBeforeBlind = null;
      }
      if (activeCase?.isMniReference && savedMniTabBeforeBlind !== null) {
        activeSetMniTab?.(savedMniTabBeforeBlind);
        savedMniTabBeforeBlind = null;
      }
      if (viewerTitle && activeCase) {
        viewerTitle.textContent = activeCase.title;
      }
    }

    if (activeCase?.isMniReference && activeMniState) {
      controller.applyState(activeMniState);
    } else if (activeCase && !activeCase.isMniReference && activeNativeState) {
      controller.applyNativeState(activeNativeState);
    }

    syncSidebarLayout(true);
    updateStatusHover(lastSelection);
    if (!enabled) {
      pearlCard.render(
        lastSelection,
        activeCase?.isMniReference ? activeSimResult : null
      );
    }
    broadcastBrainState();
  };

  let resizeRaf = 0;
  const scheduleCanvasResize = () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      controller.resize();
    });
  };
  window.addEventListener('resize', scheduleCanvasResize);
  if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
    const canvasWrapObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
          scheduleCanvasResize();
          break;
        }
      }
    });
    canvasWrapObserver.observe(canvas.parentElement);
  }

  const openCase = async (
    caseEntry: CaseEntry
  ): Promise<{ ok: boolean; error?: string }> => {
    activeCase = caseEntry;
    lastSelection = null;
    activeLayerPanel = null;
    activeClotPanel = null;
    activeNativePanel = null;
    activeMniState = null;
    activeSimConfig = null;
    activeSimResult = null;
    activeNativeState = null;
    activeSetMniTab = null;
    activeSwitchNativeSequence = null;
    lastActionResult = null;

    pickerView.classList.add('hidden');
    viewerView.classList.remove('hidden');
    setLoading(true, `Initializing ${caseEntry.title}…`);

    // Update URL query for easy bookmarking/navigation
    const url = new URL(window.location.href);
    url.searchParams.set('case', caseEntry.id);
    window.history.replaceState({}, '', url.toString());

    if (viewerTitle) {
      viewerTitle.textContent = blindMode ? 'Blind Raw-Scan Mode' : caseEntry.title;
    }
    updateStatusHover(null);
    if (viewerSubtitle) {
      viewerSubtitle.textContent = `${caseEntry.dataset} · ${caseEntry.coordinateSpaceLabel} · Educational Only`;
    }
    if (coordSpaceLabel) {
      coordSpaceLabel.textContent = caseEntry.isMniReference ? 'MNI' : 'MM';
    }
    if (defaceBadgeEl) {
      if (caseEntry.defaceBadge) {
        defaceBadgeEl.textContent = `⚠ ${caseEntry.defaceBadge}`;
        defaceBadgeEl.classList.remove('hidden');
      } else {
        defaceBadgeEl.textContent = '';
        defaceBadgeEl.classList.add('hidden');
      }
    }

    try {
      if (caseEntry.isMniReference) {
        await mountMniCase(caseEntry);
      } else {
        await mountNativeCase(caseEntry);
      }
      setLoading(false);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Failed to open case:', err);
      if (loadingText) {
        loadingText.innerHTML = `<div class="error-banner">Failed to load ${caseEntry.title}: ${message}</div>`;
      }
      return { ok: false, error: message };
    }
  };

  const mountMniCase = async (caseEntry: CaseEntry): Promise<void> => {
    setLoading(true, 'Loading MNI152 atlas metadata & clinical pearls…');
    if (!mniMetaCache || !pearlsCache || !mniOptVolsCache || !mniV3Cache) {
      const [meta, pearls, optVols, v3Slots] = await Promise.all([
        loadAtlasMetadata(),
        loadPearls(),
        probeOptionalVolumes(),
        probeV3Slots(),
      ]);
      mniMetaCache = meta;
      pearlsCache = pearls;
      mniOptVolsCache = optVols;
      mniV3Cache = v3Slots;
    }

    controller.setMniAtlasMetadata(mniMetaCache);
    pearlCard.setContext(caseEntry, pearlsCache);

    const state: LayerState = {
      baseModality: 'mri',
      ctAvailable: mniOptVolsCache.ctAvailable,
      baseVisible: true,
      baseOpacity: 1,
      hoVisible: false,
      hoOpacity: 0.45,
      arterialVisible: true,
      arterialOpacity: 0.5,
      arterialLevel: 'major',
      watershedVisible: false,
      watershedOpacity: 0.75,
      vascularVisible: Boolean(mniOptVolsCache.vascularUrl),
      vascularOpacity: 0.9,
      vascularThreshold: 15,
      vascularAvailable: Boolean(mniOptVolsCache.vascularUrl),
      vascularSourceLabel: mniOptVolsCache.vascularSourceLabel,
      vascularFilename: mniOptVolsCache.vascularFilename,
      ctaAvailable: mniOptVolsCache.ctaAvailable,
      ctaVisible: false,
      ctaOpacity: 0.8,
      ctaFilename: 'cta_mni152.nii.gz',
      convention,
      deepNucleiAvailable: mniV3Cache.deepNucleiAvailable,
      deepNucleiFilename: 'harvard_oxford_subcortical_182.nii.gz',
      wmTractsAvailable: mniV3Cache.wmTractsAvailable,
      wmTractsFilename: 'jhu_icbm_dti_81_182.nii.gz',
    };
    activeMniState = state;

    activeSimConfig = {
      occludedVessel: null,
      variants: { ...DEFAULT_COW_VARIANTS },
    };
    activeSimResult = simulateOcclusion(activeSimConfig);

    sidebarEl.innerHTML = `
      <div class="sidebar-tabs" role="tablist" aria-label="Sidebar mode">
        <button type="button" role="tab" id="tab-layers" class="sidebar-tab active" aria-selected="true">
          Layers
        </button>
        <button type="button" role="tab" id="tab-clot" class="sidebar-tab" aria-selected="false">
          Clot Dropper
        </button>
      </div>
      <div id="pane-layers" class="sidebar-pane"></div>
      <div id="pane-clot" class="sidebar-pane hidden"></div>
    `;

    const tabLayers = sidebarEl.querySelector<HTMLButtonElement>('#tab-layers')!;
    const tabClot = sidebarEl.querySelector<HTMLButtonElement>('#tab-clot')!;
    const paneLayers = sidebarEl.querySelector<HTMLElement>('#pane-layers')!;
    const paneClot = sidebarEl.querySelector<HTMLElement>('#pane-clot')!;

    const setActiveTab = (tab: 'layers' | 'clot') => {
      activeMniTab = tab;
      const isLayers = tab === 'layers';
      tabLayers.classList.toggle('active', isLayers);
      tabLayers.setAttribute('aria-selected', String(isLayers));
      tabClot.classList.toggle('active', !isLayers);
      tabClot.setAttribute('aria-selected', String(!isLayers));
      paneLayers.classList.toggle('hidden', !isLayers);
      paneClot.classList.toggle('hidden', isLayers);
    };
    activeSetMniTab = setActiveTab;
    tabLayers.addEventListener('click', () => setActiveTab('layers'));
    tabClot.addEventListener('click', () => setActiveTab('clot'));
    if (new URL(window.location.href).searchParams.get('tab') === 'clot') {
      if (blindMode) {
        savedMniTabBeforeBlind = 'clot';
        setActiveTab('layers');
      } else {
        setActiveTab('clot');
      }
    } else {
      setActiveTab('layers');
    }

    activeLayerPanel = new LayerPanel(
      paneLayers,
      state,
      (next) => {
        const modalityChanged = next.baseModality !== state.baseModality;
        const savedMm: [number, number, number] | null =
          modalityChanged && lastSelection ? [...lastSelection.mm] : null;
        Object.assign(state, next);
        controller.applyState(state, modalityChanged);
        if (modalityChanged && savedMm) {
          snapViewerToTargetMm(savedMm);
        } else {
          broadcastBrainState();
        }
      },
      () => {
        controller.resetMniWindow();
        broadcastBrainState();
      }
    );

    activeClotPanel = new ClotPanel(
      paneClot,
      activeSimConfig,
      activeSimResult,
      state.convention,
      (nextConfig) => {
        applyMniSimulation(nextConfig);
      },
      neuroBoiTimePhase,
      {
        onExamine: examineInNeuroBoi,
        onTimePhaseChange: (phase) => {
          neuroBoiTimePhase = phase;
          if (activeSimConfig && activeSimResult) {
            activeClotPanel?.updateResult(
              activeSimConfig,
              activeSimResult,
              state.convention,
              neuroBoiTimePhase
            );
          }
          pushLiveSyncToNeuroBoi();
        },
      }
    );

    await controller.loadMniCase(
      caseEntry,
      canvas,
      state,
      mniOptVolsCache.vascularUrl,
      (msg) => setLoading(true, msg)
    );
  };

  const mountNativeCase = async (caseEntry: CaseEntry): Promise<void> => {
    if (!tb56LabelsCache) {
      tb56LabelsCache = await loadTopBrainLabels();
    }
    controller.setNativeLabelTables(tb56LabelsCache, manifest.islesCowLabels ?? []);
    pearlCard.setContext(caseEntry, null);

    const defSeq = caseEntry.defaultModality;
    const defSpec = caseEntry.sequences[defSeq];
    if (!defSpec) {
      throw new Error(`Missing default sequence ${defSeq} in ${caseEntry.id}`);
    }
    const defPreset = defSpec.presets[0] ?? {
      id: 'default',
      label: 'Default',
      calMin: 0,
      calMax: 100,
    };

    const maskStates: NativeCaseState['masks'] = {};
    for (const m of caseEntry.nativeMasks) {
      maskStates[m.id] = {
        visible: m.defaultVisible,
        opacity: m.defaultOpacity,
      };
    }

    const nState: NativeCaseState = {
      activeSequence: defSeq,
      activePresetId: defPreset.id,
      calMin: defPreset.calMin,
      calMax: defPreset.calMax,
      baseVisible: true,
      baseOpacity: 1,
      masks: maskStates,
      convention,
    };
    activeNativeState = nState;

    sidebarEl.innerHTML = `<div id="pane-native" class="sidebar-pane"></div>`;
    const paneNative = sidebarEl.querySelector<HTMLElement>('#pane-native')!;

    const applyPresetToViewer = (preset: WindowLevelPreset) => {
      nState.activePresetId = preset.id;
      nState.calMin = preset.calMin;
      nState.calMax = preset.calMax;
      controller.setBaseWindow(preset.calMin, preset.calMax, true);
      activeNativePanel?.updateState({ ...nState }, false);
      broadcastBrainState();
    };

    const selectNativeSequence = async (nextSeq: SequenceKey) => {
      const reqId = ++nativeSeqReqId;
      const nextSpec = caseEntry.sequences[nextSeq];
      if (!nextSpec) return;
      const firstPreset = nextSpec.presets[0] ?? {
        id: 'default',
        label: 'Default',
        calMin: 0,
        calMax: 100,
      };
      nState.activeSequence = nextSeq;
      nState.activePresetId = firstPreset.id;
      nState.calMin = firstPreset.calMin;
      nState.calMax = firstPreset.calMax;
      nState.baseVisible = true;

      activeNativePanel?.updateState({ ...nState }, true);
      setLoading(true, `Switching to ${nextSpec.label}…`);
      try {
        if (reqId !== nativeSeqReqId || activeCase?.id !== caseEntry.id) return;
        await controller.switchNativeSequence(nextSeq, nState, (msg) =>
          setLoading(true, msg)
        );
      } finally {
        if (reqId === nativeSeqReqId) setLoading(false);
      }
    };
    activeSwitchNativeSequence = selectNativeSequence;

    activeNativePanel = new NativeCasePanel(paneNative, caseEntry, nState, {
      onSelectSequence: (nextSeq) => {
        void enqueueViewerTask(() => selectNativeSequence(nextSeq));
      },
      onSelectPreset: (preset) => applyPresetToViewer(preset),
      onResetWindow: () => {
        const curSpec = caseEntry.sequences[nState.activeSequence];
        const first = curSpec?.presets[0];
        if (first) applyPresetToViewer(first);
      },
      onBaseVisibilityOpacity: (visible, opacity) => {
        nState.baseVisible = visible;
        nState.baseOpacity = opacity;
        activeNativePanel?.updateState({ ...nState }, false);
        controller.applyNativeState(nState);
      },
      onMaskChange: (maskId, visible, opacity) => {
        nState.masks[maskId] = { visible, opacity };
        controller.applyNativeState(nState);
      },
      onJumpLandmark: (mm) => {
        snapViewerToTargetMm(mm);
      },
    });

    pearlCard.render(null, null);

    await controller.loadNativeCase(caseEntry, canvas, nState, (msg) =>
      setLoading(true, msg)
    );
  };

  const backToCases = async (): Promise<void> => {
    await controller.unloadActiveCase();
    activeCase = null;
    activeSetMniTab = null;
    activeSwitchNativeSequence = null;
    lastActionResult = null;
    viewerView.classList.add('hidden');
    pickerView.classList.remove('hidden');
    const url = new URL(window.location.href);
    url.searchParams.delete('case');
    window.history.replaceState({}, '', url.toString());
    broadcastBrainState();
  };

  // Render Case-Picker landing page
  new CasePicker(pickerView, manifest, readiness, (entry) => {
    void enqueueViewerTask(() => openCase(entry));
  });

  btnBackCases?.addEventListener('click', () => {
    void enqueueViewerTask(() => backToCases());
  });

  btnConvention?.addEventListener('click', () => {
    convention =
      convention === 'radiological' ? 'neurological' : 'radiological';
    syncConventionButton();
    if (activeCase?.isMniReference && activeMniState) {
      activeMniState.convention = convention;
      activeLayerPanel?.updateState(activeMniState);
      if (activeSimConfig && activeSimResult) {
        activeClotPanel?.updateResult(
          activeSimConfig,
          activeSimResult,
          convention
        );
      }
      controller.applyState(activeMniState);
    } else if (activeCase && activeNativeState) {
      activeNativeState.convention = convention;
      controller.setConvention(convention === 'radiological');
    }
    if (activeCase) {
      broadcastBrainState();
    }
  });

  btnReset?.addEventListener('click', () => controller.resetView());

  window.addEventListener('keydown', (e) => {
    if (
      !activeCase ||
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      controller.resetView();
    } else if (e.key === 'Escape') {
      void enqueueViewerTask(() => backToCases());
    }
  });

  window.__neuroDebug = {
    getSnapshot: () => controller.getDebugSnapshot(),
    getBrainState: () => buildBrainStatePayload(),
    sampleMm: (mm) => controller.getLabelAtMm(mm),
    setCrosshairMm: (mm) => snapViewerToTargetMm(mm),
    setBaseWindow: (calMin, calMax) => controller.setBaseWindow(calMin, calMax),
    setBlindMode: (enabled) => applyBlindMode(enabled),
    openCase: async (caseId: string) => {
      const target = manifest.cases.find((c) => c.id === caseId);
      if (!target) throw new Error(`Unknown caseId: ${caseId}`);
      await openCase(target);
    },
    backToCases,
  };

  // Optional URL deep-link (?case=...)
  const requestedCaseId = new URL(window.location.href).searchParams.get('case');
  if (requestedCaseId) {
    const match = manifest.cases.find((c) => c.id === requestedCaseId);
    if (match && readiness[match.id] !== false) {
      await openCase(match);
    }
  }
}

void bootstrap();
