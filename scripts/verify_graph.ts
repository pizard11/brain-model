import assert from 'node:assert/strict';
import {
  DEFAULT_COW_VARIANTS,
  simulateOcclusion,
} from '../src/data/arterialGraph.ts';

function hasAll(set: Set<number>, ids: number[], label: string): void {
  for (const id of ids) {
    assert.ok(set.has(id), `${label}: expected ID ${id} in [${[...set].sort((a, b) => a - b).join(', ')}]`);
  }
}

function hasNone(set: Set<number>, ids: number[], label: string): void {
  for (const id of ids) {
    assert.ok(!set.has(id), `${label}: did NOT expect ID ${id} in [${[...set].sort((a, b) => a - b).join(', ')}]`);
  }
}

// 1. Patent Circle of Willis -> inactive
{
  const r = simulateOcclusion({
    occludedVessel: null,
    variants: { ...DEFAULT_COW_VARIANTS },
  });
  assert.equal(r.isActive, false);
  assert.equal(r.infarctedSubIds.size, 0);
  console.log('PASS 1: Patent CoW -> inactive');
}

// 2. L_ICA clot, normal CoW -> 0 infarcted
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS },
  });
  assert.equal(r.infarctedSubIds.size, 0);
  assert.equal(r.atRiskSubIds.size, 0);
  console.log('PASS 2: L_ICA normal CoW -> 0 infarcted');
}

// 3. L_ICA clot + absentACom -> Left ACA infarcted (1, 3), Left MCA at-risk
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, absentACom: true },
  });
  hasAll(r.infarctedSubIds, [1, 3], 'L_ICA absentACom ACA infarcted');
  hasAll(r.atRiskSubIds, [5, 7, 9, 11, 13, 15], 'L_ICA absentACom MCA at-risk with PCom');
  console.log('PASS 3: L_ICA + absentACom -> L ACA infarcted (1, 3), L MCA at-risk');
}

// 4. L_ICA clot + absentACom + absentLPCom -> L ACA + L MCA infarcted
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, absentACom: true, absentLPCom: true },
  });
  hasAll(r.infarctedSubIds, [1, 3, 5, 7, 9, 11, 13, 15, 23], 'L_ICA absentACom+absentLPCom');
  console.log('PASS 4: L_ICA + absentACom + absentLPCom -> L ACA + L MCA infarcted');
}

// 5. L_ICA clot + absentLPCom -> Left MCA infarcted, Left ACA spared (1)
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, absentLPCom: true },
  });
  hasAll(r.infarctedSubIds, [5, 7, 9, 11, 13, 15], 'L_ICA absentLPCom MCA infarcted');
  hasNone(r.infarctedSubIds, [1], 'L_ICA absentLPCom L ACA spared');
  console.log('PASS 5: L_ICA + absentLPCom -> L MCA infarcted, L ACA spared');
}

// 6. L_ICA clot + leftFetalPCA -> Left MCA + Left PCA (17, 19) infarcted
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, leftFetalPCA: true },
  });
  hasAll(r.infarctedSubIds, [5, 7, 9, 11, 13, 15, 17, 19], 'L_ICA leftFetalPCA');
  hasNone(r.infarctedSubIds, [1], 'L_ICA leftFetalPCA L ACA spared');
  console.log('PASS 6: L_ICA + leftFetalPCA -> L MCA + L PCA (17, 19) infarcted');
}

// 7. L_ICA clot + absentACom + leftFetalPCA -> Pan-hemispheric L ACA + L MCA + L PCA
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, absentACom: true, leftFetalPCA: true },
  });
  hasAll(r.infarctedSubIds, [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 23], 'Pan-hemispheric L');
  console.log('PASS 7: L_ICA + absentACom + leftFetalPCA -> pan-hemispheric infarct');
}

// 8. L_A1 clot toggles L A2 with absentACom
{
  const patent = simulateOcclusion({
    occludedVessel: 'L_A1',
    variants: { ...DEFAULT_COW_VARIANTS },
  });
  hasAll(patent.infarctedSubIds, [3], 'L_A1 patent ACom medial LS');
  hasNone(patent.infarctedSubIds, [1], 'L_A1 patent ACom A2 spared');

  const absent = simulateOcclusion({
    occludedVessel: 'L_A1',
    variants: { ...DEFAULT_COW_VARIANTS, absentACom: true },
  });
  hasAll(absent.infarctedSubIds, [1, 3], 'L_A1 absentACom A2 + LS infarcted');
  console.log('PASS 8: L_A1 toggles L A2 infarct with absentACom');
}

// 9. BASILAR clot toggles bilateral PCA with absentLPCom / absentRPCom
{
  const patent = simulateOcclusion({
    occludedVessel: 'BASILAR',
    variants: { ...DEFAULT_COW_VARIANTS },
  });
  hasAll(patent.infarctedSubIds, [25, 26, 27, 28, 29, 30], 'BASILAR brainstem/cerebellum');
  hasNone(patent.infarctedSubIds, [17, 18, 19, 20], 'BASILAR patent PComs spare P2');

  const noPcoms = simulateOcclusion({
    occludedVessel: 'BASILAR',
    variants: { ...DEFAULT_COW_VARIANTS, absentLPCom: true, absentRPCom: true },
  });
  hasAll(noPcoms.infarctedSubIds, [17, 18, 19, 20, 25, 26, 27, 28, 29, 30], 'BASILAR absent PComs');

  const noLPcom = simulateOcclusion({
    occludedVessel: 'BASILAR',
    variants: { ...DEFAULT_COW_VARIANTS, absentLPCom: true },
  });
  hasAll(noLPcom.infarctedSubIds, [17, 19, 25, 26, 27, 28, 29, 30], 'BASILAR absentLPCom infarcts L P2');
  hasNone(noLPcom.infarctedSubIds, [18, 20], 'BASILAR absentLPCom spares R P2');

  const noRPcom = simulateOcclusion({
    occludedVessel: 'BASILAR',
    variants: { ...DEFAULT_COW_VARIANTS, absentRPCom: true },
  });
  hasAll(noRPcom.infarctedSubIds, [18, 20, 25, 26, 27, 28, 29, 30], 'BASILAR absentRPCom infarcts R P2');
  hasNone(noRPcom.infarctedSubIds, [17, 19], 'BASILAR absentRPCom spares L P2');
  console.log('PASS 9: BASILAR toggles unilateral/bilateral P2 infarct with absent PComs');
}

// 10. L_VERT clot spares basilar and infarcts L PICA (29)
{
  const r = simulateOcclusion({
    occludedVessel: 'L_VERT',
    variants: { ...DEFAULT_COW_VARIANTS },
  });
  hasAll(r.infarctedSubIds, [29], 'L_VERT L PICA');
  hasNone(r.infarctedSubIds, [25, 26], 'L_VERT spares basilar');
  console.log('PASS 10: L_VERT spares basilar and infarcts L PICA (29)');
}

// 11. Congenitally absent vessel (e.g. L_P1 + leftFetalPCA) cannot be occluded
{
  const r = simulateOcclusion({
    occludedVessel: 'L_P1',
    variants: { ...DEFAULT_COW_VARIANTS, leftFetalPCA: true },
  });
  assert.equal(r.isActive, false, 'L_P1 + leftFetalPCA must be inactive');
  assert.equal(r.infarctedSubIds.size, 0, 'L_P1 + leftFetalPCA must not infarct');
  assert.equal(r.vesselStatus.L_P1, 'absent', 'L_P1 must stay absent');
  console.log('PASS 11: L_P1 + leftFetalPCA -> absent guard (no infarct)');
}

console.log('\nALL 11 ARTERIAL GRAPH CHECKS PASSED.');
