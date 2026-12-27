/**
 * Unit tests for `src/utils/simulationToNeuroBoi.ts` clinical mapping rules
 * and `#state=...` URL encoding compatibility with `neuro-boi/src/utils/urlState.ts`.
 *
 * Run: node scripts/verify_neuroboi_bridge.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NVImage } from '@niivue/niivue';
import {
  AtlasLookup,
  CURATED_MNI_FALLBACKS,
  computeLabelCentroidsMm,
  lookupTarget,
} from '../src/utils/atlasLookup.ts';
import {
  mapSimulationToNeuroBoi,
  type NeuroBoiBrainstemHit,
  type NeuroBoiMappingResult,
} from '../src/utils/simulationToNeuroBoi.ts';
import {
  calRangeToWlWw,
  detectWindowLevelUnits,
  findMatchingPresetId,
  isCtHuOnlyPreset,
  matchWindowPreset,
  presetToBridgeWindowPreset,
  resolveWindowPresetForUnits,
  roundWlNumber,
  wlWwToCalRange,
} from '../src/utils/windowLevel.ts';
import {
  BLIND_MODE_STRIPPED_KEYS,
  sanitizeBrainStateForBlindMode,
} from '../src/utils/blindMode.ts';

function allBsHits(res: NeuroBoiMappingResult): NeuroBoiBrainstemHit[] {
  return res.state.lesions.flatMap((l) => l.brainstemHits ?? []);
}

function decodeHashPayload(hash: string): Record<string, unknown> {
  assert.ok(hash.startsWith('#state='), `Expected #state= prefix, got ${hash}`);
  const token = hash.slice('#state='.length);
  const norm = token.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  const jsonStr = Buffer.from(norm + pad, 'base64').toString('utf8');
  return JSON.parse(jsonStr) as Record<string, unknown>;
}

// 1. LLSL / LLSR -> internalCapsule ONLY (never basalGanglia)
{
  const res = mapSimulationToNeuroBoi(['L_LENT'], [5], 'chronic');
  const hits = allBsHits(res);
  assert.ok(
    hits.some((h) => h.structure === 'internalCapsule' && h.side === 'left'),
    'LLSL must map to left internalCapsule'
  );
  assert.ok(
    !hits.some((h) => h.structure === 'basalGanglia'),
    'LLSL must NEVER map to basalGanglia (SN Parkinsonism)'
  );
  const payload = decodeHashPayload(res.stateHash);
  assert.equal(payload.v, 1);
  assert.equal(payload.p, 'chronic');
  console.log('PASS 1: LLSL -> internalCapsule only (no basalGanglia)');
}

// 2. PCTPL -> thalamus (pan-sensory loss)
{
  const res = mapSimulationToNeuroBoi(['L_P1'], [21], 'chronic');
  const hits = allBsHits(res);
  assert.ok(
    hits.some((h) => h.structure === 'thalamus' && h.side === 'left'),
    'PCTPL must map to left thalamus'
  );
  // L_P1 also triggers Weber midbrain perforator syndrome (CN III + CST)
  assert.ok(
    hits.some((h) => h.structure === 'cn3Somatic' && h.side === 'left'),
    'L_P1 must emit Weber CN III somatic hit'
  );
  assert.ok(
    res.state.lesions.some(
      (l) => l.region === 'brainstem' && l.hits.some((t) => t.tract === 'cst' && t.side === 'left')
    ),
    'L_P1 must emit Weber CST tract hit'
  );
  console.log('PASS 2: PCTPL -> thalamus + L_P1 -> Weber midbrain (CN III + CST)');
}

// 3. PCAOL -> v1 with macularSparing: true (encoded as ms: 1 in #state=...)
{
  const res = mapSimulationToNeuroBoi(['L_P2'], [19], 'chronic');
  const hits = allBsHits(res);
  const v1Hit = hits.find((h) => h.structure === 'v1' && h.side === 'left');
  assert.ok(v1Hit, 'PCAOL must map to left v1');
  assert.equal(v1Hit.macularSparing, true, 'PCAOL v1 hit must set macularSparing: true');
  const payload = decodeHashPayload(res.stateHash) as {
    ls: Array<{ bh?: Array<{ b: string; s: string; ms?: number }> }>;
  };
  const encodedV1 = payload.ls.flatMap((l) => l.bh ?? []).find((b) => b.b === 'v1');
  assert.equal(encodedV1?.ms, 1, 'Encoded #state payload must preserve ms: 1 for macularSparing');
  console.log('PASS 3: PCAOL -> v1 with macularSparing: true (encoded ms: 1)');
}

// 4. Left vs. Right MCA hemispheric dominance
{
  // Left M1 (LLSL 5 + MCAFL 7 + MCAPL 9 + MCATL 11)
  const leftMca = mapSimulationToNeuroBoi(['L_M1'], [5, 7, 9, 11], 'acute');
  const lHits = allBsHits(leftMca);
  assert.ok(lHits.some((h) => h.structure === 'broca' && h.side === 'left'), 'Left MCAFL -> broca');
  assert.ok(lHits.some((h) => h.structure === 'wernicke' && h.side === 'left'), 'Left MCATL -> wernicke');
  assert.ok(lHits.some((h) => h.structure === 'arcuate' && h.side === 'left'), 'Left MCATL -> arcuate');
  assert.ok(
    !lHits.some((h) => h.structure === 'parietalCortex'),
    'Left MCAPL should not trigger right-hemisphere parietal neglect'
  );
  assert.ok(
    !lHits.some((h) => h.structure === 'basalGanglia'),
    'Left M1 (with LLSL) must never include basalGanglia'
  );
  assert.equal(leftMca.state.timePhase, 'acute');

  // Right M1 (LLSR 6 + MCAFR 8 + MCAPR 10 + MCATR 12)
  const rightMca = mapSimulationToNeuroBoi(['R_M1'], [6, 8, 10, 12], 'chronic');
  const rHits = allBsHits(rightMca);
  assert.ok(
    rHits.some((h) => h.structure === 'parietalCortex' && h.side === 'right'),
    'Right MCAPL -> parietalCortex (left neglect)'
  );
  assert.ok(!rHits.some((h) => h.structure === 'broca'), 'Right MCA must not emit broca');
  assert.ok(!rHits.some((h) => h.structure === 'wernicke'), 'Right MCA must not emit wernicke');
  console.log('PASS 4: Left MCA (Broca/Wernicke/Arcuate) vs. Right MCA (parietalCortex neglect)');
}

// 5. ACAL / ACAR -> m1Leg + s1Leg
{
  const aca = mapSimulationToNeuroBoi(['L_A2'], [1], 'chronic');
  const hits = allBsHits(aca);
  assert.ok(hits.some((h) => h.structure === 'm1Leg' && h.side === 'left'));
  assert.ok(hits.some((h) => h.structure === 's1Leg' && h.side === 'left'));
  console.log('PASS 5: ACAL -> m1Leg + s1Leg');
}

// 6. Vessel-aware brainstem disambiguation: PICA (Wallenberg) vs. AICA vs. Basilar (Millard-Gubler)
{
  // PICA -> Wallenberg (sympathetic + cn5Sensory + medullaryStt + cn9_10 + cerebellarHemisphere, NO cn7)
  const pica = mapSimulationToNeuroBoi(['L_PICA'], [29], 'chronic');
  const picaHits = allBsHits(pica);
  assert.ok(picaHits.some((h) => h.structure === 'cn9_10' && h.side === 'left'), 'PICA -> cn9_10 (Wallenberg)');
  assert.ok(picaHits.some((h) => h.structure === 'medullaryStt' && h.side === 'left'), 'PICA -> medullaryStt');
  assert.ok(picaHits.some((h) => h.structure === 'sympathetic' && h.side === 'left'), 'PICA -> sympathetic');
  assert.ok(picaHits.some((h) => h.structure === 'cerebellarHemisphere' && h.side === 'left'), 'PICA -> cerebellarHemisphere');
  assert.ok(!picaHits.some((h) => h.structure === 'cn7'), 'PICA (Wallenberg) must not hit CN VII');

  // AICA -> Lateral Pons (cn7 + cn5Sensory + medullaryStt + sympathetic + cerebellarHemisphere, NO cn9_10)
  const aica = mapSimulationToNeuroBoi(['R_AICA'], [30], 'chronic');
  const aicaHits = allBsHits(aica);
  assert.ok(aicaHits.some((h) => h.structure === 'cn7' && h.side === 'right'), 'AICA -> LMN CN VII');
  assert.ok(!aicaHits.some((h) => h.structure === 'cn9_10'), 'AICA must not emit medullary CN IX/X');

  // Basilar -> Ventral Pons / Millard-Gubler (CST + CN VI + CN VII + PPRF)
  const basilar = mapSimulationToNeuroBoi(['BASILAR'], [25, 26, 27, 28, 29, 30], 'chronic');
  const basHits = allBsHits(basilar);
  assert.ok(basHits.some((h) => h.structure === 'cn6' && h.side === 'left'), 'Basilar -> CN VI');
  assert.ok(basHits.some((h) => h.structure === 'cn7' && h.side === 'right'), 'Basilar -> CN VII');
  assert.ok(basHits.some((h) => h.structure === 'pprf'), 'Basilar -> PPRF');
  assert.ok(
    basilar.state.lesions.some((l) => l.region === 'brainstem' && l.hits.length === 2),
    'Basilar -> bilateral CST hits'
  );
  console.log('PASS 6: PICA (Wallenberg) vs. AICA (Lateral Pons) vs. Basilar (Millard-Gubler)');
}

console.log('\nALL 6 NEURO-BOI BRIDGE MAPPING CHECKS PASSED.');

// 7. AtlasLookup: curated vessel segments, aliases, dynamic centroids & interior snapping
{
  // Curated CoW vessel keys & aliases
  assert.deepEqual(lookupTarget('R_M1'), CURATED_MNI_FALLBACKS.R_M1);
  assert.deepEqual(lookupTarget('ACom'), CURATED_MNI_FALLBACKS.ACOM);
  assert.deepEqual(lookupTarget('BA'), CURATED_MNI_FALLBACKS.BA);
  assert.deepEqual(lookupTarget('R ACA'), CURATED_MNI_FALLBACKS.R_A2);
  assert.deepEqual(lookupTarget('left mca'), CURATED_MNI_FALLBACKS.L_M1);
  assert.deepEqual(lookupTarget('L internal capsule'), CURATED_MNI_FALLBACKS.L_INTERNAL_CAPSULE);
  assert.deepEqual(lookupTarget('L thalamus'), CURATED_MNI_FALLBACKS.L_THALAMUS);
  assert.equal(lookupTarget('nonexistent_region_xyz'), null);

  // Synthetic MNI152-like volume (10x10x10, LAS affine with origin at voxel 5,5,5)
  const nx = 10;
  const ny = 10;
  const nz = 10;
  const img = new Uint8Array(nx * ny * nz);
  const affine = [
    [-1, 0, 0, 5],
    [0, 1, 0, -5],
    [0, 0, 1, -5],
    [0, 0, 0, 1],
  ];
  const setVox = (x: number, y: number, z: number, val: number) => {
    img[x + y * nx + z * nx * ny] = val;
  };
  // Label 98 ("Left Thalamus"): single block centered at voxel (8, 3, 7) -> MNI (-3, -2, 2)
  for (let x = 7; x <= 9; x++) {
    for (let y = 2; y <= 4; y++) {
      for (let z = 6; z <= 8; z++) {
        setVox(x, y, z, 98);
      }
    }
  }
  // Label 13 ("Left Precentral Gyrus"): hollow ring in z=5 so arithmetic centroid (5,5,5) is empty (0)
  setVox(3, 5, 5, 13);
  setVox(7, 5, 5, 13);
  setVox(5, 3, 5, 13);
  setVox(5, 7, 5, 13);

  const centroids = computeLabelCentroidsMm({ img, hdr: { dims: [3, nx, ny, nz], affine } });
  assert.deepEqual(centroids.get(98), [-3, -2, 2], 'Solid label centroid must match exact MNI mm');
  const ringMm = centroids.get(13);
  assert.ok(ringMm, 'Hollow label must snap to an interior voxel');
  assert.notDeepEqual(ringMm, [0, 0, 0], 'Hollow label must not return empty center voxel (0,0,0)');

  const lookup = new AtlasLookup();
  lookup.indexVolume(
    'harvard_oxford',
    { img, hdr: { dims: [3, nx, ny, nz], affine } },
    [
      { id: 98, code: 'HO098', name: 'Left Thalamus', hemisphere: 'L', color: [0, 0, 0] },
      { id: 13, code: 'HO013', name: 'Left Precentral Gyrus', hemisphere: 'L', color: [0, 0, 0] },
    ]
  );

  // Dynamic atlas overrides curated fallback for Left Thalamus
  assert.deepEqual(lookup.lookupTarget('L thalamus'), [-3, -2, 2]);
  assert.deepEqual(lookup.lookupTarget('HO098'), [-3, -2, 2]);
  assert.deepEqual(lookup.lookupTarget('left precentral'), ringMm);
  // Vessel aliases still resolve cleanly
  assert.deepEqual(lookup.lookupTarget('R ACA'), CURATED_MNI_FALLBACKS.R_A2);
  console.log('PASS 7: AtlasLookup (curated CoW vessels, aliases, dynamic centroids & interior snapping)');
}

// 8. Native-space gating of MNI fallbacks + active index rebuild across sequence switches
{
  const nativeLookup = new AtlasLookup();
  nativeLookup.reset('native');

  // With no masks indexed on a native scan, MNI fallbacks MUST NEVER be returned
  const emptyM1 = nativeLookup.resolveTarget('R_M1');
  assert.equal(emptyM1.ok, false, 'Native mode with no masks must reject R_M1 (no MNI fallback)');
  assert.equal(emptyM1.coords, null);
  assert.ok(emptyM1.reason && emptyM1.reason.length > 0, 'Must provide a clear failure reason');

  const emptyThal = nativeLookup.resolveTarget('L thalamus');
  assert.equal(emptyThal.ok, false, 'Native mode must reject L thalamus (no MNI fallback)');
  assert.equal(emptyThal.coords, null);

  // Build synthetic native CTA LPS+ mask (offset far from MNI space)
  const nx = 8;
  const ny = 8;
  const nz = 8;
  const ctaImg = new Uint8Array(nx * ny * nz);
  const ctaAffine = [
    [0.5, 0, 0, -10.0],
    [0, 0.5, 0, 165.0],
    [0, 0, 0.7, -115.0],
    [0, 0, 0, 1],
  ];
  const setCta = (x: number, y: number, z: number, val: number) => {
    ctaImg[x + y * nx + z * nx * ny] = val;
  };
  // Label 5 ("R-M1") at voxel (4, 6, 5) -> (-8.0, 168.0, -111.5)
  setCta(4, 6, 5, 5);
  // Label 1 ("BA") at voxel (2, 4, 2) -> (-9.0, 167.0, -113.6)
  setCta(2, 4, 2, 1);

  nativeLookup.indexVolume(
    'tb56_cta',
    { img: ctaImg, hdr: { dims: [3, nx, ny, nz], affine: ctaAffine } },
    [
      { id: 1, code: 'BA', name: 'Basilar Artery (BA) [BA]', color: [255, 0, 182] },
      { id: 5, code: 'R-M1', name: 'Right Middle Cerebral Artery (M1 Sphenoidal) [R-M1]', color: [120, 63, 193] },
    ]
  );

  // Binary lesion mask in the same CTA space
  const binImg = new Uint8Array(nx * ny * nz);
  binImg[6 + 2 * nx + 4 * nx * ny] = 1; // -> (-7.0, 166.0, -112.2)
  nativeLookup.indexVolume(
    'infarct_lesion',
    { img: binImg, hdr: { dims: [3, nx, ny, nz], affine: ctaAffine } },
    [{ id: 1, code: 'infarct_lesion', name: 'Infarct Core (DWI)', color: [239, 68, 68] }],
    { treatAsBinary: true }
  );

  assert.equal(nativeLookup.getDynamicEntryCount(), 3);
  const ctaM1 = nativeLookup.resolveTarget('R_M1');
  assert.equal(ctaM1.ok, true);
  assert.deepEqual(ctaM1.coords, [-8, 168, -111.5], 'Native R_M1 must use native CTA affine, not MNI');

  const ctaBa = nativeLookup.resolveTarget('basilar');
  assert.equal(ctaBa.ok, true);
  assert.deepEqual(ctaBa.coords, [-9, 167, -113.6], 'Native basilar alias must match TB56 BA');

  const ctaInfarct = nativeLookup.resolveTarget('infarct');
  assert.equal(ctaInfarct.ok, true);
  assert.deepEqual(ctaInfarct.coords, [-7, 166, -112.2], 'Binary mask must be targetable');

  // Unmasked structure on native scan still fails cleanly without MNI fallback
  const missingThal = nativeLookup.resolveTarget('L thalamus');
  assert.equal(missingThal.ok, false, 'Missing label on native scan must not fall back to MNI');
  assert.equal(missingThal.coords, null);

  // Simulate sequence switch (CTA -> TOF-MRA) with a completely different native affine
  nativeLookup.reset('native');
  const mraImg = new Uint8Array(nx * ny * nz);
  const mraAffine = [
    [0.3, 0, 0, -12.0],
    [0, 0.3, 0, -24.0],
    [0, 0, 0.6, -20.0],
    [0, 0, 0, 1],
  ];
  mraImg[4 + 6 * nx + 5 * nx * ny] = 5; // -> (-10.8, -22.2, -17.0)
  nativeLookup.indexVolume(
    'tb56_mra',
    { img: mraImg, hdr: { dims: [3, nx, ny, nz], affine: mraAffine } },
    [{ id: 5, code: 'R-M1', name: 'Right Middle Cerebral Artery (M1 Sphenoidal) [R-M1]', color: [120, 63, 193] }]
  );

  assert.equal(nativeLookup.getDynamicEntryCount(), 1, 'Rebuilt index must clear previous sequence entries');
  const mraM1 = nativeLookup.resolveTarget('R_M1');
  assert.equal(mraM1.ok, true);
  assert.deepEqual(mraM1.coords, [-10.8, -22.2, -17], 'Rebuilt TOF-MRA index must return new native coords');
  assert.equal(nativeLookup.resolveTarget('infarct').ok, false, 'Old CTA mask must be cleared after rebuild');
  console.log('PASS 8: Native-space MNI fallback gating + active index rebuild across sequences');
}

// 9. Window/Level conversion, validation, preset matching, and unit detection
{
  // CT Brain (WL 40 / WW 80 -> 0..80)
  const brain = wlWwToCalRange(40, 80);
  assert.equal(brain.ok, true);
  if (brain.ok) {
    assert.equal(brain.calMin, 0);
    assert.equal(brain.calMax, 80);
    assert.deepEqual(calRangeToWlWw(brain.calMin, brain.calMax), { wl: 40, ww: 80 });
  }

  // Hyperacute Stroke (WL 35 / WW 35 -> 17.5..52.5)
  const stroke = wlWwToCalRange(35, 35);
  assert.equal(stroke.ok, true);
  if (stroke.ok) {
    assert.equal(stroke.calMin, 17.5);
    assert.equal(stroke.calMax, 52.5);
  }

  // Subdural (WL 75 / WW 200 -> -25..175)
  const subdural = wlWwToCalRange(75, 200);
  assert.equal(subdural.ok, true);
  if (subdural.ok) {
    assert.equal(subdural.calMin, -25);
    assert.equal(subdural.calMax, 175);
  }

  // Invalid ww / wl handling
  assert.equal(wlWwToCalRange(40, 0).ok, false, 'ww = 0 must be rejected');
  assert.equal(wlWwToCalRange(40, -50).ok, false, 'ww < 0 must be rejected');
  assert.equal(wlWwToCalRange(40, Number.NaN).ok, false, 'NaN ww must be rejected');
  assert.equal(wlWwToCalRange(Number.POSITIVE_INFINITY, 80).ok, false, 'Infinite wl must be rejected');
  assert.equal(wlWwToCalRange(undefined, 80).ok, false, 'Missing wl must be rejected');

  // Case-insensitive preset matching + bridge preset conversion
  const ctPresets = [
    { id: 'ct_brain', label: 'CT Brain (40/80)', calMin: 0, calMax: 80 },
    { id: 'ct_stroke', label: 'Hyperacute Stroke (35/35)', calMin: 17.5, calMax: 52.5 },
  ];
  assert.equal(matchWindowPreset('CT_BRAIN', ctPresets)?.id, 'ct_brain');
  assert.equal(matchWindowPreset('hyperacute stroke', ctPresets)?.id, 'ct_stroke');
  assert.equal(matchWindowPreset('nonexistent_preset', ctPresets), null);
  assert.equal(findMatchingPresetId(17.5, 52.5, ctPresets), 'ct_stroke');
  assert.equal(findMatchingPresetId(10, 90, ctPresets), undefined);
  assert.deepEqual(presetToBridgeWindowPreset(ctPresets[0]), {
    id: 'ct_brain',
    label: 'CT Brain (40/80)',
    wl: 40,
    ww: 80,
  });

  // Unit detection: HU strictly for CT/NCCT/CTA; quantitative units preserved for ADC; intensity for MRI/MRA/DWI
  assert.equal(detectWindowLevelUnits({ isMniReference: true, mniModality: 'ct_brain' }), 'HU');
  assert.equal(detectWindowLevelUnits({ isMniReference: true, mniModality: 'ct_bone' }), 'HU');
  assert.equal(detectWindowLevelUnits({ isMniReference: true, mniModality: 'mri' }), 'intensity');
  assert.equal(detectWindowLevelUnits({ isMniReference: true, mniModality: 'mri', unit: 'HU' }), 'intensity');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'CT', unit: 'HU' }), 'HU');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'CTA', unit: 'HU' }), 'HU');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'MRA', unit: 'arb' }), 'intensity');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'T2', unit: 'arb' }), 'intensity');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'FLAIR', unit: 'arb' }), 'intensity');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'DWI', unit: 'arb' }), 'intensity');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'ADC', unit: '10⁻³ mm²/s' }), '10⁻³ mm²/s');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'ADC', unit: 'mm²/s' }), 'mm²/s');
  assert.equal(detectWindowLevelUnits({ isMniReference: false, nativeSequence: 'DWI', unit: 'HU' }), 'intensity');

  // Sub-0.05 precision W/L rounding and raw mm²/s ADC preset matching
  assert.equal(roundWlNumber(0.0004), 0.0004);
  assert.equal(roundWlNumber(0.001275), 0.001275);
  assert.deepEqual(calRangeToWlWw(0.00015, 0.0024), { wl: 0.001275, ww: 0.00225 });
  const rawAdcPresets = [
    { id: 'adc_quant', label: 'ADC Map (0.00015–0.0024)', calMin: 0.00015, calMax: 0.0024 },
    { id: 'adc_core', label: 'Core Contrast (0.00025–0.0015)', calMin: 0.00025, calMax: 0.0015 },
  ];
  assert.equal(findMatchingPresetId(0.00015, 0.0024, rawAdcPresets), 'adc_quant');
  assert.equal(findMatchingPresetId(0.00025, 0.0015, rawAdcPresets), 'adc_core');

  // Strict non-HU preset rejection guardrail
  assert.equal(isCtHuOnlyPreset('ct_brain'), true);
  assert.equal(isCtHuOnlyPreset('ct_bone'), true);
  assert.equal(isCtHuOnlyPreset('cta_angio'), true);
  assert.equal(isCtHuOnlyPreset('dwi_stroke'), false);

  const dwiPresets = [
    { id: 'dwi_stroke', label: 'DWI b1000 Stroke', calMin: 0, calMax: 582.3 },
    { id: 'dwi_wide', label: 'DWI Wide', calMin: 0, calMax: 733.0 },
  ];
  const mriPresets = [
    { id: 't1_mni', label: 'MNI152 T1 (3000–8000)', calMin: 3000, calMax: 8000 },
  ];
  for (const badPreset of ['ct_brain', 'ct_bone', 'cta_angio', 'ct_stroke']) {
    const rejDwi = resolveWindowPresetForUnits(badPreset, dwiPresets, 'intensity');
    assert.equal(rejDwi.ok, false, `Non-HU DWI must reject CT preset ${badPreset}`);
    if (!rejDwi.ok) {
      assert.ok(rejDwi.reason.toLowerCase().includes('non-hu'), `Expected non-HU reason, got: ${rejDwi.reason}`);
    }
    const rejMri = resolveWindowPresetForUnits(badPreset, mriPresets, 'intensity');
    assert.equal(rejMri.ok, false, `Non-HU MRI must reject CT preset ${badPreset}`);
  }
  const okCt = resolveWindowPresetForUnits('ct_brain', ctPresets, 'HU');
  assert.equal(okCt.ok, true, 'HU CT sequence must accept ct_brain');
  const okDwi = resolveWindowPresetForUnits('dwi_stroke', dwiPresets, 'intensity');
  assert.equal(okDwi.ok, true, 'Intensity DWI sequence must accept dwi_stroke');
  console.log('PASS 9: Window/Level WL/WW conversion, invalid ww rejection, presets & strict non-HU guardrails');
}

// 10. Active-case landmarks + finding aliases + self-describing failure reason
{
  const islesLookup = new AtlasLookup();
  islesLookup.reset('native');
  islesLookup.indexLandmarks([
    { label: 'Infarct Core (184.4 mL)', mm: [26.9, -121.1, -114.1], spaceId: 'ncct' },
    { label: 'Acute LVO Clot Site (CTA)', mm: [20.3, -77.0, -128.7], spaceId: 'ncct' },
  ]);

  for (const q of ['infarct', 'infarct core', 'ischemic core', 'Infarct Core (184.4 mL)']) {
    const res = islesLookup.resolveTarget(q);
    assert.equal(res.ok, true, `Expected "${q}" to resolve on ISLES case`);
    assert.deepEqual(res.coords, [26.9, -121.1, -114.1], `"${q}" must resolve to infarct landmark`);
  }

  for (const q of ['thrombus', 'clot', 'lvo', 'lvo clot site', 'Acute LVO Clot Site (CTA)']) {
    const res = islesLookup.resolveTarget(q);
    assert.equal(res.ok, true, `Expected "${q}" to resolve on ISLES case`);
    assert.deepEqual(res.coords, [20.3, -77.0, -128.7], `"${q}" must resolve to LVO clot landmark`);
  }

  // Missing subcortical structure on native scan must fail cleanly with available targets
  const missingCaudate = islesLookup.resolveTarget('R caudate head');
  assert.equal(missingCaudate.ok, false, 'R caudate head must fail on native scan with no subcortical mask');
  assert.equal(missingCaudate.coords, null);
  assert.ok(
    missingCaudate.reason?.includes('not indexed on this case; available:'),
    `Expected self-describing failure reason, got: ${missingCaudate.reason}`
  );
  assert.ok(
    missingCaudate.reason?.includes('Acute LVO Clot Site (CTA)'),
    `Expected available targets list to include case landmarks, got: ${missingCaudate.reason}`
  );
  console.log('PASS 10: Active-case landmarks, clinical finding aliases & self-describing failure reasons');
}

// 11. Oblique 19° gantry-tilted LAS+ coordinate math regression check (ISLES'24 #0002)
{
  const lvoPath = path.resolve('public/data/cases/isles24-0002/lvo_mask.nii.gz');
  if (fs.existsSync(lvoPath)) {
    const buf = fs.readFileSync(lvoPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const lvoVol = await NVImage.new(ab, 'lvo_mask.nii.gz');
    const clotMm: [number, number, number] = [20.3, -77.0, -128.7];

    // With isForceSliceMM = true (used by snapToTargetMm), lands directly on the yellow thrombus voxel
    const fracTrue = lvoVol.convertMM2Frac(clotMm, true);
    const mmTrue = lvoVol.convertFrac2MM(fracTrue, true);
    const voxTrue = lvoVol.mm2vox([mmTrue[0], mmTrue[1], mmTrue[2]]);
    const valTrue = lvoVol.getValue(voxTrue[0], voxTrue[1], voxTrue[2]);
    assert.equal(valTrue, 1, 'isForceSliceMM=true must land directly on ISLES24-0002 yellow thrombus voxel (val=1)');

    // Confirm why the old mm2frac(mm) default (isForceSliceMM=false) missed on this 19° oblique scan
    const fracFalse = lvoVol.convertMM2Frac(clotMm, false);
    const mmFalse = lvoVol.convertFrac2MM(fracFalse, true);
    const voxFalse = lvoVol.mm2vox([mmFalse[0], mmFalse[1], mmFalse[2]]);
    const valFalse = lvoVol.getValue(voxFalse[0], voxFalse[1], voxFalse[2]);
    assert.equal(valFalse, 0, 'Un-forced ortho mm2frac misses the 19° oblique thrombus voxel');

    console.log('PASS 11: ISLES24-0002 19° oblique LAS+ snap math lands on yellow thrombus pixel (val=1)');
  } else {
    console.log('SKIP 11: public/data/cases/isles24-0002/lvo_mask.nii.gz not present locally');
  }
}

// 12. Harvard-Oxford neuroanatomy/eponym/Brodmann aliases & FEF gating
{
  const atlasesJson = JSON.parse(
    fs.readFileSync(path.resolve('public/data/atlases.json'), 'utf8')
  ) as {
    harvardOxford: Array<{
      id: number;
      code: string;
      name: string;
      hemisphere?: 'L' | 'R' | 'Midline' | 'Bilateral';
      color: [number, number, number];
    }>;
  };

  const nx = 16;
  const ny = 16;
  const nz = 1;
  const img = new Uint8Array(nx * ny * nz);
  const affine = [
    [-1, 0, 0, 90],
    [0, 1, 0, -126],
    [0, 0, 1, -72],
    [0, 0, 0, 1],
  ];
  for (let i = 0; i < atlasesJson.harvardOxford.length; i++) {
    img[i] = atlasesJson.harvardOxford[i].id;
  }

  const hoLookup = new AtlasLookup();
  hoLookup.reset('mni152');
  hoLookup.indexVolume(
    'harvard_oxford',
    { img, hdr: { dims: [3, nx, ny, nz], affine } },
    atlasesJson.harvardOxford
  );

  const expectHo = (query: string, expectedName: string) => {
    const res = hoLookup.resolveTarget(query);
    assert.equal(res.ok, true, `Expected "${query}" to resolve`);
    assert.equal(res.source, 'harvard_oxford', `Expected "${query}" from harvard_oxford, got ${res.source}`);
    assert.equal(res.matchedName, expectedName, `Query "${query}" -> expected "${expectedName}", got "${res.matchedName}"`);
  };

  // Broca / BA 44 / BA 45 + pars opercularis
  for (const q of ['broca', 'brocas', "broca's area", 'ba 44', 'ba 45']) {
    expectHo(q, 'Left Inferior Frontal Gyrus pars triangularis');
  }
  expectHo('pars opercularis', 'Left Inferior Frontal Gyrus pars opercularis');
  expectHo('right pars opercularis', 'Right Inferior Frontal Gyrus pars opercularis');

  // Wernicke / BA 22 -> posterior division (never anterior division)
  for (const q of ['wernicke', 'wernickes', "wernicke's area", 'ba 22']) {
    expectHo(q, 'Left Superior Temporal Gyrus posterior division');
  }

  // Motor cortex / BA 4 (respecting L/R)
  for (const q of ['motor cortex', 'primary motor', 'motor strip', 'ba 4']) {
    expectHo(q, 'Left Precentral Gyrus');
  }
  for (const q of ['right motor cortex', 'R BA 4']) {
    expectHo(q, 'Right Precentral Gyrus');
  }

  // Sensory cortex / BA 1-3 (respecting L/R)
  for (const q of ['sensory cortex', 'primary sensory', 'somatosensory', 'ba 1-3']) {
    expectHo(q, 'Left Postcentral Gyrus');
  }
  for (const q of ['R sensory cortex', 'right ba 1-3']) {
    expectHo(q, 'Right Postcentral Gyrus');
  }

  // Visual cortex / calcarine / BA 17 (respecting L/R)
  for (const q of ['visual cortex', 'primary visual', 'calcarine', 'ba 17']) {
    expectHo(q, 'Left Intracalcarine Cortex');
  }
  for (const q of ['right visual cortex', 'R BA 17']) {
    expectHo(q, 'Right Intracalcarine Cortex');
  }

  // Auditory cortex / Heschl / A1 (respecting L/R; R A1 remains Circle of Willis vessel)
  for (const q of ['auditory cortex', 'heschl', "heschl's gyrus", 'a1']) {
    expectHo(q, "Left Heschl's Gyrus (includes H1 and H2)");
  }
  for (const q of ['right auditory cortex', 'right heschl', 'right a1 cortex']) {
    expectHo(q, "Right Heschl's Gyrus (includes H1 and H2)");
  }
  const vesselRA1 = hoLookup.resolveTarget('R A1');
  assert.equal(vesselRA1.ok, true);
  assert.equal(vesselRA1.source, 'mni_curated_fallback');
  assert.deepEqual(vesselRA1.coords, CURATED_MNI_FALLBACKS.R_A1);

  // SMA / Supplementary motor
  for (const q of ['sma', 'supplementary motor']) {
    expectHo(q, 'Left Juxtapositional Lobule Cortex (formerly Supplementary Motor Cortex)');
  }
  for (const q of ['right sma', 'right supplementary motor']) {
    expectHo(q, 'Right Juxtapositional Lobule Cortex (formerly Supplementary Motor Cortex)');
  }

  // Supramarginal / BA 40 -> posterior division (never anterior division)
  for (const q of ['supramarginal', 'ba 40']) {
    expectHo(q, 'Left Supramarginal Gyrus posterior division');
  }
  for (const q of ['right supramarginal', 'R BA 40']) {
    expectHo(q, 'Right Supramarginal Gyrus posterior division');
  }

  // Angular gyrus / BA 39
  for (const q of ['angular gyrus', 'ba 39']) {
    expectHo(q, 'Left Angular Gyrus');
  }
  for (const q of ['right angular gyrus', 'R BA 39']) {
    expectHo(q, 'Right Angular Gyrus');
  }

  // Verify each distinct label produced a unique coordinate
  const uniqueNames = new Set(atlasesJson.harvardOxford.map((l) => l.name));
  assert.equal(hoLookup.getDynamicEntryCount(), uniqueNames.size);

  // FEF / frontal eye field / BA 8 (MNI152 curated coordinates)
  for (const q of ['fef', 'L FEF', 'frontal eye field', 'ba 8']) {
    const res = hoLookup.resolveTarget(q);
    assert.equal(res.ok, true, `Expected "${q}" to resolve`);
    assert.equal(res.source, 'mni_curated_fallback');
    assert.deepEqual(res.coords, [-30, -4, 52], `"${q}" must map to L_FEF [-30, -4, 52]`);
  }
  for (const q of ['R FEF', 'right frontal eye field', 'R BA 8']) {
    const res = hoLookup.resolveTarget(q);
    assert.equal(res.ok, true, `Expected "${q}" to resolve`);
    assert.equal(res.source, 'mni_curated_fallback');
    assert.deepEqual(res.coords, [30, -4, 52], `"${q}" must map to R_FEF [30, -4, 52]`);
  }

  // Native-space gating: none of the MNI aliases or FEF fallbacks may leak into native space
  const nativeAliasLookup = new AtlasLookup();
  nativeAliasLookup.reset('native');
  for (const q of ['fef', 'frontal eye field', 'ba 8', 'broca', 'wernicke', 'motor cortex']) {
    const res = nativeAliasLookup.resolveTarget(q);
    assert.equal(res.ok, false, `Native mode must reject "${q}"`);
    assert.equal(res.coords, null);
  }

  console.log('PASS 12: Harvard-Oxford clinical/eponym/Brodmann aliases, FEF MNI coordinates & native gating');
}

// 13. Absent L_P1 (no infarcted sub-ID 21) must not emit Weber syndrome
{
  const res = mapSimulationToNeuroBoi(['L_P1'], [], 'chronic');
  assert.equal(res.state.lesions.length, 0, 'L_P1 without sub-ID 21 must emit 0 lesions');
  console.log('PASS 13: L_P1 without sub-ID 21 emits 0 lesions (no Weber)');
}

// 14. Blind Raw-Scan Mode strips spoiler fields from brainState
{
  const samplePayload = {
    source: 'brain-model',
    version: 1,
    type: 'brainState',
    caseId: 'isles24-0002',
    caseLabel: 'ISLES 2024 #0002',
    availableCases: [
      { id: 'isles24-0002', label: 'ISLES 2024 #0002', commercialOk: false, isNormal: false },
      { id: 'openneuro-normal', label: 'OpenNeuro Normal', commercialOk: true, isNormal: true },
    ],
    availableFindings: ['Infarct Core (184.4 mL)', 'Acute LVO Clot Site (CTA)'],
    coordSpace: 'native',
    modality: 'dwi',
    windowLevel: { wl: 291, ww: 582, units: 'intensity', dataRange: [0, 733] },
    sliceType: 'multiplanar',
    coords: [20.3, -77.0, -128.7],
    mni: null,
    activeLabels: ['Infarct Core', 'Left M1'],
    occludedVessels: ['L_M1'],
    collateralVessels: ['L_A2'],
    infarctedSubIds: [5, 7, 9, 11],
  };

  const blind = sanitizeBrainStateForBlindMode(samplePayload, true);
  assert.equal(blind.blindMode, true, 'Blind payload must set blindMode: true');
  for (const key of BLIND_MODE_STRIPPED_KEYS) {
    assert.equal(key in blind, false, `Blind payload must omit spoiler key "${key}"`);
  }
  assert.equal(blind.caseId, 'isles24-0002');
  assert.equal(blind.modality, 'dwi');
  const blindCases = blind.availableCases as Array<Record<string, unknown>>;
  assert.equal(blindCases.length, 2);
  for (const c of blindCases) {
    assert.equal('isNormal' in c, false, 'Blind payload must omit isNormal from availableCases');
    assert.equal(typeof c.commercialOk, 'boolean', 'Blind payload must preserve commercialOk on availableCases');
  }
  assert.equal(blindCases[0].commercialOk, false);
  assert.equal(blindCases[1].commercialOk, true);
  assert.deepEqual(blind.windowLevel, samplePayload.windowLevel);
  assert.equal(blind.sliceType, 'multiplanar');
  assert.deepEqual(blind.coords, [20.3, -77.0, -128.7]);

  const unblind = sanitizeBrainStateForBlindMode(samplePayload, false);
  assert.equal(unblind.blindMode, false, 'Non-blind payload must set blindMode: false');
  for (const key of BLIND_MODE_STRIPPED_KEYS) {
    assert.equal(key in unblind, true, `Non-blind payload must preserve key "${key}"`);
  }
  const unblindCases = unblind.availableCases as Array<Record<string, unknown>>;
  assert.equal(unblindCases[0].isNormal, false);
  assert.equal(unblindCases[0].commercialOk, false);
  assert.equal(unblindCases[1].isNormal, true);
  assert.equal(unblindCases[1].commercialOk, true);
  assert.deepEqual(unblind.activeLabels, samplePayload.activeLabels);
  assert.deepEqual(unblind.occludedVessels, samplePayload.occludedVessels);
  assert.deepEqual(unblind.collateralVessels, samplePayload.collateralVessels);
  assert.deepEqual(unblind.infarctedSubIds, samplePayload.infarctedSubIds);
  assert.deepEqual(unblind.availableFindings, samplePayload.availableFindings);

  console.log('PASS 14: Blind Raw-Scan Mode strips spoiler fields from brainState');
}
