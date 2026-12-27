# NeuroAtlas Viewer

Local 3D + 2D neuroanatomy and stroke-imaging viewer built with Vite, TypeScript, and NiiVue.

> For educational use only — not for clinical diagnosis.

## What's Inside

- **Case picker** — pick between the MNI152 reference atlas and real de-identified cases (TopBrain CTA/MRA and ISLES'24 acute stroke). Volumes load lazily when selected.
- **MNI152 teaching mode** — switch between T1 MRI and CT, toggle arterial territories, border zones, vascular MRA, and Harvard-Oxford labels, and drop clots on a Circle of Willis schematic.
- **Native-space cases** — inspect real patient scans with their own vessel/infarct masks. MNI152 overlays turn off automatically so nothing is misregistered.
- **Controls** — left-click/drag to move crosshair, right-click/drag on a 2D slice for Window/Level, scroll to slice, drag 3D to rotate, `R` to reset, `Esc` to go back.

## Quick Start

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`.

## Case Data Setup

Raw subject scans in `public/data/cases/*/` are git-ignored. To download and validate them (~270 MB total):

```powershell
uv run --with nibabel --with numpy --with remotezip python scripts/prepare_cases.py --fetch
```

See [public/data/cases/README.md](public/data/cases/README.md) for using locally downloaded archives.

## Checks

```powershell
npm run build
node scripts/verify_graph.ts
uv run --with nibabel --with numpy python scripts/verify_atlases.py
uv run --with nibabel --with numpy python scripts/prepare_cases.py --validate-only
```

## Sources & Licenses

Full citations, URLs, and licenses are in [DATA_SOURCES.md](DATA_SOURCES.md).
