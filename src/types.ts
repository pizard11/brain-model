export type ArterialLevel = 'major' | 'sub';
export type DisplayConvention = 'radiological' | 'neurological';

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

export interface LayerState {
  baseVisible: boolean;
  baseOpacity: number;
  hoVisible: boolean;
  hoOpacity: number;
  arterialVisible: boolean;
  arterialOpacity: number;
  arterialLevel: ArterialLevel;
  vascularVisible: boolean;
  vascularOpacity: number;
  vascularAvailable: boolean;
  vascularFilename: string;
  convention: DisplayConvention;
  // v3 placeholder hooks (not loaded unless files exist)
  deepNucleiAvailable?: boolean;
  deepNucleiFilename?: string;
  wmTractsAvailable?: boolean;
  wmTractsFilename?: string;
}

export interface CrosshairSelection {
  mm: [number, number, number];
  vox: [number, number, number];
  t1Intensity: number | null;
  hoLabel: AtlasLabel | null;
  arterialMajorLabel: AtlasLabel | null;
  arterialSubLabel: AtlasLabel | null;
}

/* ---------- v2: Graph-Based Clot Dropper, CoW Variants & Perfusion ---------- */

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

export type CollateralStatus = 'good' | 'moderate' | 'poor';

export interface SimulationConfig {
  occludedVessel: VesselId | null;
  variants: CoWVariants;
  collaterals: CollateralStatus;
  perfusionMapMmHg: number;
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
  watershedZoneIds: Set<number>;
  infarctedLabels: string[];
  atRiskLabels: string[];
  watershedLabels: string[];
  sparedNotes: string[];
  syndromeTitle: string;
  syndromeSummary: string;
  keyDeficits: string[];
  mechanismNote: string;
  variantWarnings: string[];
}
