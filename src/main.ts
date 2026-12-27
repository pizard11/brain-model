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
import { lookupTarget } from './utils/atlasLookup';
import {
  DEFAULT_NEURO_BOI_URL,
  buildNeuroBoiUrl,
  mapSimulationToNeuroBoi,
  type NeuroBoiTimePhase,
} from './utils/simulationToNeuroBoi';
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

function resolveVesselId(raw: unknown): VesselId | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    trimmed.toLowerCase() === 'none' ||
    trimmed.toLowerCase() === 'clear'
  ) {
    return null;
  }
  const upper = trimmed.toUpperCase();
  if (upper === 'BA') return 'BASILAR';
  return ALL_VESSEL_IDS.find((id) => id.toUpperCase() === upper);
}

function resolveCowVariantKey(raw: string): keyof CoWVariants | undefined {
  const norm = raw.trim().toLowerCase();
  return COW_VARIANT_KEYS.find((k) => k.toLowerCase() === norm);
}

function resolveModality(raw: unknown): BaseModality | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase();
  if (norm === 'mri_t1' || norm === 'mri' || norm === 't1') return 'mri';
  if (norm === 'ct_brain' || norm === 'ct') return 'ct_brain';
  if (norm === 'ct_bone' || norm === 'bone') return 'ct_bone';
  return undefined;
}

function formatBridgeModality(
  mod: BaseModality
): 'mri_t1' | 'ct_brain' | 'ct_bone' {
  return mod === 'mri' ? 'mri_t1' : mod;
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
      sampleMm: (mm: [number, number, number]) => CrosshairSelection;
      setCrosshairMm: (mm: [number, number, number]) => void;
      setBaseWindow: (calMin: number, calMax: number) => void;
      openCase: (caseId: string) => Promise<void>;
      backToCases: () => Promise<void>;
    };
  }
}

function fmtShortWl(calMin: number, calMax: number): string {
  const fmt = (n: number) => {
    const a = Math.abs(n);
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

  const buildBrainStatePayload = () => {
    const occludedVessels: VesselId[] = activeSimConfig?.occludedVessel
      ? [activeSimConfig.occludedVessel]
      : [];
    const collateralVessels: VesselId[] = activeSimResult
      ? ALL_VESSEL_IDS.filter(
          (id) => activeSimResult!.vesselStatus[id] === 'collateral'
        )
      : [];
    const infarctedSubIds: number[] = activeSimResult
      ? Array.from(activeSimResult.infarctedSubIds).sort((a, b) => a - b)
      : [];
    const modality = formatBridgeModality(activeMniState?.baseModality ?? 'mri');
    const sliceType = controller.getSliceLayout();
    const rawMm = lastSelection?.mm ?? controller.getCurrentCrosshairMm();
    const mni: [number, number, number] = [
      Math.round(rawMm[0] * 10) / 10,
      Math.round(rawMm[1] * 10) / 10,
      Math.round(rawMm[2] * 10) / 10,
    ];
    const activeLabels = {
      harvardOxford: lastSelection?.hoLabel?.name ?? null,
      arterialMajor: lastSelection?.arterialMajorLabel?.name ?? null,
      arterialSub: lastSelection?.arterialSubLabel?.name ?? null,
    };

    return {
      source: 'brain-model' as const,
      version: 1 as const,
      type: 'brainState' as const,
      occludedVessels,
      collateralVessels,
      infarctedSubIds,
      modality,
      sliceType,
      mni,
      activeLabels,
    };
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
      timePhase?: unknown;
      action?: {
        type?: unknown;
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
      pushLiveSyncToNeuroBoi();
      return;
    }

    if (
      (d.source === 'neuro-boi' ||
        (d.source === 'workbench' && event.origin === window.location.origin)) &&
      (d.version === undefined || d.version === 1) &&
      d.type === 'brainCommand' &&
      isTrustedLocalOrigin(event.origin) &&
      d.action &&
      typeof d.action === 'object'
    ) {
      const action = d.action;
      console.debug('[brain-model] incoming brainCommand:', action);

      if (action.type === 'requestBrainState') {
        broadcastBrainState();
        return;
      }

      if (action.type === 'setClot') {
        if (!activeCase?.isMniReference || !activeSimConfig) {
          console.debug('[brain-model] ignoring setClot: MNI case not active');
          return;
        }
        const rawVessel =
          action.vessel !== undefined
            ? action.vessel
            : action.segment !== undefined
              ? action.segment
              : action.clot !== undefined
                ? action.clot
                : action.value;
        const resolved = resolveVesselId(rawVessel);
        if (resolved === undefined) {
          console.debug('[brain-model] unhandled setClot vessel:', rawVessel);
          return;
        }
        applyMniSimulation({
          ...activeSimConfig,
          occludedVessel: resolved,
        });
        return;
      }

      if (
        action.type === 'setBrainCrosshair' ||
        action.type === 'setCrosshair' ||
        action.type === 'focusTarget'
      ) {
        const directMm = parseMniTuple(action.mni);
        const targetQuery =
          typeof action.target === 'string'
            ? action.target
            : typeof action.query === 'string'
              ? action.query
              : typeof action.value === 'string'
                ? action.value
                : null;
        const resolvedMm =
          directMm ?? (targetQuery ? lookupTarget(targetQuery) : null);
        if (resolvedMm) {
          controller.setCrosshairMm(resolvedMm);
        } else {
          console.debug(
            '[brain-model] unhandled crosshair target:',
            action
          );
        }
        return;
      }

      if (action.type === 'setBrainModality' || action.type === 'setModality') {
        if (!activeCase?.isMniReference || !activeMniState) {
          console.debug('[brain-model] ignoring setModality: MNI case not active');
          return;
        }
        const nextMod = resolveModality(action.modality ?? action.value);
        if (!nextMod) {
          console.debug('[brain-model] unhandled modality:', action);
          return;
        }
        if (nextMod !== 'mri' && !activeMniState.ctAvailable) {
          console.debug('[brain-model] CT modality unavailable');
          return;
        }
        const savedMm: [number, number, number] = lastSelection?.mm
          ? [...lastSelection.mm]
          : controller.getCurrentCrosshairMm();
        activeMniState.baseModality = nextMod;
        activeMniState.baseVisible = true;
        activeMniState.calMin = undefined;
        activeMniState.calMax = undefined;
        activeLayerPanel?.updateState(activeMniState);
        controller.applyState(activeMniState, true);
        controller.setCrosshairMm(savedMm);
        return;
      }

      if (action.type === 'setBrainLayer' || action.type === 'setLayer') {
        if (!activeCase?.isMniReference || !activeMniState) {
          console.debug('[brain-model] ignoring setLayer: MNI case not active');
          return;
        }
        const rawLayer =
          typeof action.layer === 'string'
            ? action.layer
            : typeof action.name === 'string'
              ? action.name
              : null;
        if (!rawLayer) {
          console.debug('[brain-model] unhandled setLayer (missing layer):', action);
          return;
        }
        const layerNorm = rawLayer.trim().toLowerCase();
        const explicitVis =
          typeof action.enabled === 'boolean'
            ? action.enabled
            : typeof action.visible === 'boolean'
              ? action.visible
              : typeof action.value === 'boolean'
                ? action.value
                : undefined;
        const nextOpacity =
          typeof action.opacity === 'number' && Number.isFinite(action.opacity)
            ? Math.min(1, Math.max(0, action.opacity))
            : undefined;

        let changed = false;
        if (layerNorm === 'vessels' || layerNorm === 'vascular' || layerNorm === 'mra') {
          if (activeMniState.vascularAvailable) {
            activeMniState.vascularVisible =
              explicitVis ?? !activeMniState.vascularVisible;
            if (nextOpacity !== undefined) activeMniState.vascularOpacity = nextOpacity;
            changed = true;
          }
        } else if (layerNorm === 'territories' || layerNorm === 'arterial') {
          activeMniState.arterialVisible =
            explicitVis ?? !activeMniState.arterialVisible;
          if (action.level === 'major' || action.level === 'sub') {
            activeMniState.arterialLevel = action.level;
          }
          if (nextOpacity !== undefined) activeMniState.arterialOpacity = nextOpacity;
          changed = true;
        } else if (layerNorm === 'watershed' || layerNorm === 'borderzone') {
          activeMniState.watershedVisible =
            explicitVis ?? !activeMniState.watershedVisible;
          if (nextOpacity !== undefined) activeMniState.watershedOpacity = nextOpacity;
          changed = true;
        } else if (
          layerNorm === 'lobes' ||
          layerNorm === 'structures' ||
          layerNorm === 'ho' ||
          layerNorm === 'harvard_oxford'
        ) {
          activeMniState.hoVisible = explicitVis ?? !activeMniState.hoVisible;
          if (nextOpacity !== undefined) activeMniState.hoOpacity = nextOpacity;
          changed = true;
        } else {
          console.debug('[brain-model] unhandled layer name:', rawLayer);
        }

        if (changed) {
          activeLayerPanel?.updateState(activeMniState);
          controller.applyState(activeMniState);
          broadcastBrainState();
        }
        return;
      }

      if (action.type === 'setBrainView' || action.type === 'setSliceType') {
        let viewUpdated = false;
        if (action.tab === 'layers' || action.tab === 'clot') {
          activeSetMniTab?.(action.tab);
        }
        const resolvedLayout = resolveSliceLayout(
          action.sliceType ?? action.layout ?? action.view ?? action.value
        );
        if (resolvedLayout) {
          controller.setSliceLayout(resolvedLayout);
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
          broadcastBrainState();
        }
        return;
      }

      console.debug('[brain-model] unhandled brainCommand action:', action);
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
      const matchedPreset = seqSpec?.presets.find(
        (p) =>
          Math.abs(p.calMin - calMin) < 1e-2 && Math.abs(p.calMax - calMax) < 1e-2
      );
      activeNativeState.calMin = calMin;
      activeNativeState.calMax = calMax;
      activeNativeState.activePresetId = matchedPreset?.id ?? 'custom';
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

  const handleSelection = (sel: CrosshairSelection) => {
    lastSelection = sel;
    if (coordX) coordX.textContent = sel.mm[0].toFixed(1);
    if (coordY) coordY.textContent = sel.mm[1].toFixed(1);
    if (coordZ) coordZ.textContent = sel.mm[2].toFixed(1);

    pearlCard.render(sel, activeCase?.isMniReference ? activeSimResult : null);

    if (statusHover) {
      const parts: string[] = [];
      if (sel.isMniReference) {
        if (sel.arterialSubLabel) parts.push(sel.arterialSubLabel.name);
        else if (sel.arterialMajorLabel) parts.push(sel.arterialMajorLabel.name);
        if (sel.hoLabel) parts.push(sel.hoLabel.name);
      } else {
        for (const h of sel.nativeMaskHits) {
          parts.push(h.label ? h.label.name : h.maskName);
        }
      }
      statusHover.textContent =
        parts.length > 0
          ? parts.join(' · ')
          : 'Left-click/drag to snap crosshair · Right-click/drag 2D slice for live Window/Level.';
    }

    if (activeCase?.isMniReference) {
      broadcastBrainState();
    }
  };

  const controller = new NiiVueController(
    handleSelection,
    handleWindowChange,
    handleWlDragState
  );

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
    syncSidebarLayout(true);
  });

  btnToggleRight?.addEventListener('click', () => {
    rightCollapsed = !rightCollapsed;
    syncSidebarLayout(true);
  });

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      controller.resize();
    });
  });

  const openCase = async (caseEntry: CaseEntry): Promise<void> => {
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

    pickerView.classList.add('hidden');
    viewerView.classList.remove('hidden');
    setLoading(true, `Initializing ${caseEntry.title}…`);

    // Update URL query for easy bookmarking/navigation
    const url = new URL(window.location.href);
    url.searchParams.set('case', caseEntry.id);
    window.history.replaceState({}, '', url.toString());

    if (viewerTitle) viewerTitle.textContent = caseEntry.title;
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
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Failed to open case:', err);
      if (loadingText) {
        loadingText.innerHTML = `<div class="error-banner">Failed to load ${caseEntry.title}: ${message}</div>`;
      }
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
      setActiveTab('clot');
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
          controller.setCrosshairMm(savedMm);
        } else {
          broadcastBrainState();
        }
      },
      () => {
        controller.resetMniWindow();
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
      controller.setBaseWindow(preset.calMin, preset.calMax);
      activeNativePanel?.updateState({ ...nState }, false);
    };

    activeNativePanel = new NativeCasePanel(paneNative, caseEntry, nState, {
      onSelectSequence: async (nextSeq: SequenceKey) => {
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
          await controller.switchNativeSequence(nextSeq, nState, (msg) =>
            setLoading(true, msg)
          );
        } finally {
          setLoading(false);
        }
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
        controller.setCrosshairMm(mm);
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
    viewerView.classList.add('hidden');
    pickerView.classList.remove('hidden');
    const url = new URL(window.location.href);
    url.searchParams.delete('case');
    window.history.replaceState({}, '', url.toString());
  };

  // Render Case-Picker landing page
  new CasePicker(pickerView, manifest, readiness, (entry) => {
    void openCase(entry);
  });

  btnBackCases?.addEventListener('click', () => {
    void backToCases();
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
      void backToCases();
    }
  });

  window.__neuroDebug = {
    getSnapshot: () => controller.getDebugSnapshot(),
    sampleMm: (mm) => controller.getLabelAtMm(mm),
    setCrosshairMm: (mm) => controller.setCrosshairMm(mm),
    setBaseWindow: (calMin, calMax) => controller.setBaseWindow(calMin, calMax),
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
