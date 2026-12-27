import type { VesselId } from '../types';

export type NeuroBoiSide = 'left' | 'right';
export type NeuroBoiTimePhase = 'acute' | 'chronic';
export type NeuroBoiRegion = 'spinal' | 'brainstem' | 'deepGray' | 'cortex';
export type NeuroBoiTractId = 'cst' | 'stt' | 'dcml' | 'ah';

export type NeuroBoiStructureId =
  | 'opticNerve'
  | 'opticChiasm'
  | 'opticTract'
  | 'lgn'
  | 'parietalRadiation'
  | 'meyersLoop'
  | 'v1'
  | 'parietalCortex'
  | 'cn3Somatic'
  | 'cn3Parasymp'
  | 'cn4'
  | 'cn5Motor'
  | 'cn5Sensory'
  | 'cn6'
  | 'cn7'
  | 'cn9_10'
  | 'cn11'
  | 'cn12'
  | 'corticobulbar'
  | 'medullaryStt'
  | 'mlf'
  | 'pprf'
  | 'sympathetic'
  | 'cerebellarHemisphere'
  | 'cerebellarVermis'
  | 'basalGanglia'
  | 'm1FaceArm'
  | 'm1Leg'
  | 's1FaceArm'
  | 's1Leg'
  | 'internalCapsule'
  | 'thalamus'
  | 'broca'
  | 'wernicke'
  | 'arcuate'
  | 'corpusCallosum';

export interface NeuroBoiTractHit {
  tract: NeuroBoiTractId;
  side: NeuroBoiSide;
  severity: number;
}

export interface NeuroBoiBrainstemHit {
  structure: NeuroBoiStructureId;
  side: NeuroBoiSide | 'midline';
  severity: number;
  macularSparing?: boolean;
}

export interface NeuroBoiLesion {
  region: NeuroBoiRegion;
  level: string;
  label?: string;
  hits: NeuroBoiTractHit[];
  brainstemHits?: NeuroBoiBrainstemHit[];
}

export interface NeuroBoiShareableState {
  lesions: NeuroBoiLesion[];
  timePhase: NeuroBoiTimePhase;
  seated: boolean;
  overlay: 'off' | 'stt' | 'dcml';
  selectedLevel?: string;
  activePreset?: 'custom' | 'normal';
}

export interface NeuroBoiMappingResult {
  state: NeuroBoiShareableState;
  stateHash: string;
  summaryTags: string[];
}

interface CompactTractHit {
  t: NeuroBoiTractId;
  s: NeuroBoiSide;
  v?: number;
}

interface CompactBrainstemHit {
  b: NeuroBoiStructureId;
  s: NeuroBoiSide | 'midline';
  v?: number;
  ms?: 1;
}

interface CompactLesion {
  r: NeuroBoiRegion;
  l: string;
  lb?: string;
  h?: CompactTractHit[];
  bh?: CompactBrainstemHit[];
}

interface CompactUrlPayload {
  v: 1;
  ls: CompactLesion[];
  p: NeuroBoiTimePhase;
  st: 0 | 1;
  o: 'off' | 'stt' | 'dcml';
  sl?: string;
  pr?: 'custom' | 'normal';
}

export const DEFAULT_NEURO_BOI_URL = 'http://localhost:5173';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Encodes a NeuroBoiShareableState into the exact `#state=...` payload
 * expected by `neuro-boi/src/utils/urlState.ts` (`decodeUrlState`).
 */
export function encodeNeuroBoiStateHash(state: NeuroBoiShareableState): string {
  const compactLesions: CompactLesion[] = state.lesions.map((les) => {
    const item: CompactLesion = {
      r: les.region,
      l: les.level,
    };
    if (les.label) item.lb = les.label.slice(0, 64);
    if (les.hits.length > 0) {
      item.h = les.hits.map((h) =>
        h.severity === 1
          ? { t: h.tract, s: h.side }
          : { t: h.tract, s: h.side, v: Math.round(h.severity * 100) / 100 }
      );
    }
    if (les.brainstemHits && les.brainstemHits.length > 0) {
      item.bh = les.brainstemHits.map((b) => {
        const compact: CompactBrainstemHit = { b: b.structure, s: b.side };
        if (b.severity !== 1) compact.v = Math.round(b.severity * 100) / 100;
        if (b.macularSparing === true) compact.ms = 1;
        return compact;
      });
    }
    return item;
  });

  const payload: CompactUrlPayload = {
    v: 1,
    ls: compactLesions,
    p: state.timePhase,
    st: state.seated ? 1 : 0,
    o: state.overlay,
  };
  if (state.selectedLevel) payload.sl = state.selectedLevel;
  if (state.activePreset) payload.pr = state.activePreset;

  return `#state=${toBase64Url(JSON.stringify(payload))}`;
}

export function buildNeuroBoiUrl(
  stateHash: string,
  baseUrl: string = DEFAULT_NEURO_BOI_URL
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanHash = stateHash.startsWith('#') ? stateHash : `#${stateHash}`;
  return `${cleanBase}/${cleanHash}`;
}

/**
 * Pure clinical mapper translating `brain-model` vascular occlusions +
 * JHU sub-territory infarcts into a `neuro-boi` lesion stack & `#state=...` hash.
 *
 * Uses BOTH `occludedVessels` and `infarctedSubIds` because the JHU atlas lumps
 * midbrain/pons/medulla into `BL`/`BR` (25/26) and PICA+AICA into `ICL`/`ICR` (29/30).
 */
export function mapSimulationToNeuroBoi(
  occludedVessels: Iterable<VesselId>,
  infarctedSubIds: Iterable<number>,
  timePhase: NeuroBoiTimePhase = 'chronic'
): NeuroBoiMappingResult {
  const vessels = new Set<VesselId>(occludedVessels);
  const subs = new Set<number>(infarctedSubIds);

  const lesions: NeuroBoiLesion[] = [];
  const summaryTags: string[] = [];

  const cortexHitsBySide: Record<NeuroBoiSide, Map<NeuroBoiStructureId, NeuroBoiBrainstemHit>> = {
    left: new Map(),
    right: new Map(),
  };
  const deepGrayHitsBySide: Record<NeuroBoiSide, Map<NeuroBoiStructureId, NeuroBoiBrainstemHit>> = {
    left: new Map(),
    right: new Map(),
  };

  const addCortex = (
    side: NeuroBoiSide,
    structure: NeuroBoiStructureId,
    severity = 1,
    macularSparing?: boolean
  ) => {
    const existing = cortexHitsBySide[side].get(structure);
    if (!existing || severity > existing.severity) {
      cortexHitsBySide[side].set(structure, {
        structure,
        side,
        severity,
        ...(macularSparing ? { macularSparing: true } : {}),
      });
    } else if (macularSparing) {
      existing.macularSparing = true;
    }
  };

  const addDeepGray = (
    side: NeuroBoiSide,
    structure: NeuroBoiStructureId,
    severity = 1
  ) => {
    const existing = deepGrayHitsBySide[side].get(structure);
    if (!existing || severity > existing.severity) {
      deepGrayHitsBySide[side].set(structure, { structure, side, severity });
    }
  };

  // 1. ACA (1 = ACAL, 2 = ACAR) -> medial M1/S1 leg
  if (subs.has(1)) {
    addCortex('left', 'm1Leg');
    addCortex('left', 's1Leg');
    summaryTags.push('L ACA (Leg M1/S1)');
  }
  if (subs.has(2)) {
    addCortex('right', 'm1Leg');
    addCortex('right', 's1Leg');
    summaryTags.push('R ACA (Leg M1/S1)');
  }

  // 2. Lateral Lenticulostriate (5 = LLSL, 6 = LLSR) -> internalCapsule ONLY (never basalGanglia!)
  if (subs.has(5)) {
    addDeepGray('left', 'internalCapsule');
    summaryTags.push('L Internal Capsule');
  }
  if (subs.has(6)) {
    addDeepGray('right', 'internalCapsule');
    summaryTags.push('R Internal Capsule');
  }

  // 3. MCA Frontal (7 = MCAFL, 8 = MCAFR) — Left dominant Broca
  if (subs.has(7)) {
    addCortex('left', 'm1FaceArm');
    addCortex('left', 'corticobulbar');
    addCortex('left', 'broca');
    summaryTags.push('L MCA Frontal (Face/Arm + Broca)');
  }
  if (subs.has(8)) {
    addCortex('right', 'm1FaceArm');
    addCortex('right', 'corticobulbar');
    summaryTags.push('R MCA Frontal (Face/Arm)');
  }

  // 4. MCA Parietal (9 = MCAPL, 10 = MCAPR) — Right parietal neglect
  if (subs.has(9)) {
    addCortex('left', 's1FaceArm');
    addCortex('left', 'parietalRadiation');
    if (subs.has(7) || subs.has(11)) {
      addCortex('left', 'arcuate');
    }
    summaryTags.push('L MCA Parietal (S1 + Sup. Radiation)');
  }
  if (subs.has(10)) {
    addCortex('right', 's1FaceArm');
    addCortex('right', 'parietalRadiation');
    addCortex('right', 'parietalCortex');
    summaryTags.push('R MCA Parietal (S1 + L Neglect)');
  }

  // 5. MCA Temporal (11 = MCATL, 12 = MCATR) — Left dominant Wernicke + Arcuate
  if (subs.has(11)) {
    addCortex('left', 'meyersLoop');
    addCortex('left', 'wernicke');
    addCortex('left', 'arcuate');
    summaryTags.push('L MCA Temporal (Wernicke + Arcuate)');
  }
  if (subs.has(12)) {
    addCortex('right', 'meyersLoop');
    summaryTags.push('R MCA Temporal (Meyer Loop)');
  }

  // 6. MCA Occipital (13 = MCAOL, 14 = MCAOR) -> optic radiation overlap
  if (subs.has(13)) addCortex('left', 'parietalRadiation');
  if (subs.has(14)) addCortex('right', 'parietalRadiation');

  // 7. PCA Occipital (19 = PCAOL, 20 = PCAOR) -> V1 with macularSparing: true
  if (subs.has(19)) {
    addCortex('left', 'v1', 1, true);
    summaryTags.push('L V1 (Macular Sparing)');
  }
  if (subs.has(20)) {
    addCortex('right', 'v1', 1, true);
    summaryTags.push('R V1 (Macular Sparing)');
  }

  // 8. PCA Temporal (17 = PCATL, 18 = PCATR) -> Meyer's loop if V1 not already complete
  if (subs.has(17) && !subs.has(19)) addCortex('left', 'meyersLoop');
  if (subs.has(18) && !subs.has(20)) addCortex('right', 'meyersLoop');

  // 9. Posterior Choroidal & Thalamoperforators (21 = PCTPL, 22 = PCTPR) -> Thalamus
  if (subs.has(21)) {
    addDeepGray('left', 'thalamus');
    summaryTags.push('L Thalamus (Pan-Sensory)');
  }
  if (subs.has(22)) {
    addDeepGray('right', 'thalamus');
    summaryTags.push('R Thalamus (Pan-Sensory)');
  }

  // 10. Anterior Choroidal (23 = ACTPL, 24 = ACTPR) -> Internal Capsule + Optic Tract
  if (subs.has(23)) {
    addDeepGray('left', 'internalCapsule');
    addCortex('left', 'opticTract');
    summaryTags.push('L Ant. Choroidal (Capsule + Optic Tract)');
  }
  if (subs.has(24)) {
    addDeepGray('right', 'internalCapsule');
    addCortex('right', 'opticTract');
    summaryTags.push('R Ant. Choroidal (Capsule + Optic Tract)');
  }

  // 11. Superior Cerebellar (27 = SCL, 28 = SCR) -> ipsilateral cerebellar hemisphere
  if (subs.has(27)) {
    addDeepGray('left', 'cerebellarHemisphere');
    summaryTags.push('L Cerebellar (SCA)');
  }
  if (subs.has(28)) {
    addDeepGray('right', 'cerebellarHemisphere');
    summaryTags.push('R Cerebellar (SCA)');
  }

  // 12. Vessel-aware Brainstem & Inferior Cerebellar disambiguation
  //     (distinguishes PICA/Wallenberg, AICA, Basilar/Millard-Gubler, and PCA-P1/Weber)
  let handledBrainstemL = false;
  let handledBrainstemR = false;
  let handledInfCerebL = false;
  let handledInfCerebR = false;

  const pushWallenberg = (side: NeuroBoiSide) => {
    const tag = side === 'left' ? 'L' : 'R';
    lesions.push({
      region: 'brainstem',
      level: 'C2',
      label: `${tag} Wallenberg (PICA / Lateral Medulla)`,
      hits: [],
      brainstemHits: [
        { structure: 'sympathetic', side, severity: 1 },
        { structure: 'cn5Sensory', side, severity: 1 },
        { structure: 'medullaryStt', side, severity: 1 },
        { structure: 'cn9_10', side, severity: 1 },
      ],
    });
    addDeepGray(side, 'cerebellarHemisphere');
    summaryTags.push(`${tag} Wallenberg (PICA)`);
  };

  const pushAica = (side: NeuroBoiSide) => {
    const tag = side === 'left' ? 'L' : 'R';
    lesions.push({
      region: 'brainstem',
      level: 'C2',
      label: `${tag} Lateral Pons (AICA — CN VII + V + Symp)`,
      hits: [],
      brainstemHits: [
        { structure: 'cn7', side, severity: 1 },
        { structure: 'cn5Sensory', side, severity: 1 },
        { structure: 'medullaryStt', side, severity: 1 },
        { structure: 'sympathetic', side, severity: 1 },
      ],
    });
    addDeepGray(side, 'cerebellarHemisphere');
    summaryTags.push(`${tag} Lateral Pons (AICA)`);
  };

  const pushWeber = (side: NeuroBoiSide) => {
    const tag = side === 'left' ? 'L' : 'R';
    lesions.push({
      region: 'brainstem',
      level: 'C2',
      label: `${tag} Weber Syndrome (PCA P1 / Midbrain)`,
      hits: [{ tract: 'cst', side, severity: 1 }],
      brainstemHits: [
        { structure: 'cn3Somatic', side, severity: 1 },
        { structure: 'cn3Parasymp', side, severity: 1 },
      ],
    });
    summaryTags.push(`${tag} Weber (Midbrain P1)`);
  };

  const pushMillardGubler = (sides: NeuroBoiSide[], label: string) => {
    const hits: NeuroBoiTractHit[] = [];
    const bsHits: NeuroBoiBrainstemHit[] = [];
    for (const s of sides) {
      hits.push({ tract: 'cst', side: s, severity: 1 });
      bsHits.push(
        { structure: 'cn6', side: s, severity: 1 },
        { structure: 'cn7', side: s, severity: 1 }
      );
      if (sides.length === 2) {
        bsHits.push({ structure: 'pprf', side: s, severity: 1 });
      }
    }
    lesions.push({
      region: 'brainstem',
      level: 'C2',
      label,
      hits,
      brainstemHits: bsHits,
    });
  };

  // PICA (or Vertebral artery supplying PICA) -> Wallenberg (Lateral Medullary)
  if (vessels.has('L_PICA') || (vessels.has('L_VERT') && subs.has(29))) {
    pushWallenberg('left');
    handledInfCerebL = true;
  }
  if (vessels.has('R_PICA') || (vessels.has('R_VERT') && subs.has(30))) {
    pushWallenberg('right');
    handledInfCerebR = true;
  }

  // AICA -> Lateral Pontine Syndrome (LMN CN VII differentiates from Wallenberg)
  if (vessels.has('L_AICA')) {
    pushAica('left');
    handledInfCerebL = true;
  }
  if (vessels.has('R_AICA')) {
    pushAica('right');
    handledInfCerebR = true;
  }

  // PCA P1 / Midbrain perforators -> Weber Syndrome (only if P1 territory is actually infarcted)
  if (vessels.has('L_P1') && subs.has(21)) {
    pushWeber('left');
    handledBrainstemL = true;
  }
  if (vessels.has('R_P1') && subs.has(22)) {
    pushWeber('right');
    handledBrainstemR = true;
  }

  // Basilar artery -> Ventral Pontine (Millard-Gubler / Bilateral Pontine)
  if (vessels.has('BASILAR')) {
    pushMillardGubler(
      ['left', 'right'],
      'Basilar / Ventral Pons (Bilateral Millard-Gubler + PPRF)'
    );
    summaryTags.push('Basilar / Pontine (Millard-Gubler)');
    handledBrainstemL = true;
    handledBrainstemR = true;
  }

  // Fallback for BL/BR (25/26) if occludedVessels did not already specify brainstem syndrome
  if (subs.has(25) && !handledBrainstemL) {
    pushMillardGubler(['left'], 'L Ventral Pons (Millard-Gubler)');
    summaryTags.push('L Ventral Pons');
  }
  if (subs.has(26) && !handledBrainstemR) {
    pushMillardGubler(['right'], 'R Ventral Pons (Millard-Gubler)');
    summaryTags.push('R Ventral Pons');
  }

  // Fallback for ICL/ICR (29/30) if not already handled by PICA/AICA
  if (subs.has(29) && !handledInfCerebL) {
    addDeepGray('left', 'cerebellarHemisphere');
    summaryTags.push('L Inf. Cerebellum');
  }
  if (subs.has(30) && !handledInfCerebR) {
    addDeepGray('right', 'cerebellarHemisphere');
    summaryTags.push('R Inf. Cerebellum');
  }

  // Emit consolidated cortical and deep-gray lesions per hemisphere
  for (const side of ['left', 'right'] as const) {
    const tag = side === 'left' ? 'L' : 'R';
    const cHits = Array.from(cortexHitsBySide[side].values());
    if (cHits.length > 0) {
      lesions.push({
        region: 'cortex',
        level: 'C2',
        label: `${tag} Cerebral Cortex (${cHits.map((h) => h.structure).slice(0, 3).join(', ')})`,
        hits: [],
        brainstemHits: cHits,
      });
    }
    const dgHits = Array.from(deepGrayHitsBySide[side].values());
    if (dgHits.length > 0) {
      lesions.push({
        region: 'deepGray',
        level: 'C2',
        label: `${tag} Deep Gray / Cerebellum (${dgHits.map((h) => h.structure).join(', ')})`,
        hits: [],
        brainstemHits: dgHits,
      });
    }
  }

  const state: NeuroBoiShareableState = {
    lesions,
    timePhase,
    seated: false,
    overlay: 'off',
    selectedLevel: 'C6',
    activePreset: lesions.length === 0 ? 'normal' : 'custom',
  };

  return {
    state,
    stateHash: encodeNeuroBoiStateHash(state),
    summaryTags,
  };
}
