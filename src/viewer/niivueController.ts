import {
  MULTIPLANAR_TYPE,
  Niivue,
  SHOW_RENDER,
  SLICE_TYPE,
} from '@niivue/niivue';
import { DATA_PATHS } from '../data/loader';
import type {
  AtlasLabel,
  AtlasMetadata,
  CrosshairSelection,
  LayerState,
  SimulationResult,
} from '../types';
import {
  buildCompositeSimLUT,
  buildLabelLUT,
  type NiiVueColorMap,
} from './colormaps';

export type LocationCallback = (selection: CrosshairSelection) => void;

const DEFAULT_CROSSHAIR_MM: [number, number, number] = [-38, -12, 16]; // Left MCA

export class NiiVueController {
  private nv: Niivue;
  private meta: AtlasMetadata;
  private hoMap = new Map<number, AtlasLabel>();
  private artMajorMap = new Map<number, AtlasLabel>();
  private artSubMap = new Map<number, AtlasLabel>();

  private hoBaseLut: NiiVueColorMap;
  private artMajorBaseLut: NiiVueColorMap;
  private artSubBaseLut: NiiVueColorMap;
  private compositeSimLut: NiiVueColorMap;

  // Cached raw uint8 arrays (exact same 182x218x182 grid) for instant compositing
  private rawSubData: Uint8Array | null = null;
  private rawBorderData: Uint8Array | null = null;

  // Fixed volume indices in nv.volumes
  private readonly idxBase = 0;
  private readonly idxHO = 1;
  private readonly idxArtMajor = 2;
  private readonly idxArtSub = 3;
  private readonly idxBorderZone = 4;
  private idxVascular: number | null = null;

  private activeSimulation: SimulationResult | null = null;
  private onLocation: LocationCallback;

  constructor(meta: AtlasMetadata, onLocation: LocationCallback) {
    this.meta = meta;
    this.onLocation = onLocation;

    for (const l of meta.harvardOxford) this.hoMap.set(l.id, l);
    for (const l of meta.arterialMajor) this.artMajorMap.set(l.id, l);
    for (const l of meta.arterialSub) this.artSubMap.set(l.id, l);

    this.hoBaseLut = buildLabelLUT(this.meta.harvardOxford, 113);
    this.artMajorBaseLut = buildLabelLUT(this.meta.arterialMajor, 10);
    this.artSubBaseLut = buildLabelLUT(this.meta.arterialSub, 32);
    this.compositeSimLut = buildCompositeSimLUT();

    this.nv = new Niivue({
      loadingText: '',
      backColor: [0.03, 0.04, 0.06, 1],
      show3Dcrosshair: true,
      crosshairColor: [0.22, 0.74, 0.97, 0.9],
      crosshairWidth: 0.75,
      isRadiologicalConvention: true,
      isColorbar: false,
      isResizeCanvas: true,
      isNearestInterpolation: true,
      trustCalMinMax: false,
      multiplanarLayout: MULTIPLANAR_TYPE.GRID,
      multiplanarShowRender: SHOW_RENDER.ALWAYS,
      multiplanarEqualSize: true,
      dragAndDropEnabled: false,
      textHeight: 0.04,
      isCornerOrientationText: true,
      renderOverlayBlend: 0.65,
    });
    this.nv.onLocationChange = (data: unknown) => this.handleLocationChange(data);
  }

  async init(
    canvas: HTMLCanvasElement,
    initialState: LayerState,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    await this.nv.attachToCanvas(canvas);
    this.nv.setSliceType(SLICE_TYPE.MULTIPLANAR);

    onProgress?.(
      'Loading MNI152 template, Harvard-Oxford, Arterial Atlas, and border zones…'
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
        colormap: 'gray',
        opacity: 0,
      },
    ];

    if (initialState.vascularAvailable) {
      this.idxVascular = volumeList.length;
      volumeList.push({
        url: DATA_PATHS.vascularSlot,
        colormap: 'red',
        opacity: initialState.vascularVisible ? initialState.vascularOpacity : 0,
      });
    }

    await this.nv.loadVolumes(volumeList);

    // Explicitly assign discrete integer-label LUTs via setColormapLabel() so
    // NiiVue uses its exact integer label shader (cal_min = min - 0.5,
    // cal_max = max + 0.5) instead of continuous 0..255 gradient mapping.
    this.nv.volumes[this.idxHO].setColormapLabel(this.hoBaseLut);
    this.nv.volumes[this.idxArtMajor].setColormapLabel(this.artMajorBaseLut);
    this.nv.volumes[this.idxArtSub].setColormapLabel(this.artSubBaseLut);
    this.nv.volumes[this.idxBorderZone].setColormapLabel(this.compositeSimLut);

    // Cache unmodified raw sub-territory and border-zone voxel buffers for fast
    // single-layer simulation compositing (works around NiiVue 0.57 multi-atlas
    // shader overwriting lower label layers when idx == 0).
    const subImg = this.nv.volumes[this.idxArtSub].img;
    const bzImg = this.nv.volumes[this.idxBorderZone].img;
    if (subImg) this.rawSubData = new Uint8Array(subImg);
    if (bzImg) this.rawBorderData = new Uint8Array(bzImg);

    // Crisp nearest-neighbor rendering preserves sharp territory boundaries
    this.nv.setInterpolation(true);
    this.nv.setRenderAzimuthElevation(115, 18);
    this.nv.setClipPlane([2, 0, 90]);

    this.applyState(initialState);
    this.setCrosshairMm(DEFAULT_CROSSHAIR_MM);
  }

  applyState(state: LayerState): void {
    const vols = this.nv.volumes;
    if (vols.length < 5) return;

    this.nv.setOpacity(this.idxBase, state.baseVisible ? state.baseOpacity : 0);
    this.nv.setOpacity(this.idxHO, state.hoVisible ? state.hoOpacity : 0);

    if (this.activeSimulation?.isActive) {
      // Single composite simulation overlay renders infarct (1), at-risk (2),
      // and watershed border zones (3) simultaneously without multi-atlas overwrite.
      this.nv.setOpacity(this.idxArtMajor, 0);
      this.nv.setOpacity(this.idxArtSub, 0);
      const hasAny =
        this.activeSimulation.infarctedSubIds.size > 0 ||
        this.activeSimulation.atRiskSubIds.size > 0 ||
        this.activeSimulation.watershedZoneIds.size > 0;
      this.nv.setOpacity(
        this.idxBorderZone,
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
      this.nv.setOpacity(this.idxBorderZone, 0);
    }

    if (this.idxVascular !== null && vols[this.idxVascular]) {
      this.nv.setOpacity(
        this.idxVascular,
        state.vascularVisible ? state.vascularOpacity : 0
      );
    }

    const wantRad = state.convention === 'radiological';
    if (this.nv.opts.isRadiologicalConvention !== wantRad) {
      this.nv.setRadiologicalConvention(wantRad);
    }

    this.nv.updateGLVolume();
  }

  applySimulation(sim: SimulationResult | null, state: LayerState): void {
    const vols = this.nv.volumes;
    if (vols.length < 5) return;

    this.activeSimulation = sim;

    if (sim && sim.isActive && this.rawSubData && this.rawBorderData) {
      const dst = vols[this.idxBorderZone].img as Uint8Array;
      const sub = this.rawSubData;
      const bz = this.rawBorderData;
      const inf = sim.infarctedSubIds;
      const risk = sim.atRiskSubIds;
      const ws = sim.watershedZoneIds;

      // Fast LUT arrays avoid Set.has inside the 7.2M voxel loop
      const subLUT = new Uint8Array(33);
      for (const id of risk) {
        if (id > 0 && id <= 32) subLUT[id] = 2; // Amber at-risk
      }
      for (const id of inf) {
        if (id > 0 && id <= 32) subLUT[id] = 1; // Crimson infarcted (overrides at-risk)
      }
      const wsLUT = new Uint8Array(9);
      for (const id of ws) {
        if (id > 0 && id <= 8) wsLUT[id] = 1;
      }

      const len = dst.length;
      for (let i = 0; i < len; i++) {
        const bzVal = bz[i];
        if (bzVal > 0 && bzVal <= 8 && wsLUT[bzVal]) {
          dst[i] = 3; // Gold watershed ribbon stays crisp over core/at-risk
        } else {
          const sVal = sub[i];
          dst[i] = sVal > 0 && sVal <= 32 ? subLUT[sVal] : 0;
        }
      }
      vols[this.idxBorderZone].setColormapLabel(this.compositeSimLut);
    }

    this.applyState(state);
  }

  setCrosshairMm(mm: [number, number, number]): void {
    const frac = this.nv.mm2frac(mm);
    this.nv.scene.crosshairPos = [frac[0], frac[1], frac[2]];
    this.nv.drawScene();
    this.emitSelectionAtMm(mm);
  }

  resetView(): void {
    this.nv.setRenderAzimuthElevation(115, 18);
    this.nv.setClipPlane([2, 0, 90]);
    this.setCrosshairMm(DEFAULT_CROSSHAIR_MM);
  }

  getLabelAtMm(mm: [number, number, number]): CrosshairSelection {
    return this.buildSelectionAtMm(mm);
  }

  /** Lightweight debug hook for console/automated verification (no PHI). */
  getDebugSnapshot(): {
    volumeCount: number;
    luts: Array<{
      name: string;
      opacity: number;
      min: number | undefined;
      max: number | undefined;
      calMin: number | undefined;
      calMax: number | undefined;
      lutBytes: number;
    }>;
  } {
    return {
      volumeCount: this.nv.volumes.length,
      luts: this.nv.volumes.map((v) => ({
        name: v.name,
        opacity: v.opacity,
        min: v.colormapLabel?.min,
        max: v.colormapLabel?.max,
        calMin: v.cal_min,
        calMax: v.cal_max,
        lutBytes: v.colormapLabel?.lut?.length ?? 0,
      })),
    };
  }

  private handleLocationChange(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const loc = data as { mm?: ArrayLike<number> };
    // NiiVue returns mm as a Float32Array (vec4), where Array.isArray() is false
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
    this.emitSelectionAtMm(mm);
  }

  private sampleVolumeAtMm(
    volIndex: number,
    mm: [number, number, number]
  ): number {
    const vol = this.nv.volumes[volIndex];
    if (!vol || !vol.hdr?.dims) return 0;
    const vox = vol.mm2vox(mm);
    const x = Math.round(vox[0]);
    const y = Math.round(vox[1]);
    const z = Math.round(vox[2]);
    const nx = vol.hdr.dims[1];
    const ny = vol.hdr.dims[2];
    const nz = vol.hdr.dims[3];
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

    const t1Intensity = this.sampleVolumeAtMm(this.idxBase, mm);
    const hoId = Math.round(this.sampleVolumeAtMm(this.idxHO, mm));
    const majorId = Math.round(this.sampleVolumeAtMm(this.idxArtMajor, mm));
    const subId = Math.round(this.sampleVolumeAtMm(this.idxArtSub, mm));

    return {
      mm,
      vox,
      t1Intensity,
      hoLabel: hoId > 0 ? (this.hoMap.get(hoId) ?? null) : null,
      arterialMajorLabel:
        majorId > 0 ? (this.artMajorMap.get(majorId) ?? null) : null,
      arterialSubLabel: subId > 0 ? (this.artSubMap.get(subId) ?? null) : null,
    };
  }

  private emitSelectionAtMm(mm: [number, number, number]): void {
    this.onLocation(this.buildSelectionAtMm(mm));
  }
}
