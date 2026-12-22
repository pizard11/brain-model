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

// 1. L_ICA clot, normal CoW, good collaterals -> 0 infarcted
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  assert.equal(r.infarctedSubIds.size, 0, 'L_ICA normal CoW + good collaterals should spare all');
  assert.equal(r.atRiskSubIds.size, 0);
  console.log('PASS 1: L_ICA normal CoW + good collaterals -> 0 infarcted');
}

// 2. L_ICA clot, normal CoW, moderate collaterals -> watershed {1,3,5} + MCA at-risk
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS },
    collaterals: 'moderate',
    perfusionMapMmHg: 90,
  });
  assert.equal(r.infarctedSubIds.size, 0);
  hasAll(r.atRiskSubIds, [5, 7, 9, 11, 13, 15], 'L_ICA moderate MCA at-risk');
  hasAll(r.watershedZoneIds, [1, 3, 5], 'L_ICA moderate watershed');
  console.log('PASS 2: L_ICA normal CoW + moderate collaterals -> MCA at-risk + watershed {1,3,5}');
}

// 3. L_ICA clot + absentACom -> Left ACA infarcted (1, 3)
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, absentACom: true },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(r.infarctedSubIds, [1, 3], 'L_ICA absentACom ACA infarcted');
  hasAll(r.atRiskSubIds, [5, 7, 9, 11, 13, 15], 'L_ICA absentACom MCA at-risk with PCom');
  console.log('PASS 3: L_ICA + absentACom -> L ACA infarcted (1, 3)');
}

// 4. L_ICA clot + absentLPCom -> Left MCA infarcted, Left ACA spared (1)
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, absentLPCom: true },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(r.infarctedSubIds, [5, 7, 9, 11, 13, 15], 'L_ICA absentLPCom MCA infarcted');
  hasNone(r.infarctedSubIds, [1], 'L_ICA absentLPCom L ACA spared');
  console.log('PASS 4: L_ICA + absentLPCom -> L MCA infarcted, L ACA spared');
}

// 5. L_ICA clot + leftFetalPCA -> Left MCA + Left PCA (17, 19) infarcted
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, leftFetalPCA: true },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(r.infarctedSubIds, [5, 7, 9, 11, 13, 15, 17, 19], 'L_ICA leftFetalPCA');
  hasNone(r.infarctedSubIds, [1], 'L_ICA leftFetalPCA L ACA spared');
  console.log('PASS 5: L_ICA + leftFetalPCA -> L MCA + L PCA (17, 19) infarcted');
}

// 6. L_ICA clot + absentACom + leftFetalPCA -> Pan-hemispheric L ACA + L MCA + L PCA
{
  const r = simulateOcclusion({
    occludedVessel: 'L_ICA',
    variants: { ...DEFAULT_COW_VARIANTS, absentACom: true, leftFetalPCA: true },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(r.infarctedSubIds, [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 23], 'Pan-hemispheric L');
  console.log('PASS 6: L_ICA + absentACom + leftFetalPCA -> pan-hemispheric infarct');
}

// 7. L_A1 clot toggles L A2 with absentACom
{
  const patent = simulateOcclusion({
    occludedVessel: 'L_A1',
    variants: { ...DEFAULT_COW_VARIANTS },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(patent.infarctedSubIds, [3], 'L_A1 patent ACom medial LS');
  hasNone(patent.infarctedSubIds, [1], 'L_A1 patent ACom A2 spared');

  const absent = simulateOcclusion({
    occludedVessel: 'L_A1',
    variants: { ...DEFAULT_COW_VARIANTS, absentACom: true },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(absent.infarctedSubIds, [1, 3], 'L_A1 absentACom A2 + LS infarcted');
  console.log('PASS 7: L_A1 toggles L A2 infarct with absentACom');
}

// 8. BASILAR clot toggles bilateral PCA with absentLPCom / absentRPCom
{
  const patent = simulateOcclusion({
    occludedVessel: 'BASILAR',
    variants: { ...DEFAULT_COW_VARIANTS },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(patent.infarctedSubIds, [25, 26, 27, 28, 29, 30], 'BASILAR brainstem/cerebellum');
  hasNone(patent.infarctedSubIds, [17, 18, 19, 20], 'BASILAR patent PComs spare P2');

  const noPcoms = simulateOcclusion({
    occludedVessel: 'BASILAR',
    variants: { ...DEFAULT_COW_VARIANTS, absentLPCom: true, absentRPCom: true },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(noPcoms.infarctedSubIds, [17, 18, 19, 20, 25, 26, 27, 28, 29, 30], 'BASILAR absent PComs');
  console.log('PASS 8: BASILAR toggles bilateral P2 infarct with absent PComs');
}

// 9. Systemic hypotension (MAP = 55, no clot) activates all 8 watershed zones
{
  const hypo = simulateOcclusion({
    occludedVessel: null,
    variants: { ...DEFAULT_COW_VARIANTS },
    collaterals: 'moderate',
    perfusionMapMmHg: 55,
  });
  assert.equal(hypo.isActive, true);
  hasAll(hypo.watershedZoneIds, [1, 2, 3, 4, 5, 6, 7, 8], 'Systemic hypotension MAP=55');
  console.log('PASS 9: Systemic hypotension (MAP=55) activates all 8 watershed zones');
}

// 10. L_VERT clot spares basilar and infarcts L PICA (29)
{
  const r = simulateOcclusion({
    occludedVessel: 'L_VERT',
    variants: { ...DEFAULT_COW_VARIANTS },
    collaterals: 'good',
    perfusionMapMmHg: 90,
  });
  hasAll(r.infarctedSubIds, [29], 'L_VERT L PICA');
  hasNone(r.infarctedSubIds, [25, 26], 'L_VERT spares basilar');
  console.log('PASS 10: L_VERT spares basilar and infarcts L PICA (29)');
}

console.log('\nALL 10 ARTERIAL GRAPH CHECKS PASSED.');
