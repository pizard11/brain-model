import type { AtlasLabel } from '../types';

export interface NiiVueColorMap {
  R: number[];
  G: number[];
  B: number[];
  A: number[];
  I: number[];
  labels?: string[];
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
 * Builds the 3-entry discrete LUT for the Clot Dropper simulation overlay:
 *   0 = Transparent (perfused / normal)
 *   1 = Crimson (infarcted core)
 *   2 = Amber (at-risk / collateral-dependent)
 */
export function buildCompositeSimLUT(): NiiVueColorMap {
  return {
    I: [0, 1, 2],
    R: [0, 239, 245],
    G: [0, 38, 158],
    B: [0, 66, 11],
    A: [0, 255, 220],
    labels: [
      'Perfused',
      'Infarcted Core',
      'At-Risk / Collateral-Dependent',
    ],
  };
}

/**
 * Continuous colormap for BorderZone_182.nii.gz rendered via fragOrientShader
 * (intent_code = 0, cal_min = 0.5, cal_max = 8.0, ZERO_TO_MAX_TRANSPARENT_BELOW_MIN)
 * so watershed border zones alpha-composite cleanly over discrete territories & Clot Dropper.
 */
export function buildWatershedColormap(): NiiVueColorMap {
  return {
    R: [0, 250, 250, 249, 249, 236, 236, 45, 45],
    G: [0, 204, 204, 115, 115, 72, 72, 212, 212],
    B: [0, 21, 21, 22, 22, 153, 153, 191, 191],
    A: [0, 245, 245, 245, 245, 245, 245, 245, 245],
    I: [0, 32, 64, 96, 128, 160, 192, 224, 255],
  };
}

/**
 * Continuous glowing arterial tree colormap for MNI152_Vascular_MRA_182.nii.gz
 * (intent_code = 0, ZERO_TO_MAX_TRANSPARENT_BELOW_MIN).
 */
export function buildVascularColormap(): NiiVueColorMap {
  return {
    R: [0, 185, 239, 251, 254, 255],
    G: [0, 28, 68, 146, 215, 248],
    B: [0, 28, 68, 60, 102, 210],
    A: [0, 160, 225, 248, 255, 255],
    I: [0, 35, 95, 165, 220, 255],
  };
}

/**
 * Continuous single-hue colormap for binary native masks (e.g., ISLES'24 Infarct Core
 * and Acute LVO Clot Site) rendered with intent_code = 0 + ZERO_TO_MAX_TRANSPARENT_BELOW_MIN
 * so multiple native masks alpha-composite cleanly on top of discrete CoW/TB56 vessel labels.
 */
export function buildSolidMaskColormap(rgb: [number, number, number]): NiiVueColorMap {
  const [r, g, b] = rgb;
  return {
    R: [0, r, r],
    G: [0, g, g],
    B: [0, b, b],
    A: [0, 245, 255],
    I: [0, 64, 255],
  };
}
