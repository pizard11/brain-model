import type { AtlasMetadata, PearlsFile } from '../types';

export const DATA_PATHS = {
  baseT1: '/data/MNI152_T1_1mm_brain.nii.gz',
  harvardOxford: '/data/HarvardOxford_maxprob_182.nii.gz',
  arterialMajor: '/data/ArterialAtlas_level2_182.nii.gz',
  arterialSub: '/data/ArterialAtlas_182.nii.gz',
  borderZone: '/data/BorderZone_182.nii.gz',
  vascularSlot: '/data/vascular/circle_of_willis_mni152.nii.gz',
  // v3 ready placeholder hooks
  deepNucleiSlot: '/data/v3/harvard_oxford_subcortical_182.nii.gz',
  wmTractsSlot: '/data/v3/jhu_icbm_dti_81_182.nii.gz',
  atlasesMeta: '/data/atlases.json',
  pearls: '/data/pearls.json',
} as const;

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

export async function probeVascularOverlay(): Promise<boolean> {
  return probeNiftiSlot(DATA_PATHS.vascularSlot);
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
