import type { AtlasLabel } from '../types';

export type MniCoord = [number, number, number];

export interface LabeledVolumeLike {
  img?: ArrayLike<number> | null;
  hdr?: {
    dims?: ArrayLike<number>;
    affine?: number[][];
  } | null;
}

export interface IndexedAtlasEntry {
  source: 'harvard_oxford' | 'arterial_major' | 'arterial_sub' | 'fallback';
  id: number | null;
  code: string;
  name: string;
  hemisphere: 'L' | 'R' | 'Midline' | 'Bilateral';
  mm: MniCoord;
  normName: string;
  tokens: string[];
}

/**
 * Curated MNI152 (RAS, mm) coordinates for key Circle of Willis vessel segments
 * not isolated by discrete parenchymal label IDs, plus major deep-structure
 * fallbacks when labeled atlas volumes are not yet loaded.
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
};

/**
 * Common vessel and clinical shorthand aliases mapped to canonical fallback keys.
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

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Converts a 0-based NIfTI voxel coordinate (i, j, k) to world MNI mm via a 4x4 affine matrix.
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
  return [round1(x), round1(y), round1(z)];
}

/**
 * Computes an interior centroid coordinate in MNI mm for every discrete integer
 * label (> 0) present in a NIfTI volume. If a label's arithmetic centroid falls
 * outside the label (e.g. curved cortical ribbon or ventricle), snaps to the
 * closest interior voxel belonging to that label.
 */
export function computeLabelCentroidsMm(
  vol: LabeledVolumeLike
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

  // Determine max label ID to use fast typed accumulators for typical atlases (<= 4096)
  const sumsX = new Map<number, number>();
  const sumsY = new Map<number, number>();
  const sumsZ = new Map<number, number>();
  const counts = new Map<number, number>();

  for (let idx = 0; idx < total; idx++) {
    const raw = img[idx];
    if (!raw || raw <= 0) continue;
    const label = Math.round(raw);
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

  // Check if each label's rounded centroid is already an interior voxel
  const centroidVox = new Map<number, [number, number, number]>();
  const needSnap = new Set<number>();

  for (const [label, count] of counts.entries()) {
    const cx = Math.min(nx - 1, Math.max(0, Math.round(sumsX.get(label)! / count)));
    const cy = Math.min(ny - 1, Math.max(0, Math.round(sumsY.get(label)! / count)));
    const cz = Math.min(nz - 1, Math.max(0, Math.round(sumsZ.get(label)! / count)));
    centroidVox.set(label, [cx, cy, cz]);

    const cIdx = cx + cy * nx + cz * sliceSize;
    const valAtCentroid = Math.round(img[cIdx] ?? 0);
    if (valAtCentroid !== label) {
      needSnap.add(label);
    }
  }

  // Pass 2 (only if any label's centroid fell outside the label): snap to closest interior voxel
  if (needSnap.size > 0) {
    const bestDistSq = new Map<number, number>();
    const bestVox = new Map<number, [number, number, number]>();

    for (let idx = 0; idx < total; idx++) {
      const raw = img[idx];
      if (!raw || raw <= 0) continue;
      const label = Math.round(raw);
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

export class AtlasLookup {
  private dynamicEntries: IndexedAtlasEntry[] = [];
  private byCode = new Map<string, IndexedAtlasEntry>();
  private byNormName = new Map<string, IndexedAtlasEntry>();

  clear(): void {
    this.dynamicEntries = [];
    this.byCode.clear();
    this.byNormName.clear();
  }

  getDynamicEntryCount(): number {
    return this.dynamicEntries.length;
  }

  /**
   * Indexes all discrete labels from a loaded NIfTI atlas volume into the lookup table.
   */
  indexVolume(
    source: 'harvard_oxford' | 'arterial_major' | 'arterial_sub',
    vol: LabeledVolumeLike,
    labels: AtlasLabel[]
  ): number {
    const centroids = computeLabelCentroidsMm(vol);
    let added = 0;

    for (const lbl of labels) {
      const mm = centroids.get(lbl.id);
      if (!mm) continue;
      const parsed = parseQueryWithLaterality(lbl.name);
      const hemi =
        lbl.hemisphere ??
        (parsed.hemisphere ?? 'Midline');
      const entry: IndexedAtlasEntry = {
        source,
        id: lbl.id,
        code: lbl.code,
        name: lbl.name,
        hemisphere: hemi,
        mm,
        normName: parsed.canonicalWithSide || parsed.normFull,
        tokens: parsed.tokens,
      };
      this.dynamicEntries.push(entry);

      const codeKey = normalizeRaw(lbl.code);
      if (codeKey && !this.byCode.has(codeKey)) {
        this.byCode.set(codeKey, entry);
      }
      if (entry.normName && !this.byNormName.has(entry.normName)) {
        this.byNormName.set(entry.normName, entry);
      }
      const rawNorm = normalizeRaw(lbl.name);
      if (rawNorm && !this.byNormName.has(rawNorm)) {
        this.byNormName.set(rawNorm, entry);
      }
      added++;
    }
    return added;
  }

  /**
   * Resolves a human or AI anatomy/vessel query to an MNI152 [x, y, z] coordinate.
   */
  lookupTarget(query: string): MniCoord | null {
    if (!query || typeof query !== 'string') return null;
    const trimmed = query.trim();
    if (!trimmed) return null;

    // 1. Direct uppercase key in curated vessel/fallback table (e.g., "R_M1", "ACom", "BA")
    const upperKey = trimmed.toUpperCase().replace(/[\s-]+/g, '_');
    const isDynamicDeepKey =
      upperKey.endsWith('_THALAMUS') ||
      upperKey.endsWith('_CAUDATE') ||
      upperKey.endsWith('_PUTAMEN') ||
      upperKey.endsWith('_PALLIDUM') ||
      upperKey.endsWith('_HIPPOCAMPUS') ||
      upperKey.endsWith('_AMYGDALA') ||
      upperKey === 'BRAINSTEM';

    if (!isDynamicDeepKey && CURATED_MNI_FALLBACKS[upperKey]) {
      return [...CURATED_MNI_FALLBACKS[upperKey]];
    }

    const parsed = parseQueryWithLaterality(trimmed);

    // 2. Vessel shorthand aliases (e.g., "R ACA" -> R_A2, "L MCA" -> L_M1, "basilar" -> BA)
    const vesselAliasKey =
      VESSEL_ALIAS_TO_KEY[parsed.normFull] ??
      VESSEL_ALIAS_TO_KEY[parsed.canonicalWithSide];
    if (vesselAliasKey && CURATED_MNI_FALLBACKS[vesselAliasKey]) {
      return [...CURATED_MNI_FALLBACKS[vesselAliasKey]];
    }

    // 3. Exact dynamic atlas code match (e.g. "HO098", "MCAFL", "PCTPL")
    const byCodeHit = this.byCode.get(parsed.normFull);
    if (byCodeHit) {
      return [...byCodeHit.mm];
    }

    // 4. Exact dynamic atlas label match (e.g. "L thalamus" -> "Left Thalamus")
    const exactDynamic =
      this.byNormName.get(parsed.canonicalWithSide) ??
      this.byNormName.get(parsed.normFull);
    if (exactDynamic) {
      return [...exactDynamic.mm];
    }

    // 5. Fuzzy token-subset match across dynamic atlas entries
    if (parsed.tokens.length > 0 && this.dynamicEntries.length > 0) {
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

        // Every query token must match (exact or prefix) at least one entry token
        let matchedTokens = 0;
        let exactTokenMatches = 0;
        for (const qt of parsed.tokens) {
          let found = false;
          for (const et of entry.tokens) {
            if (et === qt) {
              found = true;
              exactTokenMatches++;
              break;
            }
            if (qt.length >= 4 && et.startsWith(qt)) {
              found = true;
              break;
            }
          }
          if (found) matchedTokens++;
        }

        if (matchedTokens !== parsed.tokens.length) continue;

        // Score: prefer exact token matches, tighter token count, and Harvard-Oxford / arterial_sub
        const extraTokens = Math.max(0, entry.tokens.length - parsed.tokens.length);
        const sourceBonus =
          entry.source === 'harvard_oxford'
            ? 3
            : entry.source === 'arterial_sub'
              ? 2
              : 1;
        const hemiBonus =
          parsed.hemisphere && entry.hemisphere === parsed.hemisphere ? 5 : 0;
        const score =
          exactTokenMatches * 10 + sourceBonus + hemiBonus - extraTokens * 2;

        if (score > bestScore) {
          bestScore = score;
          bestEntry = entry;
        }
      }

      if (bestEntry) {
        return [...bestEntry.mm];
      }
    }

    // 6. Deep-nuclei / landmark fallback table (e.g., internal capsule, or before volumes load)
    if (CURATED_MNI_FALLBACKS[upperKey]) {
      return [...CURATED_MNI_FALLBACKS[upperKey]];
    }
    const deepKey =
      DEEP_ALIAS_TO_FALLBACK[parsed.canonicalWithSide] ??
      DEEP_ALIAS_TO_FALLBACK[parsed.normFull];
    if (deepKey && CURATED_MNI_FALLBACKS[deepKey]) {
      return [...CURATED_MNI_FALLBACKS[deepKey]];
    }

    return null;
  }
}

export const atlasLookup = new AtlasLookup();

export function lookupTarget(query: string): MniCoord | null {
  return atlasLookup.lookupTarget(query);
}
