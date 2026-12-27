import type { BaseModality, SequenceKey, WindowLevelPreset } from '../types';

export type WindowLevelUnits =
  | 'HU'
  | 'intensity'
  | 'mm²/s'
  | '10⁻³ mm²/s'
  | '10⁻⁶ mm²/s';

export interface BridgeWindowPreset {
  id: string;
  label: string;
  wl: number;
  ww: number;
}

export interface BridgeWindowLevelState {
  wl: number;
  ww: number;
  units: WindowLevelUnits;
  dataRange: [number, number];
  preset?: string;
}

export type WlConversionResult =
  | { ok: true; calMin: number; calMax: number }
  | { ok: false; reason: string };

export type WindowPresetResolutionResult =
  | { ok: true; preset: WindowLevelPreset }
  | { ok: false; reason: string };

const CT_HU_ONLY_PRESET_SLUGS = new Set([
  'ct_brain',
  'ct_stroke',
  'ct_subdural',
  'ct_bone',
  'cta_angio',
  'cta_mip',
  'ncct',
  'cta',
  'subdural',
  'bone',
  'ct_angio',
  'angio_hu',
]);

/**
 * Returns true if a requested preset identifier specifically refers to a CT / CTA
 * Hounsfield-Unit window preset (e.g. `ct_brain`, `ct_bone`, `cta_angio`).
 */
export function isCtHuOnlyPreset(rawPreset: unknown): boolean {
  if (typeof rawPreset !== 'string') return false;
  const slug = rawPreset
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!slug) return false;
  if (CT_HU_ONLY_PRESET_SLUGS.has(slug)) return true;
  return slug.startsWith('ct_') || slug.startsWith('cta_');
}

export function roundWlNumber(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const abs = Math.abs(n);
  if (abs === 0) return 0;
  if (abs < 0.05) return Number(n.toPrecision(4));
  return Math.round(n * 1000) / 1000;
}

/**
 * Converts radiology Window Level (center) and Window Width into NiiVue [cal_min, cal_max].
 * Rejects non-finite numbers and non-positive window width (ww <= 0).
 */
export function wlWwToCalRange(wl: unknown, ww: unknown): WlConversionResult {
  if (typeof wl !== 'number' || !Number.isFinite(wl)) {
    return {
      ok: false,
      reason: 'Window level (wl) must be a finite number',
    };
  }
  if (typeof ww !== 'number' || !Number.isFinite(ww) || ww <= 0) {
    return {
      ok: false,
      reason: 'Window width (ww) must be a finite number greater than 0',
    };
  }
  return {
    ok: true,
    calMin: wl - ww / 2,
    calMax: wl + ww / 2,
  };
}

/**
 * Converts NiiVue [cal_min, cal_max] into radiology { wl, ww }.
 */
export function calRangeToWlWw(
  calMin: number,
  calMax: number
): { wl: number; ww: number } {
  const ww = Math.max(0, calMax - calMin);
  const wl = 0.5 * (calMin + calMax);
  return {
    wl: roundWlNumber(wl),
    ww: calMax > calMin ? Math.max(1e-7, roundWlNumber(ww)) : 0,
  };
}

export function presetToBridgeWindowPreset(
  preset: WindowLevelPreset
): BridgeWindowPreset {
  const { wl, ww } = calRangeToWlWw(preset.calMin, preset.calMax);
  return {
    id: preset.id,
    label: preset.label,
    wl,
    ww,
  };
}

/**
 * Case-insensitive preset lookup against the active volume's existing W/L presets.
 */
export function matchWindowPreset(
  rawPreset: unknown,
  presets: WindowLevelPreset[]
): WindowLevelPreset | null {
  if (typeof rawPreset !== 'string' || presets.length === 0) return null;
  const trimmed = rawPreset.trim().toLowerCase();
  if (!trimmed) return null;
  const normSlug = trimmed.replace(/[\s-]+/g, '_');
  const normSpace = normSlug.replace(/_/g, ' ');

  // 1. Exact match on id or label
  for (const p of presets) {
    const idL = p.id.toLowerCase();
    const lblL = p.label.toLowerCase();
    const lblSlug = lblL.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (
      trimmed === idL ||
      normSlug === idL ||
      trimmed === lblL ||
      normSlug === lblSlug
    ) {
      return p;
    }
  }

  // 2. Substring fallback on id or label (e.g. "stroke" -> "ct_stroke" / "Hyperacute Stroke (35/35)")
  return (
    presets.find((p) => {
      const idL = p.id.toLowerCase();
      const lblL = p.label.toLowerCase();
      return (
        idL.includes(normSlug) ||
        idL.includes(trimmed) ||
        lblL.includes(normSpace) ||
        lblL.includes(trimmed)
      );
    }) ?? null
  );
}

/**
 * Resolves a requested Window/Level preset against the active sequence's presets
 * while enforcing strict HU vs arbitrary/quantitative MRI intensity guardrails.
 */
export function resolveWindowPresetForUnits(
  rawPreset: unknown,
  presets: WindowLevelPreset[],
  units: WindowLevelUnits
): WindowPresetResolutionResult {
  if (typeof rawPreset !== 'string' || !rawPreset.trim()) {
    return {
      ok: false,
      reason: 'Window/Level preset name must be a non-empty string',
    };
  }
  const trimmed = rawPreset.trim();
  const validIds = presets.map((p) => p.id).join(', ') || 'none';

  if (units !== 'HU' && isCtHuOnlyPreset(trimmed)) {
    return {
      ok: false,
      reason: `Cannot apply CT/HU preset "${trimmed}" when active sequence uses non-HU ${units} units (available: ${validIds})`,
    };
  }

  const matched = matchWindowPreset(trimmed, presets);
  if (!matched) {
    return {
      ok: false,
      reason: `Window/Level preset "${trimmed}" is not available on active ${units} sequence (available: ${validIds})`,
    };
  }

  if (units !== 'HU' && isCtHuOnlyPreset(matched.id)) {
    return {
      ok: false,
      reason: `Cannot apply CT/HU preset "${matched.id}" when active sequence uses non-HU ${units} units`,
    };
  }

  return { ok: true, preset: matched };
}

export function findMatchingPresetId(
  calMin: number,
  calMax: number,
  presets: WindowLevelPreset[]
): string | undefined {
  const match = presets.find((p) => {
    const eps = Math.min(
      1e-2,
      Math.max(1e-6, Math.abs(p.calMax - p.calMin) * 1e-3)
    );
    return Math.abs(p.calMin - calMin) < eps && Math.abs(p.calMax - calMax) < eps;
  });
  return match?.id;
}

export function detectWindowLevelUnits(info: {
  unit?: string;
  isMniReference?: boolean;
  mniModality?: BaseModality;
  nativeSequence?: SequenceKey;
}): WindowLevelUnits {
  if (info.isMniReference) {
    return info.mniModality === 'ct_brain' || info.mniModality === 'ct_bone'
      ? 'HU'
      : 'intensity';
  }
  if (info.nativeSequence === 'ADC') {
    const trimmed = info.unit?.trim();
    if (
      trimmed === 'mm²/s' ||
      trimmed === '10⁻³ mm²/s' ||
      trimmed === '10⁻⁶ mm²/s'
    ) {
      return trimmed;
    }
    return 'intensity';
  }
  if (
    info.nativeSequence === 'T1' ||
    info.nativeSequence === 'T2' ||
    info.nativeSequence === 'FLAIR' ||
    info.nativeSequence === 'MRA' ||
    info.nativeSequence === 'DWI'
  ) {
    return 'intensity';
  }
  if (info.nativeSequence === 'CT' || info.nativeSequence === 'CTA') {
    return 'HU';
  }
  if (info.unit && info.unit.trim().toUpperCase() === 'HU') {
    return 'HU';
  }
  return 'intensity';
}
