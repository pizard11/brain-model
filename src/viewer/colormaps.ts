import type { AtlasLabel } from '../types';

export interface NiiVueColorMap {
  R: number[];
  G: number[];
  B: number[];
  A: number[];
  I: number[];
  labels: string[];
}

/**
 * Builds a NiiVue-compatible discrete label ColorMap for NVImage.setColormapLabel().
 * Uses explicit integer indices 0..maxIndex; index 0 is always fully transparent.
 */
export function buildLabelLUT(labels: AtlasLabel[], maxIndex: number): NiiVueColorMap {
  const R = new Array<number>(maxIndex + 1).fill(0);
  const G = new Array<number>(maxIndex + 1).fill(0);
  const B = new Array<number>(maxIndex + 1).fill(0);
  const A = new Array<number>(maxIndex + 1).fill(0);
  const I = new Array<number>(maxIndex + 1);
  const names = new Array<string>(maxIndex + 1).fill('');

  for (let i = 0; i <= maxIndex; i++) {
    I[i] = i;
  }
  names[0] = 'Background';

  for (const lbl of labels) {
    if (lbl.id <= 0 || lbl.id > maxIndex) continue;
    R[lbl.id] = lbl.color[0];
    G[lbl.id] = lbl.color[1];
    B[lbl.id] = lbl.color[2];
    A[lbl.id] = 255;
    names[lbl.id] = lbl.name;
  }

  return { R, G, B, A, I, labels: names };
}

/**
 * Builds the 4-entry composite simulation LUT for the single active simulation
 * overlay volume (avoids NiiVue 0.57 multi-atlas fragOrientShaderAtlas overwrite):
 *   0 = Transparent (perfused / normal)
 *   1 = Crimson (infarcted territory)
 *   2 = Amber (at-risk / collateral-dependent)
 *   3 = Gold (watershed / border zone)
 */
export function buildCompositeSimLUT(): NiiVueColorMap {
  return {
    I: [0, 1, 2, 3],
    R: [0, 239, 245, 250],
    G: [0, 38, 158, 204],
    B: [0, 66, 11, 21],
    A: [0, 255, 220, 250],
    labels: [
      'Perfused',
      'Infarcted Core',
      'At-Risk / Collateral-Dependent',
      'Watershed / Border Zone',
    ],
  };
}
