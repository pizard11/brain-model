import type { AtlasLabel } from '../types';

export type MniCoord = [number, number, number];
export type CoordSpace = 'mni152' | 'native';

export interface LabeledVolumeLike {
  img?: ArrayLike<number> | null;
  hdr?: {
    dims?: ArrayLike<number>;
    affine?: number[][];
  } | null;
}

export interface IndexedAtlasEntry {
  source: string;
  id: number | null;
  code: string;
  name: string;
  hemisphere: 'L' | 'R' | 'Midline' | 'Bilateral';
  mm: MniCoord;
  normName: string;
  tokens: string[];
  codeTokens: string[];
}

export interface TargetLookupResult {
  ok: boolean;
  coords: MniCoord | null;
  matchedName?: string;
  source?: string;
  reason?: string;
}

/**
 * Curated MNI152 (RAS, mm) coordinates for key Circle of Willis vessel segments
 * not isolated by discrete parenchymal label IDs, plus major deep-structure
 * fallbacks. Strictly gated to coordSpace === 'mni152'.
 */
export const CURATED_MNI_FALLBACKS: Record<string, MniCoord> = {
  // Circle of Willis & major intracranial arteries
  R_ICA: [10, 2, -14],
  L_ICA: [-10, 2, -14],
  R_A1: [6, 10, -10],
  L_A1: [-6, 10, -10],
  R_A2: [4, 24, 4],
  L_A2: [-4, 24, 4],
  ACOM: [0, 14, -10],
  R_M1: [24, 4, -10],
  L_M1: [-24, 4, -10],
  R_M2: [42, 4, 4],
  L_M2: [-42, 4, 4],
  R_M2_SUP: [44, 8, 16],
  L_M2_SUP: [-44, 8, 16],
  R_M2_INF: [46, -16, -2],
  L_M2_INF: [-46, -16, -2],
  R_LENT: [24, 2, 4],
  L_LENT: [-24, 2, 4],
  R_PCOM: [8, -8, -14],
  L_PCOM: [-8, -8, -14],
  R_P1: [6, -16, -12],
  L_P1: [-6, -16, -12],
  R_P2: [16, -24, -10],
  L_P2: [-16, -24, -10],
  BA: [0, -18, -26],
  BASILAR: [0, -18, -26],
  R_VERT: [6, -34, -46],
  L_VERT: [-6, -34, -46],
  R_PICA: [12, -46, -44],
  L_PICA: [-12, -46, -44],
  R_AICA: [14, -30, -32],
  L_AICA: [-14, -30, -32],
  R_SCA: [12, -30, -16],
  L_SCA: [-12, -30, -16],

  // Deep nuclei & white-matter fallbacks (dynamic atlas takes priority when loaded)
  L_THALAMUS: [-11, -18, 8],
  R_THALAMUS: [11, -18, 8],
  L_INTERNAL_CAPSULE: [-20, -8, 8],
  R_INTERNAL_CAPSULE: [20, -8, 8],
  L_CAUDATE: [-13, 10, 10],
  R_CAUDATE: [13, 10, 10],
  L_PUTAMEN: [-25, 2, 2],
  R_PUTAMEN: [25, 2, 2],
  L_PALLIDUM: [-19, -4, 0],
  R_PALLIDUM: [19, -4, 0],
  L_HIPPOCAMPUS: [-26, -22, -14],
  R_HIPPOCAMPUS: [26, -22, -14],
  L_AMYGDALA: [-23, -4, -18],
  R_AMYGDALA: [23, -4, -18],
  BRAINSTEM: [0, -28, -28],
  MIDBRAIN: [0, -22, -12],
  PONS: [0, -28, -30],
  MEDULLA: [0, -36, -48],
  L_CEREBELLUM: [-24, -60, -34],
  R_CEREBELLUM: [24, -60, -34],
  BROCA: [-50, 18, 12],
  WERNICKE: [-56, -40, 12],
  L_FEF: [-30, -4, 52],
  R_FEF: [30, -4, 52],
};

/**
 * Common vessel and clinical shorthand aliases mapped to canonical MNI fallback keys.
 */
const VESSEL_ALIAS_TO_KEY: Record<string, string> = {
  'r ica': 'R_ICA',
  'right ica': 'R_ICA',
  'right internal carotid': 'R_ICA',
  'right internal carotid artery': 'R_ICA',
  'l ica': 'L_ICA',
  'left ica': 'L_ICA',
  'left internal carotid': 'L_ICA',
  'left internal carotid artery': 'L_ICA',

  'r a1': 'R_A1',
  'right a1': 'R_A1',
  'l a1': 'L_A1',
  'left a1': 'L_A1',
  'r a2': 'R_A2',
  'right a2': 'R_A2',
  'l a2': 'L_A2',
  'left a2': 'L_A2',
  'r aca': 'R_A2',
  'right aca': 'R_A2',
  'l aca': 'L_A2',
  'left aca': 'L_A2',

  acom: 'ACOM',
  acomm: 'ACOM',
  'anterior communicating': 'ACOM',
  'anterior communicating artery': 'ACOM',

  'r m1': 'R_M1',
  'right m1': 'R_M1',
  'l m1': 'L_M1',
  'left m1': 'L_M1',
  'r mca': 'R_M1',
  'right mca': 'R_M1',
  'l mca': 'L_M1',
  'left mca': 'L_M1',
  'r m2': 'R_M2',
  'right m2': 'R_M2',
  'l m2': 'L_M2',
  'left m2': 'L_M2',
  'r m2 sup': 'R_M2_SUP',
  'right m2 superior': 'R_M2_SUP',
  'l m2 sup': 'L_M2_SUP',
  'left m2 superior': 'L_M2_SUP',
  'r m2 inf': 'R_M2_INF',
  'right m2 inferior': 'R_M2_INF',
  'l m2 inf': 'L_M2_INF',
  'left m2 inferior': 'L_M2_INF',

  'r pcom': 'R_PCOM',
  'right pcom': 'R_PCOM',
  'l pcom': 'L_PCOM',
  'left pcom': 'L_PCOM',
  'r p1': 'R_P1',
  'right p1': 'R_P1',
  'l p1': 'L_P1',
  'left p1': 'L_P1',
  'r p2': 'R_P2',
  'right p2': 'R_P2',
  'l p2': 'L_P2',
  'left p2': 'L_P2',
  'r pca': 'R_P2',
  'right pca': 'R_P2',
  'l pca': 'L_P2',
  'left pca': 'L_P2',

  ba: 'BA',
  basilar: 'BA',
  'basilar artery': 'BA',
  'r vert': 'R_VERT',
  'right vertebral': 'R_VERT',
  'right vertebral artery': 'R_VERT',
  'l vert': 'L_VERT',
  'left vertebral': 'L_VERT',
  'left vertebral artery': 'L_VERT',
  'r pica': 'R_PICA',
  'right pica': 'R_PICA',
  'l pica': 'L_PICA',
  'left pica': 'L_PICA',
  'r aica': 'R_AICA',
  'right aica': 'R_AICA',
  'l aica': 'L_AICA',
  'left aica': 'L_AICA',
  'r sca': 'R_SCA',
  'right sca': 'R_SCA',
  'l sca': 'L_SCA',
  'left sca': 'L_SCA',
  'r lent': 'R_LENT',
  'l lent': 'L_LENT',
};

const DEEP_ALIAS_TO_FALLBACK: Record<string, string> = {
  'left internal capsule': 'L_INTERNAL_CAPSULE',
  'right internal capsule': 'R_INTERNAL_CAPSULE',
  'left ic': 'L_INTERNAL_CAPSULE',
  'right ic': 'R_INTERNAL_CAPSULE',
  'left thalamus': 'L_THALAMUS',
  'right thalamus': 'R_THALAMUS',
  'left caudate': 'L_CAUDATE',
  'right caudate': 'R_CAUDATE',
  'left putamen': 'L_PUTAMEN',
  'right putamen': 'R_PUTAMEN',
  'left pallidum': 'L_PALLIDUM',
  'right pallidum': 'R_PALLIDUM',
  'left globus pallidus': 'L_PALLIDUM',
  'right globus pallidus': 'R_PALLIDUM',
  'left hippocampus': 'L_HIPPOCAMPUS',
  'right hippocampus': 'R_HIPPOCAMPUS',
  'left amygdala': 'L_AMYGDALA',
  'right amygdala': 'R_AMYGDALA',
  brainstem: 'BRAINSTEM',
  'brain stem': 'BRAINSTEM',
  midbrain: 'MIDBRAIN',
  pons: 'PONS',
  medulla: 'MEDULLA',
  'left cerebellum': 'L_CEREBELLUM',
  'right cerebellum': 'R_CEREBELLUM',
  broca: 'BROCA',
  'broca area': 'BROCA',
  'brocas area': 'BROCA',
  'left broca': 'BROCA',
  wernicke: 'WERNICKE',
  'wernicke area': 'WERNICKE',
  'wernickes area': 'WERNICKE',
  'left wernicke': 'WERNICKE',
};

interface HarvardOxfordAliasTarget {
  targets: string[];
  defaultHemisphere?: 'L' | 'R';
}

const BROCA_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['inferior frontal gyrus pars triangularis'],
  defaultHemisphere: 'L',
};

const PARS_OPERCULARIS_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['inferior frontal gyrus pars opercularis'],
  defaultHemisphere: 'L',
};

const WERNICKE_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['superior temporal gyrus posterior division'],
  defaultHemisphere: 'L',
};

const MOTOR_CORTEX_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['precentral gyrus'],
  defaultHemisphere: 'L',
};

const SENSORY_CORTEX_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['postcentral gyrus'],
  defaultHemisphere: 'L',
};

const VISUAL_CORTEX_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['intracalcarine cortex'],
  defaultHemisphere: 'L',
};

const AUDITORY_CORTEX_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['heschls gyrus includes h1 and h2', 'heschls gyrus'],
  defaultHemisphere: 'L',
};

const SMA_ALIAS: HarvardOxfordAliasTarget = {
  targets: [
    'juxtapositional lobule cortex formerly supplementary motor cortex',
    'juxtapositional lobule cortex',
  ],
  defaultHemisphere: 'L',
};

const SUPRAMARGINAL_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['supramarginal gyrus posterior division'],
  defaultHemisphere: 'L',
};

const ANGULAR_GYRUS_ALIAS: HarvardOxfordAliasTarget = {
  targets: ['angular gyrus'],
  defaultHemisphere: 'L',
};

/**
 * Curated clinical/eponym/Brodmann aliases mapped to exact Harvard-Oxford
 * normalized label cores in MNI152 space. Prevents ambiguous hits such as
 * anterior divisions or Frontal Pole during fuzzy token matching.
 *
 * Note: Sided vessel shortcuts ('l a1', 'r a1', 'left a1', 'right a1') remain
 * in VESSEL_ALIAS_TO_KEY so Circle of Willis ACA A1 lookups stay intact; bare
 * 'a1' and 'left/right a1 cortex' fall through Step 1 to Heschl's Gyrus.
 */
const HARVARD_OXFORD_CLINICAL_ALIASES: Record<string, HarvardOxfordAliasTarget> = {
  // Broca / BA 44 / BA 45 -> Inferior Frontal Gyrus, pars triangularis
  broca: BROCA_ALIAS,
  brocas: BROCA_ALIAS,
  'broca area': BROCA_ALIAS,
  'brocas area': BROCA_ALIAS,
  'ba 44': BROCA_ALIAS,
  ba44: BROCA_ALIAS,
  'ba 45': BROCA_ALIAS,
  ba45: BROCA_ALIAS,
  'ba 44 45': BROCA_ALIAS,
  'brodmann 44': BROCA_ALIAS,
  'brodmann 45': BROCA_ALIAS,
  'pars triangularis': BROCA_ALIAS,
  'ifg pars triangularis': BROCA_ALIAS,

  // Pars opercularis -> Inferior Frontal Gyrus, pars opercularis
  'pars opercularis': PARS_OPERCULARIS_ALIAS,
  'ifg pars opercularis': PARS_OPERCULARIS_ALIAS,
  'broca pars opercularis': PARS_OPERCULARIS_ALIAS,
  'brocas pars opercularis': PARS_OPERCULARIS_ALIAS,

  // Wernicke / BA 22 -> Superior Temporal Gyrus, posterior division
  wernicke: WERNICKE_ALIAS,
  wernickes: WERNICKE_ALIAS,
  'wernicke area': WERNICKE_ALIAS,
  'wernickes area': WERNICKE_ALIAS,
  'ba 22': WERNICKE_ALIAS,
  ba22: WERNICKE_ALIAS,
  'brodmann 22': WERNICKE_ALIAS,

  // Primary motor cortex / BA 4 -> Precentral Gyrus
  'motor cortex': MOTOR_CORTEX_ALIAS,
  'primary motor': MOTOR_CORTEX_ALIAS,
  'primary motor cortex': MOTOR_CORTEX_ALIAS,
  'motor strip': MOTOR_CORTEX_ALIAS,
  'primary motor strip': MOTOR_CORTEX_ALIAS,
  'm1 cortex': MOTOR_CORTEX_ALIAS,
  'ba 4': MOTOR_CORTEX_ALIAS,
  ba4: MOTOR_CORTEX_ALIAS,
  'brodmann 4': MOTOR_CORTEX_ALIAS,

  // Primary sensory cortex / BA 1-3 -> Postcentral Gyrus
  'sensory cortex': SENSORY_CORTEX_ALIAS,
  'primary sensory': SENSORY_CORTEX_ALIAS,
  'primary sensory cortex': SENSORY_CORTEX_ALIAS,
  somatosensory: SENSORY_CORTEX_ALIAS,
  'somatosensory cortex': SENSORY_CORTEX_ALIAS,
  'primary somatosensory': SENSORY_CORTEX_ALIAS,
  'primary somatosensory cortex': SENSORY_CORTEX_ALIAS,
  'sensory strip': SENSORY_CORTEX_ALIAS,
  s1: SENSORY_CORTEX_ALIAS,
  's1 cortex': SENSORY_CORTEX_ALIAS,
  'ba 1 3': SENSORY_CORTEX_ALIAS,
  'ba1 3': SENSORY_CORTEX_ALIAS,
  'ba 1 2 3': SENSORY_CORTEX_ALIAS,
  'ba 3 1 2': SENSORY_CORTEX_ALIAS,
  'ba 1': SENSORY_CORTEX_ALIAS,
  'ba 2': SENSORY_CORTEX_ALIAS,
  'ba 3': SENSORY_CORTEX_ALIAS,
  ba1: SENSORY_CORTEX_ALIAS,
  ba2: SENSORY_CORTEX_ALIAS,
  ba3: SENSORY_CORTEX_ALIAS,
  'brodmann 1 3': SENSORY_CORTEX_ALIAS,

  // Primary visual cortex / calcarine / BA 17 -> Intracalcarine Cortex
  'visual cortex': VISUAL_CORTEX_ALIAS,
  'primary visual': VISUAL_CORTEX_ALIAS,
  'primary visual cortex': VISUAL_CORTEX_ALIAS,
  calcarine: VISUAL_CORTEX_ALIAS,
  'calcarine cortex': VISUAL_CORTEX_ALIAS,
  'calcarine sulcus': VISUAL_CORTEX_ALIAS,
  'striate cortex': VISUAL_CORTEX_ALIAS,
  v1: VISUAL_CORTEX_ALIAS,
  'v1 cortex': VISUAL_CORTEX_ALIAS,
  'ba 17': VISUAL_CORTEX_ALIAS,
  ba17: VISUAL_CORTEX_ALIAS,
  'brodmann 17': VISUAL_CORTEX_ALIAS,

  // Primary auditory cortex / Heschl / A1 -> Heschl's Gyrus
  'auditory cortex': AUDITORY_CORTEX_ALIAS,
  'primary auditory': AUDITORY_CORTEX_ALIAS,
  'primary auditory cortex': AUDITORY_CORTEX_ALIAS,
  heschl: AUDITORY_CORTEX_ALIAS,
  heschls: AUDITORY_CORTEX_ALIAS,
  'heschl gyrus': AUDITORY_CORTEX_ALIAS,
  'heschls gyrus': AUDITORY_CORTEX_ALIAS,
  a1: AUDITORY_CORTEX_ALIAS,
  'a1 cortex': AUDITORY_CORTEX_ALIAS,
  'ba 41': AUDITORY_CORTEX_ALIAS,
  'ba 42': AUDITORY_CORTEX_ALIAS,
  'ba 41 42': AUDITORY_CORTEX_ALIAS,

  // SMA / Supplementary motor -> Juxtapositional Lobule Cortex
  sma: SMA_ALIAS,
  'supplementary motor': SMA_ALIAS,
  'supplementary motor area': SMA_ALIAS,
  'supplementary motor cortex': SMA_ALIAS,
  'juxtapositional lobule': SMA_ALIAS,
  'juxtapositional lobule cortex': SMA_ALIAS,

  // Supramarginal / BA 40 -> Supramarginal Gyrus, posterior division
  supramarginal: SUPRAMARGINAL_ALIAS,
  'supramarginal gyrus': SUPRAMARGINAL_ALIAS,
  smg: SUPRAMARGINAL_ALIAS,
  'ba 40': SUPRAMARGINAL_ALIAS,
  ba40: SUPRAMARGINAL_ALIAS,
  'brodmann 40': SUPRAMARGINAL_ALIAS,

  // Angular gyrus / BA 39 -> Angular Gyrus
  angular: ANGULAR_GYRUS_ALIAS,
  'angular gyrus': ANGULAR_GYRUS_ALIAS,
  'ba 39': ANGULAR_GYRUS_ALIAS,
  ba39: ANGULAR_GYRUS_ALIAS,
  'brodmann 39': ANGULAR_GYRUS_ALIAS,
};

/**
 * Curated Frontal Eye Field (BA 8) alias cores, strictly gated to
 * coordSpace === 'mni152'.
 */
const FEF_ALIAS_CORES = new Set([
  'fef',
  'frontal eye field',
  'frontal eye fields',
  'ba 8',
  'ba8',
  'brodmann 8',
]);

/**
 * Light anatomical token expansions used when matching queries against
 * dynamically indexed mask labels (works across MNI and native masks).
 */
const QUERY_TOKEN_SYNONYMS: Record<string, string[]> = {
  aca: ['aca', 'anterior', 'a1a2', 'a1', 'a2'],
  mca: ['mca', 'middle', 'm1', 'm2'],
  pca: ['pca', 'posterior', 'p1p2', 'p1', 'p2'],
  ica: ['ica', 'carotid'],
  ba: ['ba', 'basilar'],
  basilar: ['basilar', 'ba'],
  acom: ['acom', 'acomm'],
  acomm: ['acom', 'acomm'],
  pcom: ['pcom', 'pcomm'],
  pcomm: ['pcom', 'pcomm'],
  vert: ['va', 'vertebral'],
  va: ['va', 'vertebral'],
  a1: ['a1', 'a1a2'],
  a2: ['a2', 'a1a2'],
  p1: ['p1', 'p1p2'],
  p2: ['p2', 'p1p2'],
  // Clinical finding & lesion synonyms for native stroke/angiography targets
  infarct: ['infarct', 'infarction', 'lesion', 'core', 'ischemic'],
  infarction: ['infarction', 'infarct', 'lesion', 'core', 'ischemic'],
  ischemic: ['ischemic', 'infarct', 'lesion', 'core'],
  ischemia: ['ischemia', 'ischemic', 'infarct', 'lesion', 'core'],
  core: ['core', 'infarct', 'lesion'],
  lesion: ['lesion', 'infarct', 'core'],
  thrombus: ['thrombus', 'clot', 'lvo', 'occlusion'],
  clot: ['clot', 'thrombus', 'lvo', 'occlusion'],
  lvo: ['lvo', 'clot', 'thrombus', 'occlusion'],
  occlusion: ['occlusion', 'lvo', 'clot', 'thrombus', 'stenosis'],
  stenosis: ['stenosis', 'occlusion'],
};

/**
 * Non-identifying anatomical/clinical qualifiers that boost score when matched
 * on an indexed entry, without disqualifying a valid parent structure when absent
 * (e.g. "R M1 artery" -> "Right MCA (M1)", "lvo clot site" -> "Acute LVO Thrombus Site (CTA)").
 * Required anatomical tokens (like "caudate" in "R caudate head") must still match.
 */
const OPTIONAL_QUERY_MODIFIERS = new Set([
  'artery',
  'arteries',
  'segment',
  'branch',
  'branches',
  'vessel',
  'vessels',
  'nucleus',
  'nuclei',
  'head',
  'body',
  'tail',
  'limb',
  'area',
  'region',
  'structure',
  'territory',
  'mask',
  'site',
  'finding',
  'acute',
  'subacute',
  'chronic',
  'followup',
]);

function roundCoord(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Converts a 0-based NIfTI voxel coordinate (i, j, k) to world mm via a 4x4 affine matrix.
 */
export function voxelToMm(
  i: number,
  j: number,
  k: number,
  affine: number[][]
): MniCoord {
  const x =
    affine[0][0] * i + affine[0][1] * j + affine[0][2] * k + affine[0][3];
  const y =
    affine[1][0] * i + affine[1][1] * j + affine[1][2] * k + affine[1][3];
  const z =
    affine[2][0] * i + affine[2][1] * j + affine[2][2] * k + affine[2][3];
  return [roundCoord(x), roundCoord(y), roundCoord(z)];
}

/**
 * Returns true if two NIfTI volumes have identical 3D voxel dimensions (nx, ny, nz).
 */
export function volumesHaveMatchingDims(
  a: LabeledVolumeLike | null | undefined,
  b: LabeledVolumeLike | null | undefined
): boolean {
  const da = a?.hdr?.dims;
  const db = b?.hdr?.dims;
  if (!da || !db || da.length < 4 || db.length < 4) return false;
  return (
    Number(da[1]) === Number(db[1]) &&
    Number(da[2]) === Number(db[2]) &&
    Number(da[3]) === Number(db[3]) &&
    Number(da[1]) > 0 &&
    Number(da[2]) > 0 &&
    Number(da[3]) > 0
  );
}

/**
 * Computes an interior centroid coordinate in world mm (using the volume's own
 * NIfTI header affine) for every discrete integer label (> 0) present in the volume.
 * If a label's arithmetic centroid falls outside the label, snaps to the closest
 * interior voxel belonging to that label.
 */
export function computeLabelCentroidsMm(
  vol: LabeledVolumeLike,
  options?: { treatAsBinary?: boolean }
): Map<number, MniCoord> {
  const out = new Map<number, MniCoord>();
  const img = vol.img;
  const dims = vol.hdr?.dims;
  const affine = vol.hdr?.affine;
  if (!img || !dims || dims.length < 4 || !affine || affine.length < 3) {
    return out;
  }

  const nx = Number(dims[1]);
  const ny = Number(dims[2]);
  const nz = Number(dims[3]);
  if (nx <= 0 || ny <= 0 || nz <= 0) return out;

  const sliceSize = nx * ny;
  const total = Math.min(img.length, sliceSize * nz);
  const treatAsBinary = Boolean(options?.treatAsBinary);

  const sumsX = new Map<number, number>();
  const sumsY = new Map<number, number>();
  const sumsZ = new Map<number, number>();
  const counts = new Map<number, number>();

  for (let idx = 0; idx < total; idx++) {
    const raw = img[idx];
    if (!raw || raw <= 0) continue;
    const label = treatAsBinary ? 1 : Math.round(raw);
    if (label <= 0) continue;
    const k = Math.floor(idx / sliceSize);
    const rem = idx - k * sliceSize;
    const j = Math.floor(rem / nx);
    const i = rem - j * nx;

    sumsX.set(label, (sumsX.get(label) ?? 0) + i);
    sumsY.set(label, (sumsY.get(label) ?? 0) + j);
    sumsZ.set(label, (sumsZ.get(label) ?? 0) + k);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  const centroidVox = new Map<number, [number, number, number]>();
  const needSnap = new Set<number>();

  for (const [label, count] of counts.entries()) {
    const cx = Math.min(nx - 1, Math.max(0, Math.round(sumsX.get(label)! / count)));
    const cy = Math.min(ny - 1, Math.max(0, Math.round(sumsY.get(label)! / count)));
    const cz = Math.min(nz - 1, Math.max(0, Math.round(sumsZ.get(label)! / count)));
    centroidVox.set(label, [cx, cy, cz]);

    const cIdx = cx + cy * nx + cz * sliceSize;
    const rawAtCentroid = img[cIdx] ?? 0;
    const valAtCentroid = treatAsBinary
      ? rawAtCentroid > 0
        ? 1
        : 0
      : Math.round(rawAtCentroid);
    if (valAtCentroid !== label) {
      needSnap.add(label);
    }
  }

  if (needSnap.size > 0) {
    const bestDistSq = new Map<number, number>();
    const bestVox = new Map<number, [number, number, number]>();

    for (let idx = 0; idx < total; idx++) {
      const raw = img[idx];
      if (!raw || raw <= 0) continue;
      const label = treatAsBinary ? 1 : Math.round(raw);
      if (!needSnap.has(label)) continue;

      const k = Math.floor(idx / sliceSize);
      const rem = idx - k * sliceSize;
      const j = Math.floor(rem / nx);
      const i = rem - j * nx;
      const [cx, cy, cz] = centroidVox.get(label)!;
      const d2 = (i - cx) * (i - cx) + (j - cy) * (j - cy) + (k - cz) * (k - cz);
      const prev = bestDistSq.get(label);
      if (prev === undefined || d2 < prev) {
        bestDistSq.set(label, d2);
        bestVox.set(label, [i, j, k]);
      }
    }

    for (const [label, vox] of bestVox.entries()) {
      centroidVox.set(label, vox);
    }
  }

  for (const [label, [vx, vy, vz]] of centroidVox.entries()) {
    out.set(label, voxelToMm(vx, vy, vz, affine));
  }
  return out;
}

function normalizeRaw(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseQueryWithLaterality(raw: string): {
  normFull: string;
  hemisphere: 'L' | 'R' | null;
  core: string;
  canonicalWithSide: string;
  tokens: string[];
} {
  const normFull = normalizeRaw(raw);
  const words = normFull.split(' ').filter(Boolean);
  let hemisphere: 'L' | 'R' | null = null;
  const remaining: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const isEdge = i === 0 || i === words.length - 1;
    if (isEdge && (w === 'l' || w === 'left' || w === 'lt')) {
      hemisphere = 'L';
      continue;
    }
    if (isEdge && (w === 'r' || w === 'right' || w === 'rt')) {
      hemisphere = 'R';
      continue;
    }
    remaining.push(w);
  }

  const core = remaining.join(' ');
  const sideWord = hemisphere === 'L' ? 'left' : hemisphere === 'R' ? 'right' : '';
  const canonicalWithSide = sideWord ? `${sideWord} ${core}`.trim() : core;
  return {
    normFull,
    hemisphere,
    core,
    canonicalWithSide,
    tokens: remaining,
  };
}

function tokenMatchesEntry(qt: string, entryTokens: string[]): { matched: boolean; exact: boolean } {
  const candidates = QUERY_TOKEN_SYNONYMS[qt] ?? [qt];
  for (const cand of candidates) {
    for (const et of entryTokens) {
      if (et === cand) return { matched: true, exact: cand === qt };
      if (cand.length >= 4 && et.startsWith(cand)) {
        return { matched: true, exact: false };
      }
    }
  }
  return { matched: false, exact: false };
}

export class AtlasLookup {
  private coordSpace: CoordSpace = 'mni152';
  private dynamicEntries: IndexedAtlasEntry[] = [];
  private byCode = new Map<string, IndexedAtlasEntry>();
  private byNormName = new Map<string, IndexedAtlasEntry>();

  reset(coordSpace: CoordSpace): void {
    this.coordSpace = coordSpace;
    this.dynamicEntries = [];
    this.byCode.clear();
    this.byNormName.clear();
  }

  clear(): void {
    this.dynamicEntries = [];
    this.byCode.clear();
    this.byNormName.clear();
  }

  setCoordSpace(coordSpace: CoordSpace): void {
    this.coordSpace = coordSpace;
  }

  getCoordSpace(): CoordSpace {
    return this.coordSpace;
  }

  getDynamicEntryCount(): number {
    return this.dynamicEntries.length;
  }

  getIndexedEntries(): readonly IndexedAtlasEntry[] {
    return this.dynamicEntries;
  }

  /**
   * Builds a concise, human- and AI-readable summary of available targets on the
   * currently loaded case/sequence so failed lookups are self-describing.
   */
  getAvailableTargetsSummary(maxItems = 12): string {
    const seen = new Set<string>();
    const prioritized: string[] = [];

    // Surface case landmarks ("Snap to Target / Finding") and binary finding masks first
    const ordered = [...this.dynamicEntries].sort((a, b) => {
      const rank = (e: IndexedAtlasEntry) =>
        e.source === 'case_landmark'
          ? 0
          : e.id === 1 && e.code === e.source
            ? 1
            : 2;
      return rank(a) - rank(b);
    });

    for (const entry of ordered) {
      const display =
        entry.source === 'case_landmark' || entry.name.length <= 28
          ? entry.name
          : entry.code && !/^HO\d+$/i.test(entry.code)
            ? `${entry.code} (${entry.name.split(' (')[0]})`
            : entry.name;
      const key = display.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      prioritized.push(display);
    }

    if (this.coordSpace === 'mni152') {
      for (const vesselKey of ['L_M1', 'R_M1', 'BA', 'ACOM', 'L_ICA', 'R_ICA']) {
        if (!seen.has(vesselKey.toLowerCase())) {
          seen.add(vesselKey.toLowerCase());
          prioritized.push(vesselKey);
        }
      }
    }

    if (prioritized.length === 0) {
      return this.coordSpace === 'mni152'
        ? Object.keys(CURATED_MNI_FALLBACKS).slice(0, maxItems).join(', ')
        : 'none (no labeled masks or findings on active native sequence)';
    }

    if (prioritized.length <= maxItems) {
      return prioritized.join(', ');
    }
    const head = prioritized.slice(0, maxItems).join(', ');
    return `${head} (+${prioritized.length - maxItems} more)`;
  }

  private registerEntry(entry: IndexedAtlasEntry, extraAliases: string[] = []): void {
    this.dynamicEntries.push(entry);

    const codeKey = normalizeRaw(entry.code);
    if (codeKey && !this.byCode.has(codeKey)) {
      this.byCode.set(codeKey, entry);
    }
    const parsedCode = parseQueryWithLaterality(entry.code);
    if (parsedCode.canonicalWithSide && !this.byCode.has(parsedCode.canonicalWithSide)) {
      this.byCode.set(parsedCode.canonicalWithSide, entry);
    }
    if (entry.normName && !this.byNormName.has(entry.normName)) {
      this.byNormName.set(entry.normName, entry);
    }
    const rawNorm = normalizeRaw(entry.name);
    if (rawNorm && !this.byNormName.has(rawNorm)) {
      this.byNormName.set(rawNorm, entry);
    }
    for (const alias of extraAliases) {
      const normAlias = normalizeRaw(alias);
      if (normAlias && !this.byNormName.has(normAlias)) {
        this.byNormName.set(normAlias, entry);
      }
    }
  }

  /**
   * Indexes active-space "Snap to Target / Finding" case landmarks alongside
   * voxel-matched segmentation masks so sidebar targets and AI queries share one index.
   */
  indexLandmarks(
    landmarks: ReadonlyArray<{ label: string; mm: MniCoord; spaceId?: string }>,
    source = 'case_landmark'
  ): number {
    let added = 0;
    for (let idx = 0; idx < landmarks.length; idx++) {
      const lm = landmarks[idx];
      if (
        !lm ||
        !lm.label ||
        !Array.isArray(lm.mm) ||
        lm.mm.length < 3 ||
        !Number.isFinite(lm.mm[0]) ||
        !Number.isFinite(lm.mm[1]) ||
        !Number.isFinite(lm.mm[2])
      ) {
        continue;
      }
      const parsed = parseQueryWithLaterality(lm.label);
      const hemi: IndexedAtlasEntry['hemisphere'] = parsed.hemisphere ?? 'Bilateral';
      const strippedLabel = lm.label.replace(/\([^)]*\)/g, ' ').trim();
      const strippedParsed = parseQueryWithLaterality(strippedLabel);
      const tokens = Array.from(
        new Set([...parsed.tokens, ...strippedParsed.tokens])
      );

      const extraAliases: string[] = [];
      if (strippedParsed.normFull) extraAliases.push(strippedParsed.normFull);
      if (strippedParsed.canonicalWithSide) {
        extraAliases.push(strippedParsed.canonicalWithSide);
      }
      const lower = lm.label.toLowerCase();
      if (lower.includes('infarct') || lower.includes('lesion')) {
        extraAliases.push('infarct', 'infarct core', 'ischemic core', 'lesion');
      }
      if (lower.includes('lvo') || lower.includes('clot') || lower.includes('thrombus')) {
        extraAliases.push(
          'clot',
          'thrombus',
          'lvo',
          'lvo clot',
          'lvo clot site',
          'clot site',
          'thrombus site'
        );
      }

      const entry: IndexedAtlasEntry = {
        source,
        id: null,
        code: `landmark_${idx + 1}`,
        name: lm.label,
        hemisphere: hemi,
        mm: [roundCoord(lm.mm[0]), roundCoord(lm.mm[1]), roundCoord(lm.mm[2])],
        normName: parsed.canonicalWithSide || parsed.normFull,
        tokens,
        codeTokens: [],
      };
      this.registerEntry(entry, extraAliases);
      added++;
    }
    return added;
  }

  /**
   * Indexes all discrete labels (or a single binary mask target) from a loaded
   * NIfTI volume into the active case's lookup table using the volume's own affine.
   */
  indexVolume(
    source: string,
    vol: LabeledVolumeLike,
    labels: AtlasLabel[],
    options?: { treatAsBinary?: boolean }
  ): number {
    const centroids = computeLabelCentroidsMm(vol, options);
    let added = 0;

    for (const lbl of labels) {
      const mm = centroids.get(lbl.id);
      if (!mm) continue;
      const parsed = parseQueryWithLaterality(lbl.name);
      const parsedCode = parseQueryWithLaterality(lbl.code);
      const hemi =
        lbl.hemisphere ??
        parsed.hemisphere ??
        parsedCode.hemisphere ??
        (options?.treatAsBinary ? 'Bilateral' : 'Midline');
      const combinedTokens = Array.from(
        new Set([...parsed.tokens, ...parsedCode.tokens])
      );
      const extraAliases: string[] = [];
      if (options?.treatAsBinary) {
        const lower = `${lbl.code} ${lbl.name}`.toLowerCase();
        if (lower.includes('infarct') || lower.includes('lesion')) {
          extraAliases.push('infarct', 'infarct core', 'ischemic core', 'lesion');
        }
        if (lower.includes('lvo') || lower.includes('clot') || lower.includes('thrombus')) {
          extraAliases.push(
            'clot',
            'thrombus',
            'lvo',
            'lvo clot',
            'lvo clot site',
            'clot site',
            'thrombus site'
          );
        }
      }
      const entry: IndexedAtlasEntry = {
        source,
        id: lbl.id,
        code: lbl.code,
        name: lbl.name,
        hemisphere: hemi,
        mm,
        normName: parsed.canonicalWithSide || parsed.normFull,
        tokens: combinedTokens,
        codeTokens: parsedCode.tokens,
      };
      this.registerEntry(entry, extraAliases);
      added++;
    }
    return added;
  }

  /**
   * Resolves a human or AI anatomy/vessel query to a coordinate in the active
   * volume's true space, returning a structured result with a clear failure reason
   * when no match exists. Curated MNI152 fallbacks are strictly gated to
   * coordSpace === 'mni152'.
   */
  resolveTarget(query: string): TargetLookupResult {
    if (!query || typeof query !== 'string') {
      return { ok: false, coords: null, reason: 'Empty target query' };
    }
    const trimmed = query.trim();
    if (!trimmed) {
      return { ok: false, coords: null, reason: 'Empty target query' };
    }

    const isMni = this.coordSpace === 'mni152';
    const upperKey = trimmed.toUpperCase().replace(/[\s-]+/g, '_');
    const parsed = parseQueryWithLaterality(trimmed);

    // 1. On MNI152 only: direct Circle of Willis vessel keys & vessel shorthand aliases
    if (isMni) {
      const isDynamicDeepKey =
        upperKey.endsWith('_THALAMUS') ||
        upperKey.endsWith('_CAUDATE') ||
        upperKey.endsWith('_PUTAMEN') ||
        upperKey.endsWith('_PALLIDUM') ||
        upperKey.endsWith('_HIPPOCAMPUS') ||
        upperKey.endsWith('_AMYGDALA') ||
        upperKey === 'BRAINSTEM' ||
        upperKey === 'BROCA' ||
        upperKey === 'WERNICKE';

      if (!isDynamicDeepKey && CURATED_MNI_FALLBACKS[upperKey]) {
        return {
          ok: true,
          coords: [...CURATED_MNI_FALLBACKS[upperKey]],
          matchedName: upperKey,
          source: 'mni_curated_fallback',
        };
      }

      const vesselAliasKey =
        VESSEL_ALIAS_TO_KEY[parsed.normFull] ??
        VESSEL_ALIAS_TO_KEY[parsed.canonicalWithSide];
      if (vesselAliasKey && CURATED_MNI_FALLBACKS[vesselAliasKey]) {
        return {
          ok: true,
          coords: [...CURATED_MNI_FALLBACKS[vesselAliasKey]],
          matchedName: vesselAliasKey,
          source: 'mni_curated_fallback',
        };
      }
    }

    // 2. Exact dynamic index code match (e.g. "HO098", "MCAFL", "R-M1", "BA", "Acom")
    const byCodeHit =
      this.byCode.get(parsed.normFull) ??
      this.byCode.get(parsed.canonicalWithSide);
    if (byCodeHit) {
      return {
        ok: true,
        coords: [...byCodeHit.mm],
        matchedName: byCodeHit.name,
        source: byCodeHit.source,
      };
    }

    // 3. Exact dynamic index label name match (e.g. "L thalamus" -> "Left Thalamus")
    const exactDynamic =
      this.byNormName.get(parsed.canonicalWithSide) ??
      this.byNormName.get(parsed.normFull);
    if (exactDynamic) {
      return {
        ok: true,
        coords: [...exactDynamic.mm],
        matchedName: exactDynamic.name,
        source: exactDynamic.source,
      };
    }

    // 3.5. On MNI152 only: curated neuroanatomy/eponym/Brodmann aliases for
    // exact Harvard-Oxford gyrus divisions and FEF (BA 8) coordinates
    if (isMni) {
      if (FEF_ALIAS_CORES.has(parsed.core)) {
        const fefKey = parsed.hemisphere === 'R' ? 'R_FEF' : 'L_FEF';
        return {
          ok: true,
          coords: [...CURATED_MNI_FALLBACKS[fefKey]],
          matchedName: fefKey,
          source: 'mni_curated_fallback',
        };
      }

      const hoAlias = HARVARD_OXFORD_CLINICAL_ALIASES[parsed.core];
      if (hoAlias) {
        const side = parsed.hemisphere ?? hoAlias.defaultHemisphere ?? 'L';
        const sideWord = side === 'R' ? 'right' : 'left';
        for (const targetCore of hoAlias.targets) {
          const exactKey = `${sideWord} ${targetCore}`;
          const hit =
            this.byNormName.get(exactKey) ??
            this.dynamicEntries.find(
              (e) => e.hemisphere === side && e.normName.startsWith(exactKey)
            );
          if (hit) {
            return {
              ok: true,
              coords: [...hit.mm],
              matchedName: hit.name,
              source: hit.source,
            };
          }
        }
      }
    }

    // 4. Fuzzy token-subset match across dynamic entries of the active case
    if (parsed.tokens.length > 0 && this.dynamicEntries.length > 0) {
      const requiredTokens = parsed.tokens.filter(
        (t) => !OPTIONAL_QUERY_MODIFIERS.has(t)
      );
      const effectiveRequired =
        requiredTokens.length > 0 ? requiredTokens : parsed.tokens;
      const optionalTokens =
        requiredTokens.length > 0
          ? parsed.tokens.filter((t) => OPTIONAL_QUERY_MODIFIERS.has(t))
          : [];

      let bestEntry: IndexedAtlasEntry | null = null;
      let bestScore = -1;

      for (const entry of this.dynamicEntries) {
        if (
          parsed.hemisphere &&
          entry.hemisphere !== parsed.hemisphere &&
          entry.hemisphere !== 'Midline' &&
          entry.hemisphere !== 'Bilateral'
        ) {
          continue;
        }

        let matchedRequired = 0;
        let exactTokenMatches = 0;
        for (const qt of effectiveRequired) {
          const m = tokenMatchesEntry(qt, entry.tokens);
          if (m.matched) {
            matchedRequired++;
            if (m.exact) exactTokenMatches++;
          }
        }

        if (matchedRequired !== effectiveRequired.length) continue;

        let optionalBonus = 0;
        for (const ot of optionalTokens) {
          const m = tokenMatchesEntry(ot, entry.tokens);
          if (m.matched) {
            optionalBonus += m.exact ? 6 : 3;
          }
        }

        const extraTokens = Math.max(
          0,
          entry.tokens.length - (effectiveRequired.length + optionalTokens.length)
        );
        const sourceBonus =
          entry.source === 'case_landmark'
            ? 4
            : entry.source === 'harvard_oxford'
              ? 3
              : entry.source === 'arterial_sub'
                ? 2
                : 1;
        const hemiBonus =
          parsed.hemisphere && entry.hemisphere === parsed.hemisphere ? 5 : 0;
        const score =
          exactTokenMatches * 10 +
          optionalBonus +
          sourceBonus +
          hemiBonus -
          extraTokens * 2;

        if (score > bestScore) {
          bestScore = score;
          bestEntry = entry;
        }
      }

      if (bestEntry) {
        return {
          ok: true,
          coords: [...bestEntry.mm],
          matchedName: bestEntry.name,
          source: bestEntry.source,
        };
      }
    }

    // 5. On MNI152 only: deep-nuclei / landmark fallback table (e.g. internal capsule)
    if (isMni) {
      if (CURATED_MNI_FALLBACKS[upperKey]) {
        return {
          ok: true,
          coords: [...CURATED_MNI_FALLBACKS[upperKey]],
          matchedName: upperKey,
          source: 'mni_curated_fallback',
        };
      }
      const deepKey =
        DEEP_ALIAS_TO_FALLBACK[parsed.canonicalWithSide] ??
        DEEP_ALIAS_TO_FALLBACK[parsed.normFull];
      if (deepKey && CURATED_MNI_FALLBACKS[deepKey]) {
        return {
          ok: true,
          coords: [...CURATED_MNI_FALLBACKS[deepKey]],
          matchedName: deepKey,
          source: 'mni_curated_fallback',
        };
      }
    }

    const availableSummary = this.getAvailableTargetsSummary();
    return {
      ok: false,
      coords: null,
      reason: `Target "${trimmed}" not indexed on this case; available: ${availableSummary}`,
    };
  }

  /**
   * Resolves a target query to [x, y, z] in the active space, or null if not found.
   */
  lookupTarget(query: string): MniCoord | null {
    const res = this.resolveTarget(query);
    return res.ok ? res.coords : null;
  }
}

export const atlasLookup = new AtlasLookup();

export function lookupTarget(query: string): MniCoord | null {
  return atlasLookup.lookupTarget(query);
}

export function resolveTarget(query: string): TargetLookupResult {
  return atlasLookup.resolveTarget(query);
}
