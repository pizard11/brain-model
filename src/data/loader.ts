import type {
  AtlasLabel,
  AtlasMetadata,
  CaseEntry,
  CasesManifest,
  PearlsFile,
  TopBrainLabelFile,
} from '../types';

export const DATA_PATHS = {
  casesManifest: '/data/cases/cases.json',
  topBrainLabels: '/data/cases/topbrain_tb56_labels.json',
  baseT1: '/data/MNI152_T1_1mm_brain.nii.gz',
  baseCT: '/data/MNI152_CT_182.nii.gz',
  harvardOxford: '/data/HarvardOxford_maxprob_182.nii.gz',
  arterialMajor: '/data/ArterialAtlas_level2_182.nii.gz',
  arterialSub: '/data/ArterialAtlas_182.nii.gz',
  borderZone: '/data/BorderZone_182.nii.gz',
  vascularMra: '/data/vascular/MNI152_Vascular_MRA_182.nii.gz',
  vascularSlot: '/data/vascular/circle_of_willis_mni152.nii.gz',
  ctaSlot: '/data/vascular/cta_mni152.nii.gz',
  // v3 ready placeholder hooks
  deepNucleiSlot: '/data/v3/harvard_oxford_subcortical_182.nii.gz',
  wmTractsSlot: '/data/v3/jhu_icbm_dti_81_182.nii.gz',
  atlasesMeta: '/data/atlases.json',
  pearls: '/data/pearls.json',
} as const;

export interface OptionalVolumesProbe {
  ctAvailable: boolean;
  vascularUrl: string | null;
  vascularSourceLabel: string;
  vascularFilename: string;
  ctaAvailable: boolean;
}

export async function loadCasesManifest(): Promise<CasesManifest> {
  const res = await fetch(DATA_PATHS.casesManifest);
  if (!res.ok) {
    throw new Error(`Failed to load ${DATA_PATHS.casesManifest} (HTTP ${res.status})`);
  }
  return (await res.json()) as CasesManifest;
}

export async function loadTopBrainLabels(): Promise<AtlasLabel[]> {
  try {
    const res = await fetch(DATA_PATHS.topBrainLabels);
    if (!res.ok) return [];
    const data = (await res.json()) as TopBrainLabelFile;
    return Array.isArray(data.labels) ? data.labels : [];
  } catch {
    return [];
  }
}

export async function loadAtlasMetadata(): Promise<AtlasMetadata> {
  const res = await fetch(DATA_PATHS.atlasesMeta);
  if (!res.ok) {
    throw new Error(`Failed to load ${DATA_PATHS.atlasesMeta} (HTTP ${res.status})`);
  }
  return (await res.json()) as AtlasMetadata;
}

export async function loadPearls(): Promise<PearlsFile> {
  const res = await fetch(DATA_PATHS.pearls);
  if (!res.ok) {
    throw new Error(`Failed to load ${DATA_PATHS.pearls} (HTTP ${res.status})`);
  }
  return (await res.json()) as PearlsFile;
}

/**
 * Probes an optional drop-in NIfTI file slot without treating Vite's SPA HTML
 * fallback as a valid volume.
 */
export async function probeNiftiSlot(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return false;
    const len = Number(res.headers.get('content-length') ?? '0');
    return len > 352; // Minimum NIfTI-1 header size
  } catch {
    return false;
  }
}

/**
 * Lightweight HEAD check on each case's default sequence so the Case-Picker
 * landing page can show local NIfTI readiness without downloading any volumes.
 */
export async function probeCasesReadiness(
  cases: CaseEntry[]
): Promise<Record<string, boolean>> {
  const entries = await Promise.all(
    cases.map(async (c) => {
      if (c.isMniReference) return [c.id, true] as const;
      const defaultSeq = c.sequences[c.defaultModality];
      if (!defaultSeq) return [c.id, false] as const;
      const ok = await probeNiftiSlot(defaultSeq.url);
      return [c.id, ok] as const;
    })
  );
  return Object.fromEntries(entries);
}

export async function probeOptionalVolumes(): Promise<OptionalVolumesProbe> {
  const [ctAvailable, mraAvailable, cowSlotAvailable, ctaAvailable] =
    await Promise.all([
      probeNiftiSlot(DATA_PATHS.baseCT),
      probeNiftiSlot(DATA_PATHS.vascularMra),
      probeNiftiSlot(DATA_PATHS.vascularSlot),
      probeNiftiSlot(DATA_PATHS.ctaSlot),
    ]);

  let vascularUrl: string | null = null;
  let vascularSourceLabel = 'Drop-in slot';
  let vascularFilename = 'MNI152_Vascular_MRA_182.nii.gz';

  if (mraAvailable) {
    vascularUrl = DATA_PATHS.vascularMra;
    vascularSourceLabel = 'Mouches 2019';
    vascularFilename = 'MNI152_Vascular_MRA_182.nii.gz';
  } else if (cowSlotAvailable) {
    vascularUrl = DATA_PATHS.vascularSlot;
    vascularSourceLabel = 'Loaded';
    vascularFilename = 'circle_of_willis_mni152.nii.gz';
  }

  return {
    ctAvailable,
    vascularUrl,
    vascularSourceLabel,
    vascularFilename,
    ctaAvailable,
  };
}

/** v3 placeholder hooks: check if optional deep nuclei / WM tract volumes exist. */
export async function probeV3Slots(): Promise<{
  deepNucleiAvailable: boolean;
  wmTractsAvailable: boolean;
}> {
  const [deepNucleiAvailable, wmTractsAvailable] = await Promise.all([
    probeNiftiSlot(DATA_PATHS.deepNucleiSlot),
    probeNiftiSlot(DATA_PATHS.wmTractsSlot),
  ]);
  return { deepNucleiAvailable, wmTractsAvailable };
}
