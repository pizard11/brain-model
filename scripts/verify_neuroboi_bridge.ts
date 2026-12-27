/**
 * Unit tests for `src/utils/simulationToNeuroBoi.ts` clinical mapping rules
 * and `#state=...` URL encoding compatibility with `neuro-boi/src/utils/urlState.ts`.
 *
 * Run: node scripts/verify_neuroboi_bridge.ts
 */

import assert from 'node:assert/strict';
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
