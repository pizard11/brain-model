import {
  COLORMAP_TYPE,
  DRAG_MODE,
  MULTIPLANAR_TYPE,
  NVImage,
  Niivue,
  SHOW_RENDER,
  SLICE_TYPE,
} from '@niivue/niivue';
import { DATA_PATHS } from '../data/loader';
import { atlasLookup, volumesHaveMatchingDims } from '../utils/atlasLookup';
import { roundWlNumber } from '../utils/windowLevel';
import type {
  AtlasLabel,
  AtlasMetadata,
  BaseModality,
  CaseEntry,
  CrosshairSelection,
  LayerState,
  NativeCaseState,
  NativeMaskHit,
  NativeMaskSpec,
  SequenceKey,
  SimulationResult,
} from '../types';
import {
  buildCompositeSimLUT,
  buildLabelLUT,
  buildSolidMaskColormap,
  buildVascularColormap,
  buildWatershedColormap,
  type NiiVueColorMap,
} from './colormaps';

export type LocationCallback = (selection: CrosshairSelection) => void;
export type WindowChangeCallback = (calMin: number, calMax: number) => void;
export type BrainSliceLayout =
  | 'axial'
  | 'coronal'
  | 'sagittal'
  | 'multiplanar'
  | 'render';

const DEFAULT_MNI_CROSSHAIR_MM: [number, number, number] = [-38, -12, 16]; // Left MCA

interface LoadedNativeMaskSlot {
  volIndex: number;
  spec: NativeMaskSpec;
  labelMap: Map<number, AtlasLabel> | null;
}

interface WlDragSession {
  pointerId: number;
  startX: number;
  startY: number;
  startWW: number;
  startWL: number;
  pendingMin: number;
  pendingMax: number;
}

export class NiiVueController {
  private nv: Niivue;
  private attached = false;
  private canvasEl: HTMLCanvasElement | null = null;

  // MNI152 metadata & LUTs (lazy-populated when Row 0 is opened)
  private meta: AtlasMetadata | null = null;
  private hoMap = new Map<number, AtlasLabel>();
  private artMajorMap = new Map<number, AtlasLabel>();
  private artSubMap = new Map<number, AtlasLabel>();
  private hoBaseLut: NiiVueColorMap | null = null;
  private artMajorBaseLut: NiiVueColorMap | null = null;
  private artSubBaseLut: NiiVueColorMap | null = null;
  private compositeSimLut: NiiVueColorMap;

  // Native mask LUTs
  private tb56Map = new Map<number, AtlasLabel>();
  private tb56Lut: NiiVueColorMap | null = null;
  private islesCowMap = new Map<number, AtlasLabel>();
  private islesCowLut: NiiVueColorMap | null = null;

  // Active mode state
  private activeCase: CaseEntry | null = null;
  private isMniMode = false;
  private blindMode = false;
  private currentCrosshairMm: [number, number, number] = [...DEFAULT_MNI_CROSSHAIR_MM];
  private currentSliceLayout: BrainSliceLayout = 'multiplanar';

  // MNI152 mode state
  private rawSubData: Uint8Array | null = null;
  private t1Vol: NVImage | null = null;
  private ctVol: NVImage | null = null;
  private t1DefaultCalMin = 3000;
  private t1DefaultCalMax = 8000;
  private currentModality: BaseModality = 'mri';

  private readonly idxBase = 0;
  private readonly idxHO = 1;
  private readonly idxArtMajor = 2;
  private readonly idxArtSub = 3;
  private readonly idxClotSim = 4;
  private readonly idxBorderZone = 5;
  private idxVascular: number | null = null;
  private idxCTA: number | null = null;
  private activeSimulation: SimulationResult | null = null;

  // Native case mode state & per-case lazy volume cache
  private currentNativeSeq: SequenceKey = 'CT';
  private currentNativeSpaceId = '';
  private nativeBaseCache = new Map<SequenceKey, NVImage>();
  private nativeMaskCache = new Map<string, NVImage>();
  private activeNativeMaskSlots: LoadedNativeMaskSlot[] = [];
  private fullDataRangeCache = new WeakMap<NVImage, [number, number]>();

  // Smooth right-click-drag Window/Level state (pointermove + requestAnimationFrame)
  private wlDrag: WlDragSession | null = null;
  private wlRafId = 0;

  private onLocation: LocationCallback;
  private onWindowChange?: WindowChangeCallback;
  private onWlDragStateChange?: (isDragging: boolean, calMin: number, calMax: number) => void;

  constructor(
    onLocation: LocationCallback,
    onWindowChange?: WindowChangeCallback,
    onWlDragStateChange?: (isDragging: boolean, calMin: number, calMax: number) => void
  ) {
    this.onLocation = onLocation;
    this.onWindowChange = onWindowChange;
    this.onWlDragStateChange = onWlDragStateChange;
    this.compositeSimLut = buildCompositeSimLUT();

    this.nv = new Niivue({
      loadingText: '',
      backColor: [0.03, 0.04, 0.06, 1],
      show3Dcrosshair: true,
      crosshairColor: [0.22, 0.74, 0.97, 0.9],
      crosshairWidth: 0.75,
      isRadiologicalConvention: true,
      isSliceMM: true,
      isColorbar: false,
      isResizeCanvas: true,
      isNearestInterpolation: true,
      trustCalMinMax: false,
      // Disable NiiVue's mouseUp-only green contrast box so our pointermove+rAF live W/L runs cleanly
      dragMode: DRAG_MODE.none,
      multiplanarLayout: MULTIPLANAR_TYPE.GRID,
      multiplanarShowRender: SHOW_RENDER.ALWAYS,
      multiplanarEqualSize: true,
      dragAndDropEnabled: false,
      textHeight: 0.04,
      isCornerOrientationText: true,
      renderOverlayBlend: 0.7,
    });
    this.nv.onLocationChange = (data: unknown) => this.handleLocationChange(data);
  }

  setMniAtlasMetadata(meta: AtlasMetadata): void {
    if (this.meta) return;
    this.meta = meta;
    for (const l of meta.harvardOxford) this.hoMap.set(l.id, l);
    for (const l of meta.arterialMajor) this.artMajorMap.set(l.id, l);
    for (const l of meta.arterialSub) this.artSubMap.set(l.id, l);
    this.hoBaseLut = buildLabelLUT(meta.harvardOxford, 113);
    this.artMajorBaseLut = buildLabelLUT(meta.arterialMajor, 10);
    this.artSubBaseLut = buildLabelLUT(meta.arterialSub, 32);
  }

  setNativeLabelTables(tb56Labels: AtlasLabel[], islesCowLabels: AtlasLabel[]): void {
    if (tb56Labels.length > 0 && !this.tb56Lut) {
      this.tb56Map.clear();
      for (const l of tb56Labels) this.tb56Map.set(l.id, l);
      this.tb56Lut = buildLabelLUT(tb56Labels, 56);
    }
    if (islesCowLabels.length > 0 && !this.islesCowLut) {
      this.islesCowMap.clear();
      for (const l of islesCowLabels) this.islesCowMap.set(l.id, l);
      this.islesCowLut = buildLabelLUT(islesCowLabels, 16);
    }
  }

  async ensureAttached(canvas: HTMLCanvasElement): Promise<void> {
    this.canvasEl = canvas;
    if (this.attached) {
      this.nv.resizeListener();
      return;
    }
    await this.nv.attachToCanvas(canvas);
    this.nv.setSliceType(this.sliceLayoutToEnum(this.currentSliceLayout));
    this.nv.opts.dragMode = DRAG_MODE.none;

    // Register custom continuous colormaps once
    this.nv.addColormap('watershed', buildWatershedColormap());
    this.nv.addColormap('vessels', buildVascularColormap());
    this.nv.addColormap('mask_crimson', buildSolidMaskColormap([239, 68, 68]));
    this.nv.addColormap('mask_gold', buildSolidMaskColormap([250, 204, 21]));
    this.nv.addColormap('mask_teal', buildSolidMaskColormap([45, 212, 191]));

    this.installLiveWindowLevelHandlers(canvas);
    this.attached = true;
  }

  /** Clears loaded volumes and frees per-subject native caches when returning to Case Picker. */
  async unloadActiveCase(): Promise<void> {
    if (this.wlRafId) {
      cancelAnimationFrame(this.wlRafId);
      this.wlRafId = 0;
    }
    this.wlDrag = null;
    this.activeCase = null;
    this.isMniMode = false;
    this.activeSimulation = null;
    this.rawSubData = null;
    this.t1Vol = null;
    this.ctVol = null;
    this.idxVascular = null;
    this.idxCTA = null;
    atlasLookup.reset('mni152');
    this.nativeBaseCache.clear();
    this.nativeMaskCache.clear();
    this.activeNativeMaskSlots = [];
    if (this.attached && this.nv.volumes.length > 0) {
      await this.nv.loadVolumes([]);
    }
  }

  /* ==========================================================================
   * ROW 0: MNI152 TEACHING ATLAS MODE
   * ========================================================================== */

  async loadMniCase(
    caseEntry: CaseEntry,
    canvas: HTMLCanvasElement,
    initialState: LayerState,
    vascularUrl: string | null,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    await this.ensureAttached(canvas);
    await this.unloadActiveCase();

    if (!this.meta || !this.hoBaseLut || !this.artMajorBaseLut || !this.artSubBaseLut) {
      throw new Error('MNI152 atlas metadata must be loaded before initializing MNI152 mode');
    }

    this.activeCase = caseEntry;
    this.isMniMode = true;

    onProgress?.(
      'Loading MNI152 MRI/CT templates, atlases, border zones, and vascular MRA…'
    );

    const volumeList: Array<{
      url: string;
      colormap: string;
      opacity: number;
    }> = [
      {
        url: DATA_PATHS.baseT1,
        colormap: 'gray',
        opacity: initialState.baseVisible ? initialState.baseOpacity : 0,
      },
      {
        url: DATA_PATHS.harvardOxford,
        colormap: 'gray',
        opacity: initialState.hoVisible ? initialState.hoOpacity : 0,
      },
      {
        url: DATA_PATHS.arterialMajor,
        colormap: 'gray',
        opacity:
          initialState.arterialVisible && initialState.arterialLevel === 'major'
            ? initialState.arterialOpacity
            : 0,
      },
      {
        url: DATA_PATHS.arterialSub,
        colormap: 'gray',
        opacity:
          initialState.arterialVisible && initialState.arterialLevel === 'sub'
            ? initialState.arterialOpacity
            : 0,
      },
      {
        url: DATA_PATHS.borderZone,
        colormap: 'watershed',
        opacity: 0,
      },
    ];

    if (vascularUrl) {
      this.idxVascular = volumeList.length + 1;
      volumeList.push({
        url: vascularUrl,
        colormap: 'vessels',
        opacity: initialState.vascularVisible ? initialState.vascularOpacity : 0,
      });
    }

    if (initialState.ctaAvailable) {
      this.idxCTA = volumeList.length + 1;
      volumeList.push({
        url: DATA_PATHS.ctaSlot,
        colormap: 'warm',
        opacity: initialState.ctaVisible ? initialState.ctaOpacity : 0,
      });
    }

    const ctPromise = initialState.ctAvailable
      ? NVImage.loadFromUrl({
          url: DATA_PATHS.baseCT,
          colormap: 'gray',
          opacity: 1,
          trustCalMinMax: false,
        })
      : Promise.resolve(null);

    const [, loadedCt] = await Promise.all([
      this.nv.loadVolumes(volumeList),
      ctPromise,
    ]);

    this.t1Vol = this.nv.volumes[this.idxBase];
    this.t1DefaultCalMin = this.t1Vol.cal_min ?? 3000;
    this.t1DefaultCalMax = this.t1Vol.cal_max ?? 8000;
    this.ctVol = loadedCt;

    // Assign discrete integer-label LUTs
    this.nv.volumes[this.idxHO].setColormapLabel(this.hoBaseLut);
    this.nv.volumes[this.idxArtMajor].setColormapLabel(this.artMajorBaseLut);
    this.nv.volumes[this.idxArtSub].setColormapLabel(this.artSubBaseLut);

    // Dynamically compute interior centroids for all attached voxel-matched atlas volumes
    this.rebuildActiveTargetIndex();

    const subImg = this.nv.volumes[this.idxArtSub].img;
    if (subImg) this.rawSubData = new Uint8Array(subImg);

    // Clone sub-territory volume as Clot Simulation layer at index 4
    const clotVol = this.nv.volumes[this.idxArtSub].clone();
    clotVol.name = 'ClotSimulation';
    if (clotVol.img) {
      (clotVol.img as Uint8Array).fill(0);
    }
    if (clotVol.hdr) {
      clotVol.hdr.intent_code = 1002;
    }
    clotVol.setColormapLabel(this.compositeSimLut);
    clotVol.opacity = 0;
    this.nv.addVolume(clotVol);
    this.nv.setVolume(clotVol, this.idxClotSim);

    // Configure BorderZone (index 5) as continuous alpha-blended overlay
    const bzVol = this.nv.volumes[this.idxBorderZone];
    if (bzVol) {
      if (bzVol.hdr) {
        bzVol.hdr.intent_code = 0;
        bzVol.hdr.scl_slope = 1;
        bzVol.hdr.scl_inter = 0;
      }
      bzVol.colormapLabel = null;
      bzVol.setColormap('watershed');
      bzVol.colormapType = COLORMAP_TYPE.ZERO_TO_MAX_TRANSPARENT_BELOW_MIN;
      bzVol.cal_min = 0.5;
      bzVol.cal_max = 8.0;
      bzVol.opacity = initialState.watershedVisible ? initialState.watershedOpacity : 0;
    }

    // Configure Vascular MRA (index 6) as continuous alpha-blended overlay
    if (this.idxVascular !== null && this.nv.volumes[this.idxVascular]) {
      const vascVol = this.nv.volumes[this.idxVascular];
      if (vascVol.hdr) {
        vascVol.hdr.intent_code = 0;
        vascVol.hdr.scl_slope = 1;
        vascVol.hdr.scl_inter = 0;
      }
      vascVol.colormapLabel = null;
      vascVol.setColormap('vessels');
      vascVol.colormapType = COLORMAP_TYPE.ZERO_TO_MAX_TRANSPARENT_BELOW_MIN;
      vascVol.cal_min = initialState.vascularThreshold;
      vascVol.cal_max = 65;
      vascVol.opacity = initialState.vascularVisible ? initialState.vascularOpacity : 0;
    }

    if (this.idxCTA !== null && this.nv.volumes[this.idxCTA]) {
      const ctaVol = this.nv.volumes[this.idxCTA];
      if (ctaVol.hdr) ctaVol.hdr.intent_code = 0;
      ctaVol.colormapLabel = null;
      ctaVol.setColormap('warm');
      ctaVol.colormapType = COLORMAP_TYPE.ZERO_TO_MAX_TRANSPARENT_BELOW_MIN;
      ctaVol.opacity = initialState.ctaVisible ? initialState.ctaOpacity : 0;
    }

    this.nv.setInterpolation(true);
    this.nv.setRenderAzimuthElevation(115, 18);
    this.nv.setClipPlane([2, 0, 90]);

    this.currentModality = 'mri';
    this.applyState(initialState, true);
    this.setCrosshairMm(caseEntry.defaultCrosshairMm ?? DEFAULT_MNI_CROSSHAIR_MM);
  }

  setBlindMode(enabled: boolean): void {
    this.blindMode = enabled;
  }

  isBlindMode(): boolean {
    return this.blindMode;
  }

  applyState(state: LayerState, forceResetWl = false): void {
    if (!this.isMniMode) return;
    const vols = this.nv.volumes;
    if (vols.length < 6 || !this.t1Vol) return;

    const nextModality: BaseModality =
      state.baseModality !== 'mri' && this.ctVol ? state.baseModality : 'mri';
    const modalityChanged = nextModality !== this.currentModality || forceResetWl;
    this.currentModality = nextModality;

    const targetBase =
      this.currentModality === 'mri' || !this.ctVol ? this.t1Vol : this.ctVol;

    if (this.nv.volumes[this.idxBase] !== targetBase) {
      this.nv.volumes[this.idxBase] = targetBase;
      this.nv.back = targetBase;
    }

    if (modalityChanged || state.calMin === undefined || state.calMax === undefined) {
      const [defMin, defMax] = this.getDefaultMniWindow(this.currentModality);
      targetBase.cal_min = defMin;
      targetBase.cal_max = defMax;
      this.onWindowChange?.(defMin, defMax);
    } else {
      targetBase.cal_min = state.calMin;
      targetBase.cal_max = state.calMax;
    }

    targetBase.opacity = state.baseVisible ? state.baseOpacity : 0;

    if (this.blindMode) {
      this.nv.setOpacity(this.idxHO, 0);
      this.nv.setOpacity(this.idxArtMajor, 0);
      this.nv.setOpacity(this.idxArtSub, 0);
      this.nv.setOpacity(this.idxClotSim, 0);
      this.nv.setOpacity(this.idxBorderZone, 0);
      if (this.idxVascular !== null && vols[this.idxVascular]) {
        this.nv.setOpacity(this.idxVascular, 0);
      }
      if (this.idxCTA !== null && vols[this.idxCTA]) {
        this.nv.setOpacity(this.idxCTA, 0);
      }
      this.nv.opts.renderOverlayBlend = 0.65;
    } else {
      this.nv.setOpacity(this.idxHO, state.hoVisible ? state.hoOpacity : 0);

      if (this.activeSimulation?.isActive) {
        this.nv.setOpacity(this.idxArtMajor, 0);
        this.nv.setOpacity(this.idxArtSub, 0);
        const hasAny =
          this.activeSimulation.infarctedSubIds.size > 0 ||
          this.activeSimulation.atRiskSubIds.size > 0;
        this.nv.setOpacity(
          this.idxClotSim,
          hasAny ? Math.max(state.arterialOpacity, 0.72) : 0
        );
      } else {
        const showMajor =
          state.arterialVisible && state.arterialLevel === 'major';
        const showSub = state.arterialVisible && state.arterialLevel === 'sub';
        this.nv.setOpacity(
          this.idxArtMajor,
          showMajor ? state.arterialOpacity : 0
        );
        this.nv.setOpacity(this.idxArtSub, showSub ? state.arterialOpacity : 0);
        this.nv.setOpacity(this.idxClotSim, 0);
      }

      this.nv.setOpacity(
        this.idxBorderZone,
        state.watershedVisible ? state.watershedOpacity : 0
      );

      if (this.idxVascular !== null && vols[this.idxVascular]) {
        const vascVol = vols[this.idxVascular];
        vascVol.cal_min = state.vascularThreshold;
        vascVol.cal_max = 65;
        this.nv.setOpacity(
          this.idxVascular,
          state.vascularVisible ? state.vascularOpacity : 0
        );
      }

      if (this.idxCTA !== null && vols[this.idxCTA]) {
        this.nv.setOpacity(
          this.idxCTA,
          state.ctaVisible ? state.ctaOpacity : 0
        );
      }

      this.nv.opts.renderOverlayBlend = state.vascularVisible ? 0.85 : 0.65;
    }

    const wantRad = state.convention === 'radiological';
    if (this.nv.opts.isRadiologicalConvention !== wantRad) {
      this.nv.setRadiologicalConvention(wantRad);
    }

    this.nv.updateGLVolume();
  }

  resetMniWindow(): [number, number] {
    const [mn, mx] = this.getDefaultMniWindow(this.currentModality);
    this.setBaseWindow(mn, mx, true);
    return [mn, mx];
  }

  private getDefaultMniWindow(modality: BaseModality): [number, number] {
    if (modality === 'ct_brain') return [0, 80];
    if (modality === 'ct_bone') return [-300, 1350];
    return [this.t1DefaultCalMin, this.t1DefaultCalMax];
  }

  applySimulation(sim: SimulationResult | null, state: LayerState): void {
    if (!this.isMniMode) return;
    const vols = this.nv.volumes;
    if (vols.length < 6) return;

    this.activeSimulation = sim;

    if (sim && sim.isActive && this.rawSubData) {
      const dst = vols[this.idxClotSim].img as Uint8Array;
      const sub = this.rawSubData;
      const subLUT = new Uint8Array(33);
      for (const id of sim.atRiskSubIds) {
        if (id > 0 && id <= 32) subLUT[id] = 2;
      }
      for (const id of sim.infarctedSubIds) {
        if (id > 0 && id <= 32) subLUT[id] = 1;
      }
      const len = dst.length;
      for (let i = 0; i < len; i++) {
        const sVal = sub[i];
        dst[i] = sVal > 0 && sVal <= 32 ? subLUT[sVal] : 0;
      }
      vols[this.idxClotSim].setColormapLabel(this.compositeSimLut);
    }

    this.applyState(state);
  }

  /* ==========================================================================
   * ROWS 1..5: REAL NATIVE-SPACE SUBJECT MODE (LAZY LOADING + ALIGNMENT SAFE)
   * ========================================================================== */

  async loadNativeCase(
    caseEntry: CaseEntry,
    canvas: HTMLCanvasElement,
    state: NativeCaseState,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    await this.ensureAttached(canvas);
    await this.unloadActiveCase();

    this.activeCase = caseEntry;
    this.isMniMode = false;
    this.currentNativeSeq = state.activeSequence;

    const seqSpec = caseEntry.sequences[state.activeSequence];
    if (!seqSpec) {
      throw new Error(`Sequence ${state.activeSequence} is not available for ${caseEntry.title}`);
    }

    await this.buildNativeSpaceStack(caseEntry, seqSpec.modality, state, onProgress);

    this.nv.setInterpolation(true);
    this.nv.setRenderAzimuthElevation(120, 16);
    this.nv.setClipPlane([2, 0, 90]);

    const wantRad = state.convention === 'radiological';
    if (this.nv.opts.isRadiologicalConvention !== wantRad) {
      this.nv.setRadiologicalConvention(wantRad);
    }

    const startMm =
      caseEntry.defaultCrosshairBySpace?.[seqSpec.spaceId] ??
      caseEntry.defaultCrosshairMm;
    this.setCrosshairMm(startMm);
  }

  async switchNativeSequence(
    nextSeq: SequenceKey,
    nextState: NativeCaseState,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    if (!this.activeCase || this.isMniMode) return;
    const seqSpec = this.activeCase.sequences[nextSeq];
    if (!seqSpec) return;

    const prevSpaceId = this.currentNativeSpaceId;
    const prevMm: [number, number, number] = [...this.currentCrosshairMm];

    // Capture currently targeted anatomical vessel class before switching native spaces
    let matchedLabelId: string | null = null;
    if (prevSpaceId !== seqSpec.spaceId) {
      matchedLabelId = this.findNearestDiscreteLabelIdAtMm(prevMm);
    }

    this.currentNativeSeq = nextSeq;

    if (prevSpaceId === seqSpec.spaceId && this.nv.volumes.length > 0) {
      // Co-registered space (e.g., ISLES'24 NCCT <-> CTA <-> DWI <-> ADC): swap base in-place
      let baseVol = this.nativeBaseCache.get(nextSeq);
      if (!baseVol) {
        onProgress?.(`Lazy-loading ${this.activeCase.title} · ${seqSpec.label}…`);
        baseVol = await NVImage.loadFromUrl({
          url: seqSpec.url,
          colormap: 'gray',
          opacity: 1,
          trustCalMinMax: false,
        });
        this.nativeBaseCache.set(nextSeq, baseVol);
      }

      baseVol.cal_min = nextState.calMin;
      baseVol.cal_max = nextState.calMax;
      baseVol.opacity = nextState.baseVisible ? nextState.baseOpacity : 0;

      this.nv.volumes[0] = baseVol;
      this.nv.back = baseVol;
      this.applyNativeOverlaysAndConvention(nextState);
      this.rebuildActiveTargetIndex();
      this.nv.updateGLVolume();
      this.onWindowChange?.(nextState.calMin, nextState.calMax);
      this.setCrosshairMm(prevMm);
      return;
    }

    // Separate native scanner space (e.g., TopBrain CTA <-> TOF-MRA): swap base + paired native mask
    await this.buildNativeSpaceStack(this.activeCase, nextSeq, nextState, onProgress);

    let targetMm: [number, number, number] | undefined;
    if (matchedLabelId) {
      const targetMask = this.activeCase.nativeMasks.find(
        (m) => m.spaceId === seqSpec.spaceId && m.labelCentroids?.[matchedLabelId!]
      );
      if (targetMask?.labelCentroids?.[matchedLabelId]) {
        targetMm = targetMask.labelCentroids[matchedLabelId];
      }
    }
    if (!targetMm) {
      targetMm =
        this.activeCase.defaultCrosshairBySpace?.[seqSpec.spaceId] ??
        this.activeCase.defaultCrosshairMm;
    }
    this.setCrosshairMm(targetMm);
  }

  applyNativeState(state: NativeCaseState): void {
    if (!this.activeCase || this.isMniMode || this.nv.volumes.length === 0) return;
    const base = this.nv.volumes[0];
    if (Number.isFinite(state.calMin) && Number.isFinite(state.calMax)) {
      const safeMin = Math.min(state.calMin, state.calMax);
      const safeMax = Math.max(state.calMin, state.calMax, safeMin + 1e-6);
      base.cal_min = safeMin;
      base.cal_max = safeMax;
    }
    base.opacity = state.baseVisible ? state.baseOpacity : 0;
    this.applyNativeOverlaysAndConvention(state);
    this.nv.updateGLVolume();
  }

  setBaseWindow(calMin: number, calMax: number, forceGLUpdate = false): void {
    if (this.nv.volumes.length === 0) return;
    if (!Number.isFinite(calMin) || !Number.isFinite(calMax)) return;
    const safeMin = Math.min(calMin, calMax);
    const safeMax = Math.max(calMin, calMax, safeMin + 1e-6);
    const base = this.nv.volumes[0];
    base.cal_min = safeMin;
    base.cal_max = safeMax;
    if (forceGLUpdate) {
      this.nv.updateGLVolume();
    } else {
      this.refreshBaseLayerFast(base);
    }
    this.onWindowChange?.(safeMin, safeMax);
  }

  private computeTrueVolumeRange(vol: NVImage): [number, number] | null {
    const cached = this.fullDataRangeCache.get(vol);
    if (cached) return cached;
    const img = vol.img;
    if (!img || img.length === 0) return null;
    const slope =
      vol.hdr && Number.isFinite(vol.hdr.scl_slope) && vol.hdr.scl_slope !== 0
        ? vol.hdr.scl_slope
        : 1;
    const inter =
      vol.hdr && Number.isFinite(vol.hdr.scl_inter) ? vol.hdr.scl_inter : 0;
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < img.length; i++) {
      const v = img[i] * slope + inter;
      if (Number.isFinite(v)) {
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
    }
    if (!Number.isFinite(mn) || !Number.isFinite(mx)) return null;
    const range: [number, number] = [mn, mx];
    this.fullDataRangeCache.set(vol, range);
    return range;
  }

  getBaseVolumeWindowInfo(): {
    calMin: number;
    calMax: number;
    dataRange: [number, number];
  } | null {
    const base = this.nv.volumes[this.idxBase];
    if (!base) return null;

    const calMin: number =
      typeof base.cal_min === 'number' && Number.isFinite(base.cal_min)
        ? base.cal_min
        : 0;
    const calMax: number =
      typeof base.cal_max === 'number' && Number.isFinite(base.cal_max)
        ? base.cal_max
        : 100;

    const trueRange = this.computeTrueVolumeRange(base);
    let minVal: number =
      trueRange?.[0] ??
      (typeof base.global_min === 'number' && Number.isFinite(base.global_min)
        ? base.global_min
        : typeof base.robust_min === 'number' && Number.isFinite(base.robust_min)
          ? base.robust_min
          : calMin);
    let maxVal: number =
      trueRange?.[1] ??
      (typeof base.global_max === 'number' && Number.isFinite(base.global_max)
        ? base.global_max
        : typeof base.robust_max === 'number' && Number.isFinite(base.robust_max)
          ? base.robust_max
          : calMax);

    if (maxVal < minVal) {
      const tmp = minVal;
      minVal = maxVal;
      maxVal = tmp;
    }

    return {
      calMin,
      calMax,
      dataRange: [roundWlNumber(minVal), roundWlNumber(maxVal)],
    };
  }

  setConvention(wantRadiological: boolean): void {
    if (this.nv.opts.isRadiologicalConvention !== wantRadiological) {
      this.nv.setRadiologicalConvention(wantRadiological);
    }
  }

  private sliceLayoutToEnum(layout: BrainSliceLayout): number {
    const layoutMap: Record<BrainSliceLayout, number> = {
      axial: SLICE_TYPE.AXIAL,
      coronal: SLICE_TYPE.CORONAL,
      sagittal: SLICE_TYPE.SAGITTAL,
      multiplanar: SLICE_TYPE.MULTIPLANAR,
      render: SLICE_TYPE.RENDER,
    };
    return layoutMap[layout];
  }

  setSliceLayout(layout: BrainSliceLayout): void {
    this.currentSliceLayout = layout;
    if (!this.attached) return;
    this.nv.setSliceType(this.sliceLayoutToEnum(layout));
    this.nv.drawScene();
  }

  getSliceLayout(): BrainSliceLayout {
    return this.currentSliceLayout;
  }

  getCurrentCrosshairMm(): [number, number, number] {
    return [...this.currentCrosshairMm];
  }

  resize(): void {
    if (!this.attached) return;
    if (this.canvasEl && (this.canvasEl.clientWidth === 0 || this.canvasEl.clientHeight === 0)) {
      return;
    }
    this.nv.resizeListener();
    requestAnimationFrame(() => {
      if (
        this.attached &&
        (!this.canvasEl || (this.canvasEl.clientWidth > 0 && this.canvasEl.clientHeight > 0))
      ) {
        this.nv.resizeListener();
      }
    });
  }

  private async buildNativeSpaceStack(
    caseEntry: CaseEntry,
    seqKey: SequenceKey,
    state: NativeCaseState,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    const seqSpec = caseEntry.sequences[seqKey]!;
    this.currentNativeSpaceId = seqSpec.spaceId;

    // Order masks so discrete LUTs (`intent_code=1002`) sit below continuous binary overlays (`intent_code=0`)
    const spaceMasks = caseEntry.nativeMasks
      .filter((m) => m.spaceId === seqSpec.spaceId)
      .sort((a, b) => {
        if (a.kind === b.kind) return 0;
        return a.kind === 'discrete_lut' ? -1 : 1;
      });

    onProgress?.(
      `Loading ${caseEntry.title} · ${seqSpec.label}${spaceMasks.length ? ` + ${spaceMasks.length} native mask(s)` : ''}…`
    );

    const basePromise = this.nativeBaseCache.has(seqKey)
      ? Promise.resolve(this.nativeBaseCache.get(seqKey)!)
      : NVImage.loadFromUrl({
          url: seqSpec.url,
          colormap: 'gray',
          opacity: 1,
          trustCalMinMax: false,
        }).then((vol) => {
          this.nativeBaseCache.set(seqKey, vol);
          return vol;
        });

    const maskPromises = spaceMasks.map((m) => {
      if (this.nativeMaskCache.has(m.id)) {
        return Promise.resolve(this.nativeMaskCache.get(m.id)!);
      }
      return NVImage.loadFromUrl({
        url: m.url,
        colormap: 'gray',
        opacity: m.defaultOpacity,
        trustCalMinMax: false,
      }).then((vol) => {
        this.nativeMaskCache.set(m.id, vol);
        return vol;
      });
    });

    const [baseVol, ...maskVols] = await Promise.all([basePromise, ...maskPromises]);

    // Clear current stack cleanly before adding new space's volumes
    await this.nv.loadVolumes([]);

    baseVol.cal_min = state.calMin;
    baseVol.cal_max = state.calMax;
    baseVol.opacity = state.baseVisible ? state.baseOpacity : 0;
    this.nv.addVolume(baseVol);
    this.nv.back = baseVol;

    this.activeNativeMaskSlots = [];
    let binaryPaletteIdx = 0;
    const binaryPalettes = ['mask_crimson', 'mask_gold', 'mask_teal'];

    maskVols.forEach((mVol, idx) => {
      const spec = spaceMasks[idx];
      const runtime = state.masks[spec.id] ?? {
        visible: spec.defaultVisible,
        opacity: spec.defaultOpacity,
      };
      let labelMap: Map<number, AtlasLabel> | null = null;

      if (spec.kind === 'discrete_lut') {
        if (mVol.hdr) {
          mVol.hdr.intent_code = 1002;
          mVol.hdr.scl_slope = 1;
          mVol.hdr.scl_inter = 0;
        }
        if (spec.labelSet === 'topbrain_tb56' && this.tb56Lut) {
          mVol.setColormapLabel(this.tb56Lut);
          labelMap = this.tb56Map;
        } else if (spec.labelSet === 'isles_cow' && this.islesCowLut) {
          mVol.setColormapLabel(this.islesCowLut);
          labelMap = this.islesCowMap;
        }
      } else {
        // Binary native mask: render as alpha-composited continuous overlay (intent_code=0)
        // so multiple binary masks + discrete CoW/TB56 masks never overwrite each other.
        if (mVol.hdr) {
          mVol.hdr.intent_code = 0;
          mVol.hdr.scl_slope = 1;
          mVol.hdr.scl_inter = 0;
        }
        mVol.colormapLabel = null;
        const cmapName =
          spec.id === 'lvo_clot'
            ? 'mask_gold'
            : spec.id === 'infarct_lesion'
              ? 'mask_crimson'
              : binaryPalettes[binaryPaletteIdx++ % binaryPalettes.length];
        mVol.setColormap(cmapName);
        mVol.colormapType = COLORMAP_TYPE.ZERO_TO_MAX_TRANSPARENT_BELOW_MIN;
        mVol.cal_min = 0.5;
        mVol.cal_max = 1.0;
      }

      mVol.opacity = runtime.visible ? runtime.opacity : 0;
      this.nv.addVolume(mVol);
      this.activeNativeMaskSlots.push({
        volIndex: idx + 1,
        spec,
        labelMap,
      });
    });

    this.applyNativeOverlaysAndConvention(state);
    this.rebuildActiveTargetIndex();
    this.nv.updateGLVolume();
    this.onWindowChange?.(state.calMin, state.calMax);
  }

  /**
   * Rebuilds the active target lookup index from all currently attached,
   * voxel-matched label/segmentation volumes in the active volume's true space.
   */
  private rebuildActiveTargetIndex(): void {
    const baseVol = this.nv.volumes[this.idxBase];
    if (!baseVol) {
      atlasLookup.reset(this.isMniMode ? 'mni152' : 'native');
      return;
    }

    if (this.isMniMode) {
      atlasLookup.reset('mni152');
      if (!this.meta) return;
      const mniSources: Array<{
        source: string;
        vol: NVImage | undefined;
        labels: AtlasLabel[];
      }> = [
        {
          source: 'harvard_oxford',
          vol: this.nv.volumes[this.idxHO],
          labels: this.meta.harvardOxford,
        },
        {
          source: 'arterial_major',
          vol: this.nv.volumes[this.idxArtMajor],
          labels: this.meta.arterialMajor,
        },
        {
          source: 'arterial_sub',
          vol: this.nv.volumes[this.idxArtSub],
          labels: this.meta.arterialSub,
        },
      ];
      for (const item of mniSources) {
        if (item.vol && volumesHaveMatchingDims(baseVol, item.vol)) {
          atlasLookup.indexVolume(item.source, item.vol, item.labels);
        }
      }
      if (this.activeCase?.landmarks?.length) {
        const mniLandmarks = this.activeCase.landmarks.filter(
          (lm) => !lm.spaceId || lm.spaceId === 'mni152'
        );
        atlasLookup.indexLandmarks(mniLandmarks, 'case_landmark');
      }
      return;
    }

    atlasLookup.reset('native');
    if (this.activeCase?.landmarks?.length) {
      const spaceLandmarks = this.activeCase.landmarks.filter(
        (lm) => !lm.spaceId || lm.spaceId === this.currentNativeSpaceId
      );
      atlasLookup.indexLandmarks(spaceLandmarks, 'case_landmark');
    }
    for (const slot of this.activeNativeMaskSlots) {
      const mVol = this.nv.volumes[slot.volIndex];
      if (!mVol || !volumesHaveMatchingDims(baseVol, mVol)) continue;

      if (slot.spec.kind === 'discrete_lut' && slot.labelMap) {
        atlasLookup.indexVolume(
          slot.spec.id,
          mVol,
          Array.from(slot.labelMap.values())
        );
      } else if (slot.spec.kind === 'binary') {
        const binLabel: AtlasLabel = {
          id: 1,
          code: slot.spec.id,
          name: slot.spec.name,
          color: slot.spec.color ?? [239, 68, 68],
        };
        atlasLookup.indexVolume(slot.spec.id, mVol, [binLabel], {
          treatAsBinary: true,
        });
      }
    }
  }

  private applyNativeOverlaysAndConvention(state: NativeCaseState): void {
    let anyMaskVisible = false;
    for (const slot of this.activeNativeMaskSlots) {
      const ms = state.masks[slot.spec.id] ?? {
        visible: slot.spec.defaultVisible,
        opacity: slot.spec.defaultOpacity,
      };
      const op = this.blindMode ? 0 : ms.visible ? ms.opacity : 0;
      if (op > 0) anyMaskVisible = true;
      if (this.nv.volumes[slot.volIndex]) {
        this.nv.volumes[slot.volIndex].opacity = op;
      }
    }
    this.nv.opts.renderOverlayBlend = anyMaskVisible ? 0.85 : 0.65;

    const wantRad = state.convention === 'radiological';
    if (this.nv.opts.isRadiologicalConvention !== wantRad) {
      this.nv.setRadiologicalConvention(wantRad);
    }
  }

  private findNearestDiscreteLabelIdAtMm(mm: [number, number, number]): string | null {
    for (const slot of this.activeNativeMaskSlots) {
      if (slot.spec.kind !== 'discrete_lut') continue;
      const val = Math.round(this.sampleVolumeAtMm(slot.volIndex, mm));
      if (val > 0 && val <= 36) return String(val);
      // Otherwise find nearest shared artery centroid (1..36) within 30 mm
      const centroids = slot.spec.labelCentroids;
      if (centroids) {
        let bestId: string | null = null;
        let bestDist = 30;
        for (const [idStr, cMm] of Object.entries(centroids)) {
          const idNum = Number(idStr);
          if (idNum < 1 || idNum > 36) continue;
          const d = Math.hypot(mm[0] - cMm[0], mm[1] - cMm[1], mm[2] - cMm[2]);
          if (d < bestDist) {
            bestDist = d;
            bestId = idStr;
          }
        }
        if (bestId) return bestId;
      }
    }
    return null;
  }

  /* ==========================================================================
   * LIVE RIGHT-CLICK-DRAG WINDOW / LEVEL (pointermove + requestAnimationFrame)
   * ========================================================================== */

  private installLiveWindowLevelHandlers(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    canvas.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 2 || this.nv.volumes.length === 0) return;
      e.preventDefault();
      const base = this.nv.volumes[0];
      const curMin = base.cal_min ?? 0;
      const curMax = base.cal_max ?? 100;
      const startWW = Math.max(1e-3, curMax - curMin);
      const startWL = 0.5 * (curMin + curMax);

      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without active pointerId
      }

      this.wlDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startWW,
        startWL,
        pendingMin: curMin,
        pendingMax: curMax,
      };
      this.onWlDragStateChange?.(true, curMin, curMax);
    });

    canvas.addEventListener('pointermove', (e: PointerEvent) => {
      if (!this.wlDrag || e.pointerId !== this.wlDrag.pointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.wlDrag.startX;
      const dy = e.clientY - this.wlDrag.startY;

      // Exponential Window Width + proportional Window Level works cleanly across
      // ADC (0.15..2.4), CT Brain (0..80), CTA (50..450), and T1 (3000..8000).
      const nextWW = Math.max(
        this.wlDrag.startWW * 0.02,
        Math.min(this.wlDrag.startWW * 35, this.wlDrag.startWW * Math.exp(dx * 0.005))
      );
      const nextWL = this.wlDrag.startWL + (dy / 220) * this.wlDrag.startWW;

      this.wlDrag.pendingMin = nextWL - 0.5 * nextWW;
      this.wlDrag.pendingMax = nextWL + 0.5 * nextWW;

      if (!this.wlRafId) {
        this.wlRafId = requestAnimationFrame(() => this.flushLiveWindowLevel());
      }
    });

    const finishDrag = (e: PointerEvent) => {
      if (!this.wlDrag || e.pointerId !== this.wlDrag.pointerId) return;
      if (this.wlRafId) {
        cancelAnimationFrame(this.wlRafId);
        this.wlRafId = 0;
        this.flushLiveWindowLevel();
      }
      const finalMin = this.nv.volumes[0]?.cal_min ?? this.wlDrag.pendingMin;
      const finalMax = this.nv.volumes[0]?.cal_max ?? this.wlDrag.pendingMax;
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore synthetic pointer events
      }
      this.wlDrag = null;
      this.onWlDragStateChange?.(false, finalMin, finalMax);
    };

    canvas.addEventListener('pointerup', finishDrag);
    canvas.addEventListener('pointercancel', finishDrag);
  }

  private flushLiveWindowLevel(): void {
    this.wlRafId = 0;
    if (!this.wlDrag || this.nv.volumes.length === 0) return;
    const base = this.nv.volumes[0];
    base.cal_min = this.wlDrag.pendingMin;
    base.cal_max = this.wlDrag.pendingMax;
    this.refreshBaseLayerFast(base);
    this.onWindowChange?.(base.cal_min, base.cal_max);
    this.onWlDragStateChange?.(true, base.cal_min, base.cal_max);
  }

  /**
   * Re-windows ONLY layer 0 (`TEXTURE0_BACK_VOL`) without re-uploading overlay 3D textures.
   */
  private refreshBaseLayerFast(base: NVImage): void {
    const internalNv = this.nv as unknown as {
      refreshLayers?: (overlayItem: NVImage, layer: number) => void;
    };
    if (typeof internalNv.refreshLayers === 'function') {
      internalNv.refreshLayers(base, 0);
      this.nv.drawScene();
    } else {
      this.nv.updateGLVolume();
    }
  }

  /* ==========================================================================
   * SHARED NAVIGATION, SAMPLING & DEBUG SNAPSHOT
   * ========================================================================== */

  /**
   * Canonical world-mm -> RAS-texture-fraction crosshair snap helper.
   *
   * Passes `isForceSliceMM = true` to `nv.mm2frac` / `nv.frac2mm` so NiiVue
   * inverts `volumes[0].matRAS` (the true NIfTI sform/qform affine in RAS voxel
   * order) rather than `frac2mmOrtho` (the un-tilted bounding box), which
   * otherwise shifts oblique/gantry-tilted native scans such as ISLES'24 #0002
   * (19° `space-ncct` LAS+) off the target voxel.
   */
  snapToTargetMm(mm: [number, number, number]): [number, number, number] {
    if (this.nv.volumes.length === 0) {
      this.currentCrosshairMm = [...mm];
      return [...this.currentCrosshairMm];
    }
    const frac = this.nv.mm2frac(mm, 0, true);
    const clampedFrac: [number, number, number] = [
      Math.min(1, Math.max(0, frac[0])),
      Math.min(1, Math.max(0, frac[1])),
      Math.min(1, Math.max(0, frac[2])),
    ];
    this.nv.scene.crosshairPos = clampedFrac;
    const rawResolved = this.nv.frac2mm(clampedFrac, 0, true);
    const resolvedMm: [number, number, number] =
      rawResolved &&
      Number.isFinite(rawResolved[0]) &&
      Number.isFinite(rawResolved[1]) &&
      Number.isFinite(rawResolved[2])
        ? [Number(rawResolved[0]), Number(rawResolved[1]), Number(rawResolved[2])]
        : [...mm];
    this.currentCrosshairMm = resolvedMm;
    this.nv.drawScene();
    this.emitSelectionAtMm(resolvedMm);
    return [...resolvedMm];
  }

  setCrosshairMm(mm: [number, number, number]): void {
    this.snapToTargetMm(mm);
  }

  resetView(): void {
    if (!this.activeCase || this.nv.volumes.length === 0) return;
    this.nv.setRenderAzimuthElevation(this.isMniMode ? 115 : 120, this.isMniMode ? 18 : 16);
    this.nv.setClipPlane([2, 0, 90]);
    const targetMm = this.isMniMode
      ? (this.activeCase.defaultCrosshairMm ?? DEFAULT_MNI_CROSSHAIR_MM)
      : (this.activeCase.defaultCrosshairBySpace?.[this.currentNativeSpaceId] ??
        this.activeCase.defaultCrosshairMm);
    this.setCrosshairMm(targetMm);
  }

  getLabelAtMm(mm: [number, number, number]): CrosshairSelection {
    return this.buildSelectionAtMm(mm);
  }

  getDebugSnapshot(): {
    caseId: string | null;
    isMniMode: boolean;
    activeSequence: SequenceKey;
    spaceId: string;
    baseModality: BaseModality;
    sliceType: BrainSliceLayout;
    crosshairMm: [number, number, number];
    baseCalMin: number | undefined;
    baseCalMax: number | undefined;
    volumeCount: number;
    volumes: Array<{
      name: string;
      opacity: number;
      intentCode: number | undefined;
      colormapType: number | undefined;
      calMin: number | undefined;
      calMax: number | undefined;
      lutBytes: number;
    }>;
  } {
    const base = this.nv.volumes[this.idxBase];
    const activeSeq: SequenceKey = this.isMniMode
      ? this.currentModality === 'mri'
        ? 'T1'
        : 'CT'
      : this.currentNativeSeq;
    return {
      caseId: this.activeCase?.id ?? null,
      isMniMode: this.isMniMode,
      activeSequence: activeSeq,
      spaceId: this.isMniMode ? 'mni152' : this.currentNativeSpaceId,
      baseModality: this.currentModality,
      sliceType: this.currentSliceLayout,
      crosshairMm: [...this.currentCrosshairMm],
      baseCalMin: base?.cal_min,
      baseCalMax: base?.cal_max,
      volumeCount: this.nv.volumes.length,
      volumes: this.nv.volumes.map((v) => ({
        name: v.name,
        opacity: v.opacity,
        intentCode: v.hdr?.intent_code,
        colormapType: v.colormapType,
        calMin: v.cal_min,
        calMax: v.cal_max,
        lutBytes: v.colormapLabel?.lut?.length ?? 0,
      })),
    };
  }

  private handleLocationChange(data: unknown): void {
    if (!data || typeof data !== 'object' || this.nv.volumes.length === 0) return;
    const loc = data as { mm?: ArrayLike<number> };
    const mmLike = loc.mm;
    if (!mmLike || typeof mmLike.length !== 'number' || mmLike.length < 3) return;
    const mm: [number, number, number] = [
      Number(mmLike[0]),
      Number(mmLike[1]),
      Number(mmLike[2]),
    ];
    if (!Number.isFinite(mm[0]) || !Number.isFinite(mm[1]) || !Number.isFinite(mm[2])) {
      return;
    }
    this.currentCrosshairMm = mm;
    this.emitSelectionAtMm(mm);
  }

  private sampleVolumeAtMm(
    volIndex: number,
    mm: [number, number, number]
  ): number {
    const vol = this.nv.volumes[volIndex];
    const dims = vol?.dimsRAS ?? vol?.hdr?.dims;
    if (!vol || !dims) return 0;
    const vox = vol.mm2vox(mm);
    const x = Math.round(vox[0]);
    const y = Math.round(vox[1]);
    const z = Math.round(vox[2]);
    const nx = dims[1];
    const ny = dims[2];
    const nz = dims[3];
    if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) return 0;
    return Number(vol.getValue(x, y, z) ?? 0);
  }

  private buildSelectionAtMm(mm: [number, number, number]): CrosshairSelection {
    const baseVol = this.nv.volumes[this.idxBase];
    const voxRaw = baseVol ? baseVol.mm2vox(mm) : [0, 0, 0];
    const vox: [number, number, number] = [
      Math.round(voxRaw[0]),
      Math.round(voxRaw[1]),
      Math.round(voxRaw[2]),
    ];

    const baseIntensity =
      this.nv.volumes.length > 0 ? this.sampleVolumeAtMm(this.idxBase, mm) : null;
    const windowRange: [number, number] = [
      baseVol?.cal_min ?? 0,
      baseVol?.cal_max ?? 100,
    ];

    if (this.isMniMode) {
      const hoId = Math.round(this.sampleVolumeAtMm(this.idxHO, mm));
      const majorId = Math.round(this.sampleVolumeAtMm(this.idxArtMajor, mm));
      const subId = Math.round(this.sampleVolumeAtMm(this.idxArtSub, mm));
      const isT1 = this.currentModality === 'mri';

      return {
        mm,
        vox,
        baseIntensity,
        baseModality: this.currentModality,
        activeSequence: isT1 ? 'T1' : 'CT',
        sequenceLabel: isT1 ? 'T1' : 'CT',
        sequenceUnit: isT1 ? 'arb' : 'HU',
        coordinateSpaceLabel: 'MNI152 (LAS, 1 mm)',
        isMniReference: true,
        windowRange,
        hoLabel: hoId > 0 ? (this.hoMap.get(hoId) ?? null) : null,
        arterialMajorLabel:
          majorId > 0 ? (this.artMajorMap.get(majorId) ?? null) : null,
        arterialSubLabel: subId > 0 ? (this.artSubMap.get(subId) ?? null) : null,
        nativeMaskHits: [],
      };
    }

    const seqSpec = this.activeCase?.sequences[this.currentNativeSeq];
    const hits: NativeMaskHit[] = [];
    for (const slot of this.activeNativeMaskSlots) {
      const rawVal = Math.round(this.sampleVolumeAtMm(slot.volIndex, mm));
      if (rawVal <= 0) continue;
      const lbl = slot.labelMap ? (slot.labelMap.get(rawVal) ?? null) : null;
      const swatch: [number, number, number] =
        lbl?.color ?? slot.spec.color ?? [239, 68, 68];
      hits.push({
        maskId: slot.spec.id,
        maskName: slot.spec.name,
        rawValue: rawVal,
        label: lbl,
        swatchColor: swatch,
      });
    }

    return {
      mm,
      vox,
      baseIntensity,
      baseModality: this.currentNativeSeq === 'CT' ? 'ct_brain' : 'mri',
      activeSequence: this.currentNativeSeq,
      sequenceLabel: seqSpec?.label ?? this.currentNativeSeq,
      sequenceUnit: seqSpec?.unit ?? 'arb',
      coordinateSpaceLabel:
        this.activeCase?.coordinateSpaceLabel ?? 'Native Space',
      isMniReference: false,
      windowRange,
      hoLabel: null,
      arterialMajorLabel: null,
      arterialSubLabel: null,
      nativeMaskHits: hits,
    };
  }

  private emitSelectionAtMm(mm: [number, number, number]): void {
    this.onLocation(this.buildSelectionAtMm(mm));
  }
}
