export const BLIND_MODE_STRIPPED_KEYS = [
  'activeLabels',
  'occludedVessels',
  'collateralVessels',
  'infarctedSubIds',
  'availableFindings',
] as const;

export const BLIND_MODE_STATUS_TEXT = 'Blind Quiz Mode — overlays hidden';

export function sanitizeBrainStateForBlindMode<T extends Record<string, unknown>>(
  payload: T,
  blindMode: boolean
): Record<string, unknown> {
  const copy: Record<string, unknown> = {
    ...payload,
    blindMode: Boolean(blindMode),
  };
  if (blindMode) {
    for (const key of BLIND_MODE_STRIPPED_KEYS) {
      delete copy[key];
    }
  }
  return copy;
}
