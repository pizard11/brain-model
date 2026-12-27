export type ArterialLevel = 'major' | 'sub';
export type DisplayConvention = 'radiological' | 'neurological';
export type BaseModality = 'mri' | 'ct_brain' | 'ct_bone';
export type SequenceKey = 'CT' | 'CTA' | 'MRA' | 'T1' | 'T2' | 'FLAIR' | 'DWI' | 'ADC';

export interface AtlasLabel {
  id: number;
  code: string;
  name: string;
  hemisphere?: 'L' | 'R' | 'Bilateral' | 'Midline';
  majorTerritory?: string;
  group?: string;
  color: [number, number, number]; // 0-255 RGB
  upstreamNote?: string;
}

export interface AtlasMetadata {
  version: string;
  space: string;
  dimensions: [number, number, number];
  affineNote: string;
  harvardOxford: AtlasLabel[];
  arterialMajor: AtlasLabel[];
  arterialSub: AtlasLabel[];
}

export interface PearlEntry {
  id: string;
  matchType: 'arterial_major' | 'arterial_sub' | 'harvard_oxford';
  matchIds?: number[];
  matchPattern?: string;
  title: string;
  territory: string;
  vascularSupply: string;
  keyStructures: string[];
  clinicalCorrelate: string;
  reviewStatus: string;
  references?: string[];
}

export interface PearlsFile {
  disclaimer: string;
  lastUpdated: string;
  note: string;
  entries: PearlEntry[];
}

/* ---------- Multi-Subject Case Manifest (`cases.json`) ---------- */

export interface WindowLevelPreset {
  id: string;
  label: string;
  calMin: number;
  calMax: number;
}

export interface CaseSequenceSpec {
  modality: SequenceKey;
  label: string;
  url: string;
  spaceId: string;
  unit: string;
  description: string;
  presets: WindowLevelPreset[];
}

export interface NativeMaskSpec {
  id: string;
  name: string;
  badge: string;
  description: string;
  url: string;
  spaceId: string;
  kind: 'discrete_lut' | 'binary';
  labelSet?: 'topbrain_tb56' | 'isles_cow';
  color?: [number, number, number];
  defaultVisible: boolean;
  defaultOpacity: number;
  labelCentroids?: Record<string, [number, number, number]>;
}

export interface CaseSpaceSpec {
  spaceId: string;
  dimensions: [number, number, number];
  voxelSizeMm: [number, number, number];
  orientation: string;
  volumeCount: number;
}

export interface CaseLandmark {
  label: string;
  mm: [number, number, number];
  spaceId?: string;
}

export interface CaseEntry {
  id: string;
  subjectCode: string;
  title: string;
  dataset: string;
  isMniReference: boolean;
  availability: Record<SequenceKey, boolean>;
  defaultModality: SequenceKey;
  defaultCrosshairMm: [number, number, number];
  defaultCrosshairBySpace?: Record<string, [number, number, number]>;
  coordinateSpaceLabel: string;
  defaceBadge: string | null;
  alignmentSummary: string;
  pathologyNotes: string;
  clinicalDetails: string[];
  attribution: string;
  license: string;
  commercialOk: boolean;
  isNormal?: boolean;
  spaces: CaseSpaceSpec[];
  sequences: Partial<Record<SequenceKey, CaseSequenceSpec>>;
  nativeMasks: NativeMaskSpec[];
  landmarks: CaseLandmark[];
}

export interface DatasetAttribution {
  dataset: string;
  url: string;
  license: string;
}

export interface CasesManifest {
  version: string;
  maxRealSubjects: number;
  attributions: DatasetAttribution[];
  islesCowLabels: AtlasLabel[];
  cases: CaseEntry[];
}

export interface TopBrainLabelFile {
  dataset: string;
  source: string;
  count: number;
  labels: AtlasLabel[];
}

/* ---------- Viewer Runtime State ---------- */

export interface NativeMaskRuntimeState {
  visible: boolean;
  opacity: number;
}

export interface NativeCaseState {
  activeSequence: SequenceKey;
  activePresetId: string;
  calMin: number;
  calMax: number;
  baseVisible: boolean;
  baseOpacity: number;
  masks: Record<string, NativeMaskRuntimeState>;
  convention: DisplayConvention;
}

export interface LayerState {
  baseModality: BaseModality;
  activePresetId?: string;
  calMin?: number;
  calMax?: number;
  ctAvailable: boolean;
  baseVisible: boolean;
  baseOpacity: number;
  hoVisible: boolean;
  hoOpacity: number;
  arterialVisible: boolean;
  arterialOpacity: number;
  arterialLevel: ArterialLevel;
  watershedVisible: boolean;
  watershedOpacity: number;
  vascularVisible: boolean;
  vascularOpacity: number;
  vascularThreshold: number;
  vascularAvailable: boolean;
  vascularSourceLabel: string;
  vascularFilename: string;
  ctaAvailable: boolean;
  ctaVisible: boolean;
  ctaOpacity: number;
  ctaFilename: string;
  convention: DisplayConvention;
  // v3 placeholder hooks (not loaded unless files exist)
  deepNucleiAvailable?: boolean;
  deepNucleiFilename?: string;
  wmTractsAvailable?: boolean;
  wmTractsFilename?: string;
}

export interface NativeMaskHit {
  maskId: string;
  maskName: string;
  rawValue: number;
  label: AtlasLabel | null;
  swatchColor: [number, number, number];
}

export interface CrosshairSelection {
  mm: [number, number, number];
  vox: [number, number, number];
  baseIntensity: number | null;
  baseModality: BaseModality;
  activeSequence: SequenceKey;
  sequenceLabel: string;
  sequenceUnit: string;
  coordinateSpaceLabel: string;
  isMniReference: boolean;
  windowRange: [number, number];
  hoLabel: AtlasLabel | null;
  arterialMajorLabel: AtlasLabel | null;
  arterialSubLabel: AtlasLabel | null;
  nativeMaskHits: NativeMaskHit[];
}

/* ---------- Graph-Based Clot Dropper & CoW Variants (MNI152 Mode) ---------- */

export type VesselId =
  | 'L_ICA'
  | 'R_ICA'
  | 'L_A1'
  | 'R_A1'
  | 'ACOM'
  | 'L_A2'
  | 'R_A2'
  | 'L_M1'
  | 'R_M1'
  | 'L_LENT'
  | 'R_LENT'
  | 'L_M2_SUP'
  | 'R_M2_SUP'
  | 'L_M2_INF'
  | 'R_M2_INF'
  | 'L_PCOM'
  | 'R_PCOM'
  | 'L_P1'
  | 'R_P1'
  | 'L_P2'
  | 'R_P2'
  | 'L_VERT'
  | 'R_VERT'
  | 'BASILAR'
  | 'L_PICA'
  | 'R_PICA'
  | 'L_AICA'
  | 'R_AICA'
  | 'L_SCA'
  | 'R_SCA';

export interface CoWVariants {
  absentACom: boolean;
  absentLPCom: boolean;
  absentRPCom: boolean;
  leftFetalPCA: boolean;
  rightFetalPCA: boolean;
}

export interface SimulationConfig {
  occludedVessel: VesselId | null;
  variants: CoWVariants;
}

export type VesselFlowStatus =
  | 'normal'
  | 'collateral'
  | 'occluded'
  | 'unperfused'
  | 'absent';

export interface SimulationResult {
  isActive: boolean;
  occludedVessel: VesselId | null;
  vesselStatus: Record<VesselId, VesselFlowStatus>;
  infarctedSubIds: Set<number>;
  atRiskSubIds: Set<number>;
  sparedByCollateralSubIds: Set<number>;
  infarctedLabels: string[];
  atRiskLabels: string[];
  sparedNotes: string[];
  syndromeTitle: string;
  syndromeSummary: string;
  keyDeficits: string[];
  mechanismNote: string;
  variantWarnings: string[];
}
