import './style.css';
import {
  DEFAULT_COW_VARIANTS,
  simulateOcclusion,
} from './data/arterialGraph';
import {
  loadAtlasMetadata,
  loadPearls,
  probeV3Slots,
  probeVascularOverlay,
} from './data/loader';
import type {
  CrosshairSelection,
  LayerState,
  SimulationConfig,
  SimulationResult,
} from './types';
import { ClotPanel } from './ui/clotPanel';
import { LayerPanel } from './ui/layerPanel';
import { PearlCard } from './ui/pearlCard';
import { NiiVueController } from './viewer/niivueController';

declare global {
  interface Window {
    __neuroDebug?: {
      getSnapshot: () => ReturnType<NiiVueController['getDebugSnapshot']>;
      sampleMm: (mm: [number, number, number]) => CrosshairSelection;
      setCrosshairMm: (mm: [number, number, number]) => void;
    };
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement | null;
  const sidebarEl = document.getElementById('layer-panel');
  const pearlEl = document.getElementById('pearl-card');
  const loadingOverlay = document.getElementById('loading-overlay');
  const loadingText = document.getElementById('loading-text');
  const coordX = document.getElementById('coord-x');
  const coordY = document.getElementById('coord-y');
  const coordZ = document.getElementById('coord-z');
  const statusHover = document.getElementById('status-hover');
  const btnConvention = document.getElementById('btn-convention');
  const btnReset = document.getElementById('btn-reset');

  if (!canvas || !sidebarEl || !pearlEl) {
    throw new Error('Required DOM containers are missing from index.html');
  }

  try {
    if (loadingText) loadingText.textContent = 'Loading atlas metadata & pearls…';
    const [meta, pearls, vascularAvailable, v3Slots] = await Promise.all([
      loadAtlasMetadata(),
      loadPearls(),
      probeVascularOverlay(),
      probeV3Slots(),
    ]);

    const state: LayerState = {
      baseVisible: true,
      baseOpacity: 1,
      hoVisible: false,
      hoOpacity: 0.45,
      arterialVisible: true,
      arterialOpacity: 0.5,
      arterialLevel: 'major',
      vascularVisible: vascularAvailable,
      vascularOpacity: 0.85,
      vascularAvailable,
      vascularFilename: 'circle_of_willis_mni152.nii.gz',
      convention: 'radiological',
      deepNucleiAvailable: v3Slots.deepNucleiAvailable,
      deepNucleiFilename: 'harvard_oxford_subcortical_182.nii.gz',
      wmTractsAvailable: v3Slots.wmTractsAvailable,
      wmTractsFilename: 'jhu_icbm_dti_81_182.nii.gz',
    };

    let simConfig: SimulationConfig = {
      occludedVessel: null,
      variants: { ...DEFAULT_COW_VARIANTS },
      collaterals: 'good',
      perfusionMapMmHg: 90,
    };
    let simResult: SimulationResult = simulateOcclusion(simConfig);
    let lastSelection: CrosshairSelection | null = null;

    // Build tabbed left sidebar shell: Layers | Clot Dropper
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

    const pearlCard = new PearlCard(pearlEl, pearls);

    const handleSelection = (sel: CrosshairSelection) => {
      lastSelection = sel;
      if (coordX) coordX.textContent = sel.mm[0].toFixed(1);
      if (coordY) coordY.textContent = sel.mm[1].toFixed(1);
      if (coordZ) coordZ.textContent = sel.mm[2].toFixed(1);

      pearlCard.render(sel, simResult);

      if (statusHover) {
        const parts: string[] = [];
        if (sel.arterialSubLabel) parts.push(sel.arterialSubLabel.name);
        else if (sel.arterialMajorLabel) parts.push(sel.arterialMajorLabel.name);
        if (sel.hoLabel) parts.push(sel.hoLabel.name);
        statusHover.textContent =
          parts.length > 0
            ? parts.join(' · ')
            : 'Click or drag in any view to snap crosshair across 3D, axial, coronal, and sagittal panes.';
      }
    };

    const controller = new NiiVueController(meta, handleSelection);

    const layerPanel = new LayerPanel(paneLayers, state, (next) => {
      Object.assign(state, next);
      controller.applyState(state);
    });

    const clotPanel = new ClotPanel(
      paneClot,
      simConfig,
      simResult,
      state.convention,
      (nextConfig) => {
        simConfig = nextConfig;
        simResult = simulateOcclusion(simConfig);
        clotPanel.updateResult(simConfig, simResult, state.convention);
        controller.applySimulation(simResult, state);
        pearlCard.render(lastSelection, simResult);
      }
    );

    const syncConventionButton = () => {
      if (!btnConvention) return;
      const isRad = state.convention === 'radiological';
      btnConvention.textContent = isRad
        ? 'Radiological (L on R)'
        : 'Neurological (L on L)';
      btnConvention.classList.toggle('active', !isRad);
    };
    syncConventionButton();

    btnConvention?.addEventListener('click', () => {
      state.convention =
        state.convention === 'radiological' ? 'neurological' : 'radiological';
      syncConventionButton();
      layerPanel.updateState(state);
      clotPanel.updateResult(simConfig, simResult, state.convention);
      controller.applyState(state);
    });

    btnReset?.addEventListener('click', () => controller.resetView());

    window.addEventListener('keydown', (e) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        controller.resetView();
      }
    });

    await controller.init(canvas, state, (msg) => {
      if (loadingText) loadingText.textContent = msg;
    });

    window.__neuroDebug = {
      getSnapshot: () => controller.getDebugSnapshot(),
      sampleMm: (mm) => controller.getLabelAtMm(mm),
      setCrosshairMm: (mm) => controller.setCrosshairMm(mm),
    };

    loadingOverlay?.classList.add('hidden');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Viewer startup error:', err);
    if (loadingText) {
      loadingText.innerHTML = `<div class="error-banner">Failed to initialize viewer: ${message}</div>`;
    }
  }
}

void bootstrap();
