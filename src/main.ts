import './style.css';
import {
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
  CaseEntry,
  CasesManifest,
  CrosshairSelection,
  DisplayConvention,
  LayerState,
  NativeCaseState,
  PearlsFile,
  SequenceKey,
  SimulationConfig,
  SimulationResult,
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
import { NiiVueController } from './viewer/niivueController';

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
  const btnConvention = document.getElementById('btn-convention');
  const btnReset = document.getElementById('btn-reset');

  if (!pickerView || !viewerView || !canvas || !sidebarEl || !pearlEl) {
    throw new Error('Required DOM containers are missing from index.html');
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
  };

  const controller = new NiiVueController(
    handleSelection,
    handleWindowChange,
    handleWlDragState
  );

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
    tabLayers.addEventListener('click', () => setActiveTab('layers'));
    tabClot.addEventListener('click', () => setActiveTab('clot'));

    activeLayerPanel = new LayerPanel(
      paneLayers,
      state,
      (next) => {
        const modalityChanged = next.baseModality !== state.baseModality;
        Object.assign(state, next);
        controller.applyState(state, modalityChanged);
        if (modalityChanged && lastSelection) {
          const refreshed = controller.getLabelAtMm(lastSelection.mm);
          lastSelection = refreshed;
          pearlCard.render(refreshed, activeSimResult);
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
        activeSimConfig = nextConfig;
        activeSimResult = simulateOcclusion(activeSimConfig);
        activeClotPanel?.updateResult(
          activeSimConfig,
          activeSimResult,
          state.convention
        );
        controller.applySimulation(activeSimResult, state);
        pearlCard.render(lastSelection, activeSimResult);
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
