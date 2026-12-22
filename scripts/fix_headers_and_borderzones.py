"""Fix discrete-label NIfTI headers and generate BorderZone_182.nii.gz."""

import os
import nibabel as nib
import numpy as np
from scipy.ndimage import binary_dilation, generate_binary_structure

MNI_PATH = "public/data/MNI152_T1_1mm_brain.nii.gz"
LABEL_FILES = [
    "public/data/ArterialAtlas_level2_182.nii.gz",
    "public/data/ArterialAtlas_182.nii.gz",
    "public/data/HarvardOxford_maxprob_182.nii.gz",
]

mni = nib.load(MNI_PATH)
mni_aff = mni.affine.copy()


def build_label_header() -> nib.Nifti1Header:
    hdr = mni.header.copy()
    hdr.set_data_dtype(np.uint8)
    hdr.set_slope_inter(1.0, 0.0)
    hdr["cal_min"] = 0.0
    hdr["cal_max"] = 0.0
    hdr["intent_code"] = 1002  # NIFTI_INTENT_LABEL
    hdr["descrip"] = b"Discrete label atlas (MNI152 1mm LAS)"
    return hdr


def save_label_nifti(data: np.ndarray, path: str) -> None:
    arr = np.asarray(data, dtype=np.uint8)
    assert arr.shape == (182, 218, 182), f"Unexpected shape {arr.shape} for {path}"
    hdr = build_label_header()
    img = nib.Nifti1Image(arr, mni_aff, hdr)
    img.set_qform(mni_aff, code=4)
    img.set_sform(mni_aff, code=4)
    # Write to temp path then replace atomically
    tmp = path + ".tmp.nii.gz"
    nib.save(img, tmp)
    os.replace(tmp, path)
    print(f"Saved clean label volume: {path} ({os.path.getsize(path):,} bytes)")


for path in LABEL_FILES:
    img = nib.load(path)
    arr = np.round(np.asarray(img.dataobj)).astype(np.uint8)
    save_label_nifti(arr, path)

# Build real morphological border-zone volume from verified ArterialAtlas L1 & L2
l2 = np.asarray(nib.load("public/data/ArterialAtlas_level2_182.nii.gz").dataobj)
l1 = np.asarray(nib.load("public/data/ArterialAtlas_182.nii.gz").dataobj)
parenchyma = (l2 >= 1) & (l2 <= 8)

struct6 = generate_binary_structure(3, 1)


def dilate3(mask: np.ndarray) -> np.ndarray:
    return binary_dilation(mask, structure=struct6, iterations=3)


border = np.zeros_like(l2, dtype=np.uint8)

# 1-2: Cortical ACA-MCA border zones (L / R)
bz_l_aca_mca = dilate3(l2 == 1) & dilate3(l2 == 3) & parenchyma
bz_r_aca_mca = dilate3(l2 == 2) & dilate3(l2 == 4) & parenchyma

# 3-4: Cortical MCA-PCA border zones (L / R)
bz_l_mca_pca = dilate3(l2 == 3) & dilate3(l2 == 5) & parenchyma
bz_r_mca_pca = dilate3(l2 == 4) & dilate3(l2 == 6) & parenchyma

# 5-6: Internal (deep) MCA cortical vs. lenticulostriate perforator border zones (L / R)
bz_l_int = (
    dilate3(np.isin(l1, [7, 9, 11, 13, 15]))
    & dilate3(np.isin(l1, [3, 5]))
    & parenchyma
)
bz_r_int = (
    dilate3(np.isin(l1, [8, 10, 12, 14, 16]))
    & dilate3(np.isin(l1, [4, 6]))
    & parenchyma
)

# 7-8: Cerebellar SCA vs. inferior cerebellar (PICA/AICA) border zones (L / R)
bz_l_cb = dilate3(l1 == 27) & dilate3(l1 == 29) & parenchyma
bz_r_cb = dilate3(l1 == 28) & dilate3(l1 == 30) & parenchyma

# Assign in priority order (internal last? No, cortical first then internal/cerebellar don't overlap much)
assignments = [
    (1, bz_l_aca_mca),
    (2, bz_r_aca_mca),
    (3, bz_l_mca_pca),
    (4, bz_r_mca_pca),
    (5, bz_l_int),
    (6, bz_r_int),
    (7, bz_l_cb),
    (8, bz_r_cb),
]
for zone_id, mask in assignments:
    border[mask & (border == 0)] = zone_id
    print(f"  BorderZone ID {zone_id}: raw={int(mask.sum()):6d}, assigned={int((border == zone_id).sum()):6d}")

save_label_nifti(border, "public/data/BorderZone_182.nii.gz")
