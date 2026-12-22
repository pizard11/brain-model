import type {
  CoWVariants,
  SimulationConfig,
  SimulationResult,
  VesselFlowStatus,
  VesselId,
} from '../types';

export interface VesselMeta {
  id: VesselId;
  shortLabel: string;
  name: string;
  side: 'L' | 'R' | 'Midline';
  group: 'Anterior (Left)' | 'Anterior (Right)' | 'Circle of Willis' | 'Posterior';
  territorySubIds: number[];
  note?: string;
}

/**
 * Verified Level-1 (30 arterial sub-territory) label IDs from
 * public/data/ArterialAtlas_182.nii.gz (Johns Hopkins, Liu et al., Sci Data 2023).
 */
export const SUB_TERRITORY_NAMES: Record<number, string> = {
  1: 'ACA (L)',
  2: 'ACA (R)',
  3: 'Medial lenticulostriate / Heubner (L)',
  4: 'Medial lenticulostriate / Heubner (R)',
  5: 'Lateral lenticulostriate (L)',
  6: 'Lateral lenticulostriate (R)',
  7: 'MCA frontal pars (L)',
  8: 'MCA frontal pars (R)',
  9: 'MCA parietal pars (L)',
  10: 'MCA parietal pars (R)',
  11: 'MCA temporal pars (L)',
  12: 'MCA temporal pars (R)',
  13: 'MCA occipital pars (L)',
  14: 'MCA occipital pars (R)',
  15: 'MCA insular pars (L)',
  16: 'MCA insular pars (R)',
  17: 'PCA temporal pars (L)',
  18: 'PCA temporal pars (R)',
  19: 'PCA occipital pars (L)',
  20: 'PCA occipital pars (R)',
  21: 'Post. choroidal & thalamoperforators (L)',
  22: 'Post. choroidal & thalamoperforators (R)',
  23: 'Ant. choroidal & thalamoperforators (L)',
  24: 'Ant. choroidal & thalamoperforators (R)',
  25: 'Basilar brainstem (L)',
  26: 'Basilar brainstem (R)',
  27: 'Superior cerebellar (L)',
  28: 'Superior cerebellar (R)',
  29: 'Inferior cerebellar — PICA/AICA (L)',
  30: 'Inferior cerebellar — PICA/AICA (R)',
  31: 'Lateral ventricle (L)',
  32: 'Lateral ventricle (R)',
};

export const BORDER_ZONE_NAMES: Record<number, string> = {
  1: 'ACA–MCA cortical border zone (L)',
  2: 'ACA–MCA cortical border zone (R)',
  3: 'MCA–PCA cortical border zone (L)',
  4: 'MCA–PCA cortical border zone (R)',
  5: 'Internal deep MCA–LS border zone (L)',
  6: 'Internal deep MCA–LS border zone (R)',
  7: 'Cerebellar SCA–PICA/AICA border zone (L)',
  8: 'Cerebellar SCA–PICA/AICA border zone (R)',
};

export const VESSEL_SEGMENTS: Record<VesselId, VesselMeta> = {
  // Anterior Left
  L_ICA: {
    id: 'L_ICA',
    shortLabel: 'L ICA',
    name: 'Left Internal Carotid Artery',
    side: 'L',
    group: 'Anterior (Left)',
    territorySubIds: [23],
    note: 'Direct perforator branch in JHU Atlas: anterior choroidal (ID 23).',
  },
  L_A1: {
    id: 'L_A1',
    shortLabel: 'L A1',
    name: 'Left ACA — A1 (Pre-communicating)',
    side: 'L',
    group: 'Anterior (Left)',
    territorySubIds: [3],
  },
  L_A2: {
    id: 'L_A2',
    shortLabel: 'L A2',
    name: 'Left ACA — A2 (Post-communicating)',
    side: 'L',
    group: 'Anterior (Left)',
    territorySubIds: [1],
  },
  L_M1: {
    id: 'L_M1',
    shortLabel: 'L M1',
    name: 'Left MCA — M1 (Horizontal)',
    side: 'L',
    group: 'Anterior (Left)',
    territorySubIds: [5, 7, 9, 11, 13, 15],
  },
  L_LENT: {
    id: 'L_LENT',
    shortLabel: 'L LS',
    name: 'Left Lateral Lenticulostriate Perforators',
    side: 'L',
    group: 'Anterior (Left)',
    territorySubIds: [5],
  },
  L_M2_SUP: {
    id: 'L_M2_SUP',
    shortLabel: 'L M2s',
    name: 'Left MCA — M2 Superior Division',
    side: 'L',
    group: 'Anterior (Left)',
    territorySubIds: [7, 9, 15],
  },
  L_M2_INF: {
    id: 'L_M2_INF',
    shortLabel: 'L M2i',
    name: 'Left MCA — M2 Inferior Division',
    side: 'L',
    group: 'Anterior (Left)',
    territorySubIds: [11, 13],
  },

  // Anterior Right
  R_ICA: {
    id: 'R_ICA',
    shortLabel: 'R ICA',
    name: 'Right Internal Carotid Artery',
    side: 'R',
    group: 'Anterior (Right)',
    territorySubIds: [24],
    note: 'Direct perforator branch in JHU Atlas: anterior choroidal (ID 24).',
  },
  R_A1: {
    id: 'R_A1',
    shortLabel: 'R A1',
    name: 'Right ACA — A1 (Pre-communicating)',
    side: 'R',
    group: 'Anterior (Right)',
    territorySubIds: [4],
  },
  R_A2: {
    id: 'R_A2',
    shortLabel: 'R A2',
    name: 'Right ACA — A2 (Post-communicating)',
    side: 'R',
    group: 'Anterior (Right)',
    territorySubIds: [2],
  },
  R_M1: {
    id: 'R_M1',
    shortLabel: 'R M1',
    name: 'Right MCA — M1 (Horizontal)',
    side: 'R',
    group: 'Anterior (Right)',
    territorySubIds: [6, 8, 10, 12, 14, 16],
  },
  R_LENT: {
    id: 'R_LENT',
    shortLabel: 'R LS',
    name: 'Right Lateral Lenticulostriate Perforators',
    side: 'R',
    group: 'Anterior (Right)',
    territorySubIds: [6],
  },
  R_M2_SUP: {
    id: 'R_M2_SUP',
    shortLabel: 'R M2s',
    name: 'Right MCA — M2 Superior Division',
    side: 'R',
    group: 'Anterior (Right)',
    territorySubIds: [8, 10, 16],
  },
  R_M2_INF: {
    id: 'R_M2_INF',
    shortLabel: 'R M2i',
    name: 'Right MCA — M2 Inferior Division',
    side: 'R',
    group: 'Anterior (Right)',
    territorySubIds: [12, 14],
  },

  // Communicating arteries
  ACOM: {
    id: 'ACOM',
    shortLabel: 'ACom',
    name: 'Anterior Communicating Artery',
    side: 'Midline',
    group: 'Circle of Willis',
    territorySubIds: [],
  },
  L_PCOM: {
    id: 'L_PCOM',
    shortLabel: 'L PCom',
    name: 'Left Posterior Communicating Artery',
    side: 'L',
    group: 'Circle of Willis',
    territorySubIds: [],
  },
  R_PCOM: {
    id: 'R_PCOM',
    shortLabel: 'R PCom',
    name: 'Right Posterior Communicating Artery',
    side: 'R',
    group: 'Circle of Willis',
    territorySubIds: [],
  },

  // Posterior
  L_P1: {
    id: 'L_P1',
    shortLabel: 'L P1',
    name: 'Left PCA — P1 (Pre-communicating)',
    side: 'L',
    group: 'Posterior',
    territorySubIds: [21],
  },
  R_P1: {
    id: 'R_P1',
    shortLabel: 'R P1',
    name: 'Right PCA — P1 (Pre-communicating)',
    side: 'R',
    group: 'Posterior',
    territorySubIds: [22],
  },
  L_P2: {
    id: 'L_P2',
    shortLabel: 'L P2',
    name: 'Left PCA — P2/P3 (Post-communicating)',
    side: 'L',
    group: 'Posterior',
    territorySubIds: [17, 19],
  },
  R_P2: {
    id: 'R_P2',
    shortLabel: 'R P2',
    name: 'Right PCA — P2/P3 (Post-communicating)',
    side: 'R',
    group: 'Posterior',
    territorySubIds: [18, 20],
  },
  L_SCA: {
    id: 'L_SCA',
    shortLabel: 'L SCA',
    name: 'Left Superior Cerebellar Artery',
    side: 'L',
    group: 'Posterior',
    territorySubIds: [27],
  },
  R_SCA: {
    id: 'R_SCA',
    shortLabel: 'R SCA',
    name: 'Right Superior Cerebellar Artery',
    side: 'R',
    group: 'Posterior',
    territorySubIds: [28],
  },
  BASILAR: {
    id: 'BASILAR',
    shortLabel: 'Basilar',
    name: 'Basilar Artery',
    side: 'Midline',
    group: 'Posterior',
    territorySubIds: [25, 26],
  },
  L_AICA: {
    id: 'L_AICA',
    shortLabel: 'L AICA',
    name: 'Left Anterior Inferior Cerebellar Artery',
    side: 'L',
    group: 'Posterior',
    territorySubIds: [29],
    note: 'JHU Atlas_182 groups PICA and AICA into combined inferior cerebellar (ID 29).',
  },
  R_AICA: {
    id: 'R_AICA',
    shortLabel: 'R AICA',
    name: 'Right Anterior Inferior Cerebellar Artery',
    side: 'R',
    group: 'Posterior',
    territorySubIds: [30],
    note: 'JHU Atlas_182 groups PICA and AICA into combined inferior cerebellar (ID 30).',
  },
  L_PICA: {
    id: 'L_PICA',
    shortLabel: 'L PICA',
    name: 'Left Posterior Inferior Cerebellar Artery',
    side: 'L',
    group: 'Posterior',
    territorySubIds: [29],
    note: 'JHU Atlas_182 groups PICA and AICA into combined inferior cerebellar (ID 29).',
  },
  R_PICA: {
    id: 'R_PICA',
    shortLabel: 'R PICA',
    name: 'Right Posterior Inferior Cerebellar Artery',
    side: 'R',
    group: 'Posterior',
    territorySubIds: [30],
    note: 'JHU Atlas_182 groups PICA and AICA into combined inferior cerebellar (ID 30).',
  },
  L_VERT: {
    id: 'L_VERT',
    shortLabel: 'L Vert',
    name: 'Left Vertebral Artery (V4)',
    side: 'L',
    group: 'Posterior',
    territorySubIds: [],
  },
  R_VERT: {
    id: 'R_VERT',
    shortLabel: 'R Vert',
    name: 'Right Vertebral Artery (V4)',
    side: 'R',
    group: 'Posterior',
    territorySubIds: [],
  },
};

export const ALL_VESSEL_IDS = Object.keys(VESSEL_SEGMENTS) as VesselId[];

export const DEFAULT_COW_VARIANTS: CoWVariants = {
  absentACom: false,
  absentLPCom: false,
  absentRPCom: false,
  leftFetalPCA: false,
  rightFetalPCA: false,
};

type JunctionId =
  | 'SRC_L_ICA'
  | 'SRC_R_ICA'
  | 'SRC_L_VERT'
  | 'SRC_R_VERT'
  | 'L_ICA_TERM'
  | 'R_ICA_TERM'
  | 'L_A1_A2'
  | 'R_A1_A2'
  | 'L_M1_BIF'
  | 'R_M1_BIF'
  | 'VB_JUNC'
  | 'BAS_TOP'
  | 'L_P1_P2'
  | 'R_P1_P2';

interface GraphEdge {
  vessel: VesselId;
  a: JunctionId;
  b: JunctionId;
  isCollateralLink?: boolean;
}

const BASE_SOURCES: JunctionId[] = [
  'SRC_L_ICA',
  'SRC_R_ICA',
  'SRC_L_VERT',
  'SRC_R_VERT',
];

function buildActiveEdges(
  variants: CoWVariants,
  occluded: VesselId | null
): { edges: GraphEdge[]; absent: Set<VesselId>; warnings: string[] } {
  const absent = new Set<VesselId>();
  const warnings: string[] = [];

  if (variants.absentACom) absent.add('ACOM');
  if (variants.leftFetalPCA) {
    absent.add('L_P1');
    if (variants.absentLPCom) {
      warnings.push(
        'Left fetal PCA requires a patent left PCom trunk — keeping L PCom active for fetal flow.'
      );
    }
  } else if (variants.absentLPCom) {
    absent.add('L_PCOM');
  }

  if (variants.rightFetalPCA) {
    absent.add('R_P1');
    if (variants.absentRPCom) {
      warnings.push(
        'Right fetal PCA requires a patent right PCom trunk — keeping R PCom active for fetal flow.'
      );
    }
  } else if (variants.absentRPCom) {
    absent.add('R_PCOM');
  }

  const candidates: GraphEdge[] = [
    { vessel: 'L_ICA', a: 'SRC_L_ICA', b: 'L_ICA_TERM' },
    { vessel: 'R_ICA', a: 'SRC_R_ICA', b: 'R_ICA_TERM' },
    { vessel: 'L_A1', a: 'L_ICA_TERM', b: 'L_A1_A2' },
    { vessel: 'R_A1', a: 'R_ICA_TERM', b: 'R_A1_A2' },
    { vessel: 'ACOM', a: 'L_A1_A2', b: 'R_A1_A2', isCollateralLink: true },
    { vessel: 'L_M1', a: 'L_ICA_TERM', b: 'L_M1_BIF' },
    { vessel: 'R_M1', a: 'R_ICA_TERM', b: 'R_M1_BIF' },
    {
      vessel: 'L_PCOM',
      a: 'L_ICA_TERM',
      b: 'L_P1_P2',
      isCollateralLink: !variants.leftFetalPCA,
    },
    {
      vessel: 'R_PCOM',
      a: 'R_ICA_TERM',
      b: 'R_P1_P2',
      isCollateralLink: !variants.rightFetalPCA,
    },
    { vessel: 'L_VERT', a: 'SRC_L_VERT', b: 'VB_JUNC' },
    { vessel: 'R_VERT', a: 'SRC_R_VERT', b: 'VB_JUNC' },
    { vessel: 'BASILAR', a: 'VB_JUNC', b: 'BAS_TOP' },
    { vessel: 'L_P1', a: 'BAS_TOP', b: 'L_P1_P2' },
    { vessel: 'R_P1', a: 'BAS_TOP', b: 'R_P1_P2' },
  ];

  const edges = candidates.filter(
    (e) => !absent.has(e.vessel) && e.vessel !== occluded
  );
  return { edges, absent, warnings };
}

function bfsReachable(
  edges: GraphEdge[],
  allowCollateral: boolean
): Set<JunctionId> {
  const visited = new Set<JunctionId>(BASE_SOURCES);
  const queue: JunctionId[] = [...BASE_SOURCES];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const edge of edges) {
      if (!allowCollateral && edge.isCollateralLink) continue;
      if (edge.a === cur && !visited.has(edge.b)) {
        visited.add(edge.b);
        queue.push(edge.b);
      } else if (edge.b === cur && !visited.has(edge.a)) {
        visited.add(edge.a);
        queue.push(edge.a);
      }
    }
  }
  return visited;
}

function initStatusMap(absent: Set<VesselId>): Record<VesselId, VesselFlowStatus> {
  const map = {} as Record<VesselId, VesselFlowStatus>;
  for (const id of ALL_VESSEL_IDS) {
    map[id] = absent.has(id) ? 'absent' : 'normal';
  }
  return map;
}

function labelsFromIds(ids: Set<number>, dict: Record<number, string>): string[] {
  return [...ids]
    .sort((a, b) => a - b)
    .map((id) => dict[id] ?? `Territory ${id}`);
}

function sideWord(side: 'L' | 'R'): string {
  return side === 'L' ? 'Left' : 'Right';
}

function contraWord(side: 'L' | 'R'): string {
  return side === 'L' ? 'Right' : 'Left';
}

function dominantCorticalDeficit(side: 'L' | 'R'): string {
  return side === 'L'
    ? 'Aphasia (expressive/Broca, receptive/Wernicke, or global — dominant hemisphere in most patients)'
    : 'Hemispatial neglect & anosognosia (non-dominant hemisphere in most patients)';
}

function buildSyndromeCopy(
  vessel: VesselId | null,
  infarcted: Set<number>,
  atRisk: Set<number>,
  watershed: Set<number>,
  variants: CoWVariants,
  collaterals: SimulationConfig['collaterals'],
  mapMmHg: number
): {
  title: string;
  summary: string;
  deficits: string[];
  mechanism: string;
} {
  if (!vessel) {
    if (watershed.size > 0) {
      return {
        title: 'Global Systemic Hypoperfusion (Watershed)',
        summary: `Low mean arterial pressure (MAP ${mapMmHg} mmHg) with ${collaterals} collateral reserve reduces perfusion pressure at the distal junctions between major vascular territories.`,
        deficits: [
          'Bilateral proximal arm/leg weakness ("man-in-the-barrel" in ACA–MCA border zone)',
          'Visual/visuospatial disturbance or cortical blindness (MCA–PCA border zone)',
          'Subcortical executive slowing / confusion (internal deep border zone)',
        ],
        mechanism:
          'No single artery is occluded; border-zone voxels (3 mm morphological junctions between ACA, MCA, PCA, and deep perforators) are highlighted in gold.',
      };
    }
    return {
      title: 'Patent Circle of Willis',
      summary:
        'All arterial segments and territories are perfused. Click any vessel in the schematic or dropdown to drop a thrombus.',
      deficits: [],
      mechanism: 'Baseline normal perfusion across ACA, MCA, PCA, and vertebrobasilar trees.',
    };
  }

  const meta = VESSEL_SEGMENTS[vessel];

  if (vessel === 'L_ICA' || vessel === 'R_ICA') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    const hasAca = infarcted.has(side === 'L' ? 1 : 2);
    const hasMcaInf = infarcted.has(side === 'L' ? 7 : 8);
    const hasMcaRisk = atRisk.has(side === 'L' ? 7 : 8);
    const hasPca = infarcted.has(side === 'L' ? 19 : 20);
    const fetal = side === 'L' ? variants.leftFetalPCA : variants.rightFetalPCA;
    const noAcom = variants.absentACom;
    const noPcom = side === 'L' ? variants.absentLPCom : variants.absentRPCom;

    if (!hasAca && !hasMcaInf && !hasMcaRisk && !hasPca) {
      return {
        title: `${sideWord(side)} ICA Occlusion — CoW Compensated`,
        summary: `Complete Circle of Willis (patent ACom + ${sideWord(side)} PCom) with good collaterals and MAP ${mapMmHg} mmHg maintains adequate cross-flow to the ${sideWord(side)} hemisphere.`,
        deficits: [
          'May remain asymptomatic or cause transient ischemic attacks (amaurosis fugax if ophthalmic artery involved)',
          'Hemodynamic risk rises sharply if blood pressure drops or collateral channels narrow',
        ],
        mechanism:
          'Antegrade flow from the contralateral ICA via ACom and from the basilar via PCom bypasses the occluded ICA.',
      };
    }

    const parts: string[] = [];
    if (hasAca) parts.push('ACA');
    if (hasMcaInf) parts.push('MCA');
    else if (hasMcaRisk) parts.push('MCA (at-risk)');
    if (hasPca) parts.push('PCA');

    const deficits: string[] = [];
    if (hasMcaInf || hasMcaRisk) {
      deficits.push(`${contra} face/arm-predominant hemiparesis & sensory loss`);
      deficits.push(dominantCorticalDeficit(side));
      deficits.push(`Gaze preference toward the ${sideWord(side).toLowerCase()} lesion`);
    }
    if (hasAca) {
      deficits.push(`${contra} lower-extremity weakness & abulia (ACA territory)`);
    }
    if (hasPca) {
      deficits.push(`${contra} homonymous hemianopia (fetal PCA supplied off occluded ICA)`);
    }

    const variantCause = [
      noAcom ? 'absent ACom' : null,
      fetal ? `${sideWord(side)} fetal PCA` : noPcom ? `absent ${sideWord(side)} PCom` : null,
    ]
      .filter(Boolean)
      .join(' + ');

    return {
      title: `${sideWord(side)} ICA Occlusion (${parts.join(' + ')})`,
      summary: hasPca && hasAca && hasMcaInf
        ? `Pan-hemispheric ${sideWord(side)} infarction involving ACA, MCA, and fetal PCA beds.`
        : `Downstream ischemia across ${parts.join(', ')} due to insufficient Circle of Willis bypass.`,
      deficits,
      mechanism: variantCause
        ? `CoW variant (${variantCause}) prevents full collateral compensation; MAP ${mapMmHg} mmHg, collaterals: ${collaterals}.`
        : `Collateral status (${collaterals}) or MAP (${mapMmHg} mmHg) is insufficient to sustain the large ${sideWord(side)} ICA bed.`,
    };
  }

  if (vessel === 'L_M1' || vessel === 'R_M1') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    return {
      title: `${sideWord(side)} M1 (Complete MCA) Occlusion`,
      summary: `Blocks both deep lateral lenticulostriate perforators and the superior/inferior cortical M2 divisions of the ${sideWord(side)} hemisphere.`,
      deficits: [
        `${contra} face, arm, and leg weakness (dense hemiplegia via internal capsule + cortex)`,
        `${contra} hemisensory loss & homonymous hemianopia`,
        dominantCorticalDeficit(side),
        `Ipsilateral gaze deviation ("looking toward the lesion")`,
      ],
      mechanism:
        'MCA is an end-artery distal to the Circle of Willis — CoW variants cannot bypass an M1 clot; survival of penumbra depends on leptomeningeal collaterals and MAP.',
    };
  }

  if (vessel === 'L_M2_SUP' || vessel === 'R_M2_SUP') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    return {
      title: `${sideWord(side)} MCA Superior Division (M2)`,
      summary: `Affects lateral frontal, anterior parietal, and insular cortex (sparing deep lenticulostriates and inferior temporal lobe).`,
      deficits: [
        `${contra} face and arm weakness/sensory loss (lower face > leg)`,
        side === 'L'
          ? 'Expressive (Broca) aphasia — nonfluent speech with relatively preserved comprehension'
          : 'Contralateral motor/hemispatial neglect',
      ],
      mechanism: 'Distal M2 end-arterial branch occlusion; no Circle of Willis bypass.',
    };
  }

  if (vessel === 'L_M2_INF' || vessel === 'R_M2_INF') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    return {
      title: `${sideWord(side)} MCA Inferior Division (M2)`,
      summary: `Affects lateral temporal and parieto-occipital association cortex (motor strip typically spared).`,
      deficits: [
        `${contra} superior quadrantanopia or homonymous hemianopia (optic radiations)`,
        side === 'L'
          ? 'Receptive (Wernicke) aphasia — fluent speech with impaired comprehension'
          : 'Constructional apraxia and visuospatial neglect',
      ],
      mechanism: 'Distal M2 end-arterial branch occlusion; motor strength often spared.',
    };
  }

  if (vessel === 'L_LENT' || vessel === 'R_LENT') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    return {
      title: `${sideWord(side)} Lateral Lenticulostriate Infarct`,
      summary: `End-arterial perforators supplying the putamen, caudate body, and dorsal internal capsule.`,
      deficits: [
        `Pure motor hemiparesis (${contra} face/arm/leg, often without cortical signs)`,
        'Classic lacunar syndrome (hypertensive lipohyalinosis or branch atheroma)',
      ],
      mechanism: 'Penetrating end-arteries off M1 with no anastomotic rescue.',
    };
  }

  if (vessel === 'L_A1' || vessel === 'R_A1') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    const a2Infarcted = infarcted.has(side === 'L' ? 1 : 2);
    return {
      title: a2Infarcted
        ? `${sideWord(side)} A1 Occlusion (Absent ACom)`
        : `${sideWord(side)} A1 Occlusion (A2 Spared via ACom)`,
      summary: a2Infarcted
        ? `Because the ACom is absent, both medial lenticulostriate perforators and the entire ${sideWord(side)} ACA (A2) cortical territory infarct.`
        : `Patent ACom rescues the distal ${sideWord(side)} A2 cortical bed; only deep medial lenticulostriate / Heubner perforators directly off A1 are lost.`,
      deficits: a2Infarcted
        ? [
            `${contra} leg-predominant weakness & sensory loss`,
            'Abulia, apathy, and grasp/frontal release signs',
            `${contra} face/arm/caudate involvement (medial lenticulostriate / Heubner)`,
          ]
        : [
            `Subtle ${contra} face/arm weakness or dysarthria (recurrent artery of Heubner / caudate head)`,
            `Medial frontal cortex (${sideWord(side)} A2) spared by contralateral ICA cross-flow`,
          ],
      mechanism: a2Infarcted
        ? 'Absent ACom eliminates cross-filling from the contralateral A1.'
        : 'Patent ACom conducts retrograde/cross-hemisphere flow to the distal A2 segment.',
    };
  }

  if (vessel === 'L_A2' || vessel === 'R_A2') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    return {
      title: `${sideWord(side)} A2 (Distal ACA) Occlusion`,
      summary: `Infarcts the medial frontal lobe, paracentral lobule, and anterior cingulate cortex.`,
      deficits: [
        `${contra} lower-extremity predominant weakness and sensory loss`,
        'Abulia, akinesia, urinary incontinence, or frontal release reflexes',
      ],
      mechanism: 'Post-communicating ACA occlusion — cannot be bypassed by ACom.',
    };
  }

  if (vessel === 'L_P1' || vessel === 'R_P1') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    const p2Infarcted = infarcted.has(side === 'L' ? 17 : 18);
    return {
      title: p2Infarcted
        ? `${sideWord(side)} P1 Occlusion (Absent PCom)`
        : `${sideWord(side)} P1 Occlusion (P2 Spared via PCom)`,
      summary: p2Infarcted
        ? `Absent ${sideWord(side)} PCom removes anterior backup, causing both thalamic perforator and occipital/temporal PCA infarction.`
        : `Patent ${sideWord(side)} PCom maintains distal P2 perfusion to visual cortex; direct P1 thalamoperforators are infarcted.`,
      deficits: p2Infarcted
        ? [
            `${contra} homonymous hemianopia (calcarine cortex)`,
            `${contra} hemisensory loss / thalamic pain risk (Dejerine–Roussy)`,
            'Possible memory impairment if medial temporal lobe involved',
          ]
        : [
            `${contra} hemisensory deficit (thalamic perforators)`,
            'Primary visual cortex (P2) spared via ipsilateral PCom',
          ],
      mechanism: p2Infarcted
        ? `Absent ${sideWord(side)} PCom isolates the distal PCA from the ICA.`
        : `Ipsilateral PCom supplies collateral antegrade flow into the P2 segment.`,
    };
  }

  if (vessel === 'L_P2' || vessel === 'R_P2') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    return {
      title: `${sideWord(side)} P2 (Distal PCA) Occlusion`,
      summary: `Infarcts the inferomedial temporal lobe and occipital/calcarine visual cortex.`,
      deficits: [
        `${contra} homonymous hemianopia (often with macular sparing)`,
        side === 'L'
          ? 'Alexia without agraphia if splenium of corpus callosum is involved'
          : 'Prosopagnosia or visuospatial disturbance (if bilateral/non-dominant)',
      ],
      mechanism: 'Post-communicating PCA occlusion — distal to the PCom collateral junction.',
    };
  }

  if (vessel === 'BASILAR') {
    const lP2Inf = infarcted.has(17);
    const rP2Inf = infarcted.has(18);
    const p2Text =
      lP2Inf && rP2Inf
        ? 'Both PCAs also lose inflow (absent bilateral PComs).'
        : lP2Inf || rP2Inf
          ? `One PCA (${lP2Inf ? 'L' : 'R'}) infarcts while the other is rescued via a patent PCom.`
          : 'Bilateral PComs rescue the distal PCA cortical territories.';
    return {
      title: 'Basilar Artery Occlusion',
      summary: `Neurologic emergency affecting pons, midbrain, superior cerebellum, and inferior cerebellar/AICA territory. ${p2Text}`,
      deficits: [
        'Quadriparesis / locked-in syndrome (ventral pons) or coma (rostral tegmentum)',
        'Bilateral cranial nerve palsies, gaze palsies, skew deviation, dysarthria',
        'Severe cerebellar ataxia / vertigo; cortical blindness if PCAs uncompensated',
      ],
      mechanism:
        'Blocks the primary posterior-fossa trunk; only bilateral PComs can rescue distal P2 segments.',
    };
  }

  if (vessel === 'L_VERT' || vessel === 'R_VERT') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    return {
      title: `${sideWord(side)} Vertebral (V4) Occlusion`,
      summary: `Contralateral vertebral keeps the basilar artery perfused, while the ${sideWord(side)} PICA / lateral medullary territory infarcts.`,
      deficits: [
        'Lateral medullary (Wallenberg) syndrome: vertigo, nystagmus, hoarseness, dysphagia',
        `${sideWord(side)} Horner syndrome & ipsilateral facial pain/temp loss`,
        `${contra} body pain/temp loss + ipsilateral cerebellar ataxia`,
      ],
      mechanism:
        'Paired vertebral junction rescues the basilar artery, leaving the ipsilateral PICA origin vulnerable.',
    };
  }

  if (vessel === 'L_SCA' || vessel === 'R_SCA') {
    const side = meta.side as 'L' | 'R';
    return {
      title: `${sideWord(side)} Superior Cerebellar Artery (SCA)`,
      summary: `Infarcts the superior cerebellar hemisphere, vermis, and dentate nucleus.`,
      deficits: [
        `${sideWord(side)} limb ataxia and dysmetria`,
        'Prominent dysarthria, gait instability, nausea/vomiting',
        'Monitor for mass effect on the fourth ventricle in large infarcts',
      ],
      mechanism: 'Distal basilar cerebellar branch occlusion.',
    };
  }

  if (vessel === 'L_PICA' || vessel === 'R_PICA' || vessel === 'L_AICA' || vessel === 'R_AICA') {
    const side = meta.side as 'L' | 'R';
    const contra = contraWord(side);
    const isAica = vessel.endsWith('AICA');
    return {
      title: isAica
        ? `${sideWord(side)} AICA Territory Occlusion`
        : `${sideWord(side)} PICA Territory Occlusion`,
      summary: isAica
        ? `Lateral inferior pons & anterior-inferior cerebellum (mapped to combined inferior cerebellar ID ${side === 'L' ? 29 : 30} in JHU Atlas_182).`
        : `Lateral medulla & inferior cerebellum (mapped to combined inferior cerebellar ID ${side === 'L' ? 29 : 30} in JHU Atlas_182).`,
      deficits: isAica
        ? [
            'Vertigo, ipsilateral hearing loss / tinnitus (labyrinthine artery)',
            `${sideWord(side)} facial palsy (CN VII) & facial sensory loss`,
            `${sideWord(side)} ataxia + ${contra} body pain/temp loss`,
          ]
        : [
            'Vertigo, dysphagia, hoarseness, hiccups (nucleus ambiguus)',
            `${sideWord(side)} Horner syndrome & facial pain/temp loss`,
            `${sideWord(side)} ataxia + ${contra} body pain/temp loss`,
          ],
      mechanism: 'Inferior cerebellar branch occlusion (note: JHU Atlas combines PICA + AICA in one parcel).',
    };
  }

  // Communicating arteries
  return {
    title: `${meta.name} Occlusion`,
    summary:
      infarcted.size > 0
        ? `Because this segment serves as the primary fetal trunk to the ${sideWord(meta.side as 'L' | 'R')} PCA, occlusion causes downstream PCA infarction.`
        : 'With both ICAs and the basilar artery patent, isolated occlusion of a communicating artery typically causes no resting infarct, though it eliminates future collateral reserve.',
    deficits:
      infarcted.size > 0
        ? [`${contraWord(meta.side as 'L' | 'R')} homonymous hemianopia (fetal PCA bed)`]
        : ['Usually clinically silent at baseline; reduced Circle of Willis redundancy'],
    mechanism:
      infarcted.size > 0
        ? 'Fetal PCA variant makes the PCom an end-arterial trunk rather than a redundant bridge.'
        : 'Primary antegrade trunks remain patent on both sides.',
  };
}

/**
 * Deterministic graph-based Circle of Willis reachability + simplified perfusion/watershed model.
 * Educational schematic — NOT patient-specific hemodynamics.
 */
export function simulateOcclusion(config: SimulationConfig): SimulationResult {
  const { occludedVessel, variants, collaterals, perfusionMapMmHg } = config;
  const { edges, absent, warnings } = buildActiveEdges(variants, occludedVessel);
  const vesselStatus = initStatusMap(absent);

  const infarctedSubIds = new Set<number>();
  const atRiskSubIds = new Set<number>();
  const sparedByCollateralSubIds = new Set<number>();
  const watershedZoneIds = new Set<number>();
  const sparedNotes: string[] = [];

  if (occludedVessel) {
    vesselStatus[occludedVessel] = 'occluded';
  }

  const directNodes = bfsReachable(edges, false);
  const fullNodes = bfsReachable(edges, true);

  const addWatershed = (zones: number[]) => {
    for (const z of zones) watershedZoneIds.add(z);
  };

  // Global systemic hypotension watershed (applies with or without a clot)
  const globalHypoThreshold = collaterals === 'poor' ? 75 : 70;
  if (perfusionMapMmHg < globalHypoThreshold) {
    addWatershed([1, 2, 3, 4, 5, 6]);
    if (perfusionMapMmHg < 60) {
      addWatershed([7, 8]);
    }
  }

  const markTerritories = (
    vessel: VesselId,
    target: 'infarct' | 'risk' | 'spared',
    flow: VesselFlowStatus
  ) => {
    if (vessel !== occludedVessel && !absent.has(vessel)) {
      vesselStatus[vessel] = flow;
    }
    const ids = VESSEL_SEGMENTS[vessel].territorySubIds;
    for (const id of ids) {
      if (target === 'infarct') {
        atRiskSubIds.delete(id);
        infarctedSubIds.add(id);
      } else if (target === 'risk' && !infarctedSubIds.has(id)) {
        atRiskSubIds.add(id);
      } else if (target === 'spared' && !infarctedSubIds.has(id) && !atRiskSubIds.has(id)) {
        sparedByCollateralSubIds.add(id);
      }
    }
  };

  if (occludedVessel === 'L_ICA' || occludedVessel === 'R_ICA') {
    const side: 'L' | 'R' = occludedVessel === 'L_ICA' ? 'L' : 'R';
    const isLeft = side === 'L';
    const a1: VesselId = isLeft ? 'L_A1' : 'R_A1';
    const a2: VesselId = isLeft ? 'L_A2' : 'R_A2';
    const m1: VesselId = isLeft ? 'L_M1' : 'R_M1';
    const lent: VesselId = isLeft ? 'L_LENT' : 'R_LENT';
    const m2s: VesselId = isLeft ? 'L_M2_SUP' : 'R_M2_SUP';
    const m2i: VesselId = isLeft ? 'L_M2_INF' : 'R_M2_INF';
    const p2: VesselId = isLeft ? 'L_P2' : 'R_P2';
    const pcom: VesselId = isLeft ? 'L_PCOM' : 'R_PCOM';
    const fetal = isLeft ? variants.leftFetalPCA : variants.rightFetalPCA;
    const acomPatent = !variants.absentACom;
    const nonFetalPcomPatent =
      !fetal && !(isLeft ? variants.absentLPCom : variants.absentRPCom);
    const bzSide = isLeft ? [1, 3, 5] : [2, 4, 6];

    // 1. ACA (A2 & medial LS) — ACom reliably rescues A2
    if (acomPatent) {
      markTerritories(a2, 'spared', 'collateral');
      markTerritories(a1, 'spared', 'collateral');
      sparedNotes.push(`${sideWord(side)} ACA (A2) spared via patent ACom cross-flow`);
    } else {
      markTerritories(a2, 'infarct', 'unperfused');
      markTerritories(a1, 'infarct', 'unperfused');
    }

    // 2. MCA + anterior choroidal (+ fetal PCA) — depends on CoW redundancy + collaterals + MAP
    const routeCount = (acomPatent ? 1 : 0) + (nonFetalPcomPatent ? 1 : 0);

    let mcaOutcome: 'infarct' | 'risk' | 'spared';
    if (routeCount === 0) {
      mcaOutcome = 'infarct';
    } else if (acomPatent && !nonFetalPcomPatent) {
      // Isolated ACom without non-fetal PCom backup: posterior rescue to the large MCA bed is lost
      mcaOutcome = 'infarct';
    } else if (!acomPatent && nonFetalPcomPatent) {
      // PCom alone provides partial backup when collaterals are good & BP preserved
      mcaOutcome =
        collaterals === 'good' && perfusionMapMmHg >= 80 ? 'risk' : 'infarct';
    } else {
      // Complete CoW: both ACom and non-fetal PCom patent
      if (collaterals === 'good' && perfusionMapMmHg >= 80) {
        mcaOutcome = 'spared';
      } else if (collaterals === 'poor' || perfusionMapMmHg < 65) {
        mcaOutcome = 'infarct';
      } else {
        mcaOutcome = 'risk';
      }
    }

    const mcaFlow: VesselFlowStatus =
      mcaOutcome === 'infarct' ? 'unperfused' : 'collateral';
    for (const v of [m1, lent, m2s, m2i]) {
      markTerritories(v, mcaOutcome, mcaFlow);
    }
    // Anterior choroidal arises off supraclinoid ICA (retrograde-rescued if CoW compensates)
    markTerritories(occludedVessel, mcaOutcome, 'occluded');

    if (fetal) {
      markTerritories(p2, mcaOutcome, mcaFlow);
      vesselStatus[pcom] = mcaFlow;
    }

    if (mcaOutcome === 'spared') {
      sparedNotes.push(
        `${sideWord(side)} MCA spared via complete Circle of Willis (ACom + ${sideWord(side)} PCom)`
      );
    } else if (mcaOutcome === 'risk' || collaterals !== 'good' || perfusionMapMmHg < 80) {
      addWatershed(bzSide);
    }
  } else if (occludedVessel === 'L_A1' || occludedVessel === 'R_A1') {
    const isLeft = occludedVessel === 'L_A1';
    const a2: VesselId = isLeft ? 'L_A2' : 'R_A2';
    const a2Node: JunctionId = isLeft ? 'L_A1_A2' : 'R_A1_A2';
    markTerritories(occludedVessel, 'infarct', 'occluded'); // medial LS always lost
    if (fullNodes.has(a2Node)) {
      markTerritories(a2, 'spared', 'collateral');
      sparedNotes.push(`${sideWord(isLeft ? 'L' : 'R')} A2 cortical territory spared via ACom`);
    } else {
      markTerritories(a2, 'infarct', 'unperfused');
    }
    if (collaterals !== 'good' || perfusionMapMmHg < 80) {
      addWatershed(isLeft ? [1] : [2]);
    }
  } else if (occludedVessel === 'L_P1' || occludedVessel === 'R_P1') {
    const isLeft = occludedVessel === 'L_P1';
    const p2: VesselId = isLeft ? 'L_P2' : 'R_P2';
    const p2Node: JunctionId = isLeft ? 'L_P1_P2' : 'R_P1_P2';
    const pcom: VesselId = isLeft ? 'L_PCOM' : 'R_PCOM';
    if (!absent.has(occludedVessel)) {
      markTerritories(occludedVessel, 'infarct', 'occluded'); // thalamoperforators
    }
    if (fullNodes.has(p2Node)) {
      markTerritories(p2, 'spared', 'collateral');
      vesselStatus[pcom] = 'collateral';
      sparedNotes.push(`${sideWord(isLeft ? 'L' : 'R')} P2 visual cortex spared via patent PCom`);
    } else {
      markTerritories(p2, 'infarct', 'unperfused');
    }
    if (collaterals !== 'good' || perfusionMapMmHg < 80) {
      addWatershed(isLeft ? [3] : [4]);
    }
  } else if (occludedVessel === 'BASILAR') {
    markTerritories('BASILAR', 'infarct', 'occluded');
    for (const v of ['L_SCA', 'R_SCA', 'L_AICA', 'R_AICA', 'L_P1', 'R_P1'] as VesselId[]) {
      if (!absent.has(v)) markTerritories(v, 'infarct', 'unperfused');
    }
    for (const side of ['L', 'R'] as const) {
      const p2: VesselId = side === 'L' ? 'L_P2' : 'R_P2';
      const p2Node: JunctionId = side === 'L' ? 'L_P1_P2' : 'R_P1_P2';
      const pcom: VesselId = side === 'L' ? 'L_PCOM' : 'R_PCOM';
      if (fullNodes.has(p2Node)) {
        markTerritories(p2, 'spared', 'collateral');
        vesselStatus[pcom] = 'collateral';
        sparedNotes.push(`${sideWord(side)} PCA (P2) spared via patent ${sideWord(side)} PCom`);
      } else {
        markTerritories(p2, 'infarct', 'unperfused');
      }
    }
    if (collaterals !== 'good' || perfusionMapMmHg < 80) {
      addWatershed([3, 4, 7, 8]);
    }
  } else if (occludedVessel === 'L_VERT' || occludedVessel === 'R_VERT') {
    const isLeft = occludedVessel === 'L_VERT';
    const pica: VesselId = isLeft ? 'L_PICA' : 'R_PICA';
    markTerritories(pica, 'infarct', 'unperfused');
    if (directNodes.has('VB_JUNC')) {
      sparedNotes.push(
        `Basilar artery stays perfused via contralateral ${contraWord(isLeft ? 'L' : 'R')} vertebral artery`
      );
    } else {
      markTerritories('BASILAR', 'infarct', 'unperfused');
    }
    if (collaterals !== 'good' || perfusionMapMmHg < 80) {
      addWatershed(isLeft ? [7] : [8]);
    }
  } else if (occludedVessel === 'L_M1' || occludedVessel === 'R_M1') {
    const isLeft = occludedVessel === 'L_M1';
    for (const v of (isLeft
      ? ['L_M1', 'L_LENT', 'L_M2_SUP', 'L_M2_INF']
      : ['R_M1', 'R_LENT', 'R_M2_SUP', 'R_M2_INF']) as VesselId[]) {
      markTerritories(v, 'infarct', v === occludedVessel ? 'occluded' : 'unperfused');
    }
    if (collaterals !== 'good' || perfusionMapMmHg < 80) {
      addWatershed(isLeft ? [1, 3, 5] : [2, 4, 6]);
    }
  } else if (occludedVessel === 'L_PCOM' || occludedVessel === 'R_PCOM') {
    const isLeft = occludedVessel === 'L_PCOM';
    const p2Node: JunctionId = isLeft ? 'L_P1_P2' : 'R_P1_P2';
    const p2: VesselId = isLeft ? 'L_P2' : 'R_P2';
    if (!fullNodes.has(p2Node)) {
      markTerritories(p2, 'infarct', 'unperfused');
    }
  } else if (occludedVessel && occludedVessel !== 'ACOM') {
    // End-arterial branches: M2 sup/inf, lenticulostriates, A2, P2, SCA, PICA, AICA
    markTerritories(occludedVessel, 'infarct', 'occluded');
    if (collaterals !== 'good' || perfusionMapMmHg < 80) {
      if (occludedVessel === 'L_A2') addWatershed([1]);
      if (occludedVessel === 'R_A2') addWatershed([2]);
      if (occludedVessel === 'L_M2_SUP' || occludedVessel === 'L_M2_INF') addWatershed([1, 3]);
      if (occludedVessel === 'R_M2_SUP' || occludedVessel === 'R_M2_INF') addWatershed([2, 4]);
      if (occludedVessel === 'L_LENT') addWatershed([5]);
      if (occludedVessel === 'R_LENT') addWatershed([6]);
      if (occludedVessel === 'L_P2') addWatershed([3]);
      if (occludedVessel === 'R_P2') addWatershed([4]);
      if (occludedVessel === 'L_SCA' || occludedVessel === 'L_PICA' || occludedVessel === 'L_AICA') {
        addWatershed([7]);
      }
      if (occludedVessel === 'R_SCA' || occludedVessel === 'R_PICA' || occludedVessel === 'R_AICA') {
        addWatershed([8]);
      }
    }
  }

  // Flag any non-occluded communicating vessel carrying collateral flow
  if (occludedVessel && vesselStatus.ACOM === 'normal' && !absent.has('ACOM')) {
    if (occludedVessel === 'L_ICA' || occludedVessel === 'R_ICA' || occludedVessel === 'L_A1' || occludedVessel === 'R_A1') {
      vesselStatus.ACOM = 'collateral';
    }
  }

  const copy = buildSyndromeCopy(
    occludedVessel,
    infarctedSubIds,
    atRiskSubIds,
    watershedZoneIds,
    variants,
    collaterals,
    perfusionMapMmHg
  );

  const isActive = occludedVessel !== null || watershedZoneIds.size > 0;

  return {
    isActive,
    occludedVessel,
    vesselStatus,
    infarctedSubIds,
    atRiskSubIds,
    sparedByCollateralSubIds,
    watershedZoneIds,
    infarctedLabels: labelsFromIds(infarctedSubIds, SUB_TERRITORY_NAMES),
    atRiskLabels: labelsFromIds(atRiskSubIds, SUB_TERRITORY_NAMES),
    watershedLabels: labelsFromIds(watershedZoneIds, BORDER_ZONE_NAMES),
    sparedNotes,
    syndromeTitle: copy.title,
    syndromeSummary: copy.summary,
    keyDeficits: copy.deficits,
    mechanismNote: copy.mechanism,
    variantWarnings: warnings,
  };
}
