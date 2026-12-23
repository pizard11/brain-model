"""Prepare MNI152-aligned CT (Rorden et al. 2012) and Vascular MRA (Mouches & Forkert 2019) volumes.

Target space (exact match to public/data/MNI152_T1_1mm_brain.nii.gz):
  shape = (182, 218, 182), zooms = (1.0, 1.0, 1.0), axcodes = ('L', 'A', 'S')
  qform_code = 4, sform_code = 4, scl_slope = 1.0, scl_inter = 0.0
  affine = [[-1, 0, 0, 90], [0, 1, 0, -126], [0, 0, 1, -72], [0, 0, 0, 1]]
"""

import os
import nibabel as nib
import numpy as np
from scipy.ndimage import affine_transform, binary_dilation, map_coordinates

SCRATCH = r"C:\Users\pizar\.gemini\antigravity\brain\31d627f3-36a4-4045-aaf5-46aa969336ee\scratch"
TARGET_SHAPE = (182, 218, 182)
TARGET_AFFINE = np.array(
    [
        [-1.0, 0.0, 0.0, 90.0],
        [0.0, 1.0, 0.0, -126.0],
        [0.0, 0.0, 1.0, -72.0],
        [0.0, 0.0, 0.0, 1.0],
    ],
    dtype=np.float64,
)

# Load reference MNI152 T1 brain mask for alignment QA
t1_img = nib.load("public/data/MNI152_T1_1mm_brain.nii.gz")
t1_data = np.asarray(t1_img.dataobj)
brain_mask = t1_data > 0
assert t1_img.shape == TARGET_SHAPE
assert np.allclose(t1_img.affine, TARGET_AFFINE)


def set_mni_header(img: nib.Nifti1Image, cal_min: float, cal_max: float) -> nib.Nifti1Image:
    hdr = img.header
    hdr.set_zooms((1.0, 1.0, 1.0))
    hdr.set_xyzt_units("mm")
    hdr["scl_slope"] = 1.0
    hdr["scl_inter"] = 0.0
    hdr["cal_min"] = float(cal_min)
    hdr["cal_max"] = float(cal_max)
    hdr["intent_code"] = 0
    img.set_qform(TARGET_AFFINE, code=4)
    img.set_sform(TARGET_AFFINE, code=4)
    return img


def prepare_ct() -> None:
    src_path = os.path.join(SCRATCH, "scct_unsmooth.nii")
    out_path = "public/data/MNI152_CT_182.nii.gz"

    src = nib.load(src_path)
    src_data = np.asarray(src.get_fdata(dtype=np.float64))
    src_data = np.nan_to_num(src_data, nan=-1024.0, posinf=3000.0, neginf=-1024.0)

    print("=== PREPARING CT (scct_unsmooth.nii -> MNI152_CT_182.nii.gz) ===")
    print(f"  src shape={src.shape}, axcodes={nib.aff2axcodes(src.affine)}")
    print(f"  src range=[{src_data.min():.1f}, {src_data.max():.1f}] HU (already Hounsfield Units)")

    # Exact world-coordinate transform: map target voxel coords -> source voxel coords
    xform = np.linalg.inv(src.affine) @ TARGET_AFFINE
    matrix = xform[:3, :3]
    offset = xform[:3, 3]
    print(f"  resample matrix diag={np.diag(matrix).tolist()}, offset={offset.tolist()}")

    # Order 1 linear avoids Gibbs ringing at crisp skull/air edges
    resampled = affine_transform(
        src_data,
        matrix=matrix,
        offset=offset,
        output_shape=TARGET_SHAPE,
        order=1,
        mode="constant",
        cval=-1000.0,
    )
    ct_i16 = np.clip(np.rint(resampled), -1024, 3071).astype(np.int16)

    out_img = nib.Nifti1Image(ct_i16, TARGET_AFFINE)
    set_mni_header(out_img, cal_min=0.0, cal_max=80.0)
    nib.save(out_img, out_path)

    # Alignment & HU QA
    inside = ct_i16[brain_mask]
    in_soft = np.mean((inside >= -10) & (inside <= 90))
    pcts = np.percentile(inside, [1, 5, 25, 50, 75, 95, 99])

    outer_ring = binary_dilation(brain_mask, iterations=12) & ~binary_dilation(brain_mask, iterations=1)
    ring_vals = ct_i16[outer_ring]
    bone_frac = np.mean(ring_vals >= 300)
    ring_p95 = float(np.percentile(ring_vals, 95))
    ring_p99 = float(np.percentile(ring_vals, 99))

    # Left vs Right hemisphere mean HU inside brain (X < 0 vs X > 0 in MNI; i > 90 is L, i < 90 is R in LAS)
    # Use exact coordinate check
    left_hu = float(np.mean(ct_i16[91:, :, :][brain_mask[91:, :, :]]))
    right_hu = float(np.mean(ct_i16[:90, :, :][brain_mask[:90, :, :]]))

    # CSF check inside lateral ventricles (ArterialAtlas_level2 IDs 9 & 10)
    l2_img = nib.load("public/data/ArterialAtlas_level2_182.nii.gz")
    l2_data = np.asarray(l2_img.dataobj)
    vent_hu = float(np.median(ct_i16[(l2_data == 9) | (l2_data == 10)]))

    # Air corner check
    air_hu = float(np.median(ct_i16[:15, :15, :15]))

    # Brain parenchyma check inside cortical mask (exclude ventricles)
    paren_hu = float(np.median(ct_i16[brain_mask & (l2_data >= 1) & (l2_data <= 8)]))

    # Verify flip orientation: compare brain-mask overlap correlation vs X-flipped CT
    soft_mask = (ct_i16 >= -10) & (ct_i16 <= 90)
    dice_normal = 2 * np.sum(soft_mask & brain_mask) / (np.sum(soft_mask) + np.sum(brain_mask))
    soft_xflip = soft_mask[::-1, :, :]
    dice_xflip = 2 * np.sum(soft_xflip & brain_mask) / (np.sum(soft_xflip) + np.sum(brain_mask))

    # Also test asymmetry correlation against MNI152 T1 (weak but directional)
    print(f"  saved: {out_path} ({os.path.getsize(out_path) / (1024*1024):.2f} MB)")
    print(f"  air corner median HU={air_hu:.1f}")
    print(f"  ventricle (L2 9/10) median HU={vent_hu:.1f}")
    print(f"  parenchyma (L2 1..8) median HU={paren_hu:.1f}")
    print(f"  inside MNI brain mask pcts [1,5,25,50,75,95,99]={np.round(pcts, 1).tolist()}")
    print(f"  fraction inside MNI brain mask in [-10, 90] HU={in_soft*100:.2f}%")
    print(f"  outer skull ring: frac>=300 HU={bone_frac*100:.2f}%, p95={ring_p95:.1f} HU, p99={ring_p99:.1f} HU, max={int(ring_vals.max())} HU")
    print(f"  L/R mean HU inside brain: L={left_hu:.2f}, R={right_hu:.2f}")
    print(f"  Dice(soft CT vs MNI brain): normal={dice_normal:.4f}, X-flip={dice_xflip:.4f}")


def prepare_vascular() -> None:
    src_path = os.path.join(SCRATCH, "vesselProbabilities.nii.gz")
    out_dir = "public/data/vascular"
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "MNI152_Vascular_MRA_182.nii.gz")

    src = nib.load(src_path)
    src_data = np.asarray(src.get_fdata(dtype=np.float32))
    src_data = np.nan_to_num(src_data, nan=0.0, posinf=100.0, neginf=0.0)

    print("\n=== PREPARING VASCULAR MRA (vesselProbabilities.nii.gz -> MNI152_Vascular_MRA_182.nii.gz) ===")
    print(f"  src shape={src.shape}, zooms={tuple(float(z) for z in src.header.get_zooms())}, axcodes={nib.aff2axcodes(src.affine)}")
    print(f"  src affine={np.round(src.affine, 3).tolist()}")
    print(f"  src range=[{float(src_data.min()):.3f}, {float(src_data.max()):.3f}] (expected 0..100%)")

    # Normalize to 0..100 if needed (here already 0..100)
    if float(src_data.max()) <= 1.01:
        src_data *= 100.0

    # Exact sub-voxel max pooling across 8 corners (±0.25 mm around each 1 mm target voxel center)
    # Using exact world affine mapping: inv(src_aff) @ TARGET_AFFINE
    xform = np.linalg.inv(src.affine) @ TARGET_AFFINE
    # Check if exact 2x aligned block grid (fast & exact!)
    expected_2x = np.array(
        [
            [2.0, 0.0, 0.0, 0.5],
            [0.0, 2.0, 0.0, 0.5],
            [0.0, 0.0, 2.0, 0.5],
            [0.0, 0.0, 0.0, 1.0],
        ]
    )
    if src.shape == (364, 436, 364) and np.allclose(xform, expected_2x, atol=1e-4):
        print("  exact 2x2x2 aligned sub-voxel grid detected -> exact block MAX pooling")
        pooled = src_data.reshape(182, 2, 218, 2, 182, 2).max(axis=(1, 3, 5))
    else:
        print(f"  general affine resample with 8-corner sub-voxel MAX pooling (xform={np.round(xform, 4).tolist()})")
        pooled = np.zeros(TARGET_SHAPE, dtype=np.float32)
        gi, gj, gk = np.meshgrid(
            np.arange(TARGET_SHAPE[0], dtype=np.float32),
            np.arange(TARGET_SHAPE[1], dtype=np.float32),
            np.arange(TARGET_SHAPE[2], dtype=np.float32),
            indexing="ij",
        )
        for di in (-0.25, 0.25):
            for dj in (-0.25, 0.25):
                for dk in (-0.25, 0.25):
                    si = xform[0, 0] * (gi + di) + xform[0, 1] * (gj + dj) + xform[0, 2] * (gk + dk) + xform[0, 3]
                    sj = xform[1, 0] * (gi + di) + xform[1, 1] * (gj + dj) + xform[1, 2] * (gk + dk) + xform[1, 3]
                    sk = xform[2, 0] * (gi + di) + xform[2, 1] * (gj + dj) + xform[2, 2] * (gk + dk) + xform[2, 3]
                    vals = map_coordinates(src_data, [si, sj, sk], order=1, mode="constant", cval=0.0)
                    np.maximum(pooled, vals, out=pooled)

    # Zero sub-noise < 1.0% and store as uint8 0..100
    pooled[pooled < 1.0] = 0.0
    vasc_u8 = np.clip(np.rint(pooled), 0, 100).astype(np.uint8)

    out_img = nib.Nifti1Image(vasc_u8, TARGET_AFFINE)
    set_mni_header(out_img, cal_min=15.0, cal_max=85.0)
    nib.save(out_img, out_path)

    # Anatomical & symmetry checks
    inv_aff = np.linalg.inv(TARGET_AFFINE)

    def mni_slice(x0, x1, y0, y1, z0, z1):
        p0 = np.round(nib.affines.apply_affine(inv_aff, [x0, y0, z0])).astype(int)
        p1 = np.round(nib.affines.apply_affine(inv_aff, [x1, y1, z1])).astype(int)
        sl = [slice(min(a, b), max(a, b) + 1) for a, b in zip(p0, p1)]
        return vasc_u8[sl[0], sl[1], sl[2]]

    ba_box = mni_slice(-6, 6, -24, -14, -26, -12)
    cow_box = mni_slice(-24, 24, -20, 16, -14, -2)
    l_mca_box = mni_slice(-38, -12, -8, 12, -10, 6)
    r_mca_box = mni_slice(12, 38, -8, 12, -10, 6)

    nz = vasc_u8 > 0
    nz15 = vasc_u8 >= 15
    nz30 = vasc_u8 >= 30
    l_cnt = int((vasc_u8[91:, :, :] >= 15).sum())
    r_cnt = int((vasc_u8[:90, :, :] >= 15).sum())

    # Brain-overlap check
    inside_frac = float(np.mean(brain_mask[vasc_u8 >= 15])) if nz15.any() else 0.0

    print(f"  saved: {out_path} ({os.path.getsize(out_path) / (1024*1024):.2f} MB)")
    print(f"  nonzero>=1%: {int(nz.sum()):,}, >=15%: {int(nz15.sum()):,}, >=30%: {int(nz30.sum()):,}, max={int(vasc_u8.max())}%")
    print(f"  L/R voxel counts (>=15%): L={l_cnt:,}, R={r_cnt:,} (ratio={l_cnt / max(r_cnt, 1):.3f})")
    print(f"  basilar peak (X -6..6, Y -24..-14, Z -26..-12): max={int(ba_box.max())}%, vox>=15%={int((ba_box >= 15).sum())}")
    print(f"  CoW suprasellar (X -24..24, Y -20..16, Z -14..-2): max={int(cow_box.max())}%, vox>=15%={int((cow_box >= 15).sum())}")
    print(f"  L MCA M1 box max={int(l_mca_box.max())}%, vox>=15%={int((l_mca_box >= 15).sum())}")
    print(f"  R MCA M1 box max={int(r_mca_box.max())}%, vox>=15%={int((r_mca_box >= 15).sum())}")
    print(f"  fraction of >=15% vessel voxels inside dilated T1 brain mask: {float(np.mean(binary_dilation(brain_mask, iterations=5)[vasc_u8 >= 15]))*100:.2f}% (strict T1 mask: {inside_frac*100:.2f}%)")


if __name__ == "__main__":
    prepare_ct()
    prepare_vascular()
