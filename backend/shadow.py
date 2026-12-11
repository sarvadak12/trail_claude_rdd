"""
Geodesic Shadow Removal (GSR) for road photos.

Reference: W. Wang, H. Li, K. Wang, C. He, M. Bai, "Pavement crack detection on geodesic shadow
removal with local oriented filter on LOF and improved Level set", Construction and Building
Materials 237 (2020). Their step 1 - GSR followed by a Gaussian filter to remove shadow and
noise - is implemented here (simplified).

Shadows from trees, vehicles and buildings are large, smooth dark regions; cracks are thin dark
lines. Without care, a shadow's edge looks like a long crack and its inside like damaged road.

  1. Illumination map: a large grey-scale closing + blur of the luminance removes thin dark
     structures (cracks) and keeps only slow light changes (shadows).
  2. Shadow mask: pixels whose illumination is much darker than the lit road around them.
  3. Geodesic levels: inside the shadow, the distance to the shadow border (measured inside the
     shadow only) splits it into bands - the soft penumbra near the edge, the dark core inside.
  4. Compensation: each band's luminance mean and spread are matched to the lit road, so the
     shadow disappears while cracks inside it stay darker than their surroundings.
  5. Gaussian filter: light smoothing removes the remaining noise.

Used before the image-processing outline (pairing.classic_mask), which thresholds dark pixels and
is the step most fooled by shadows. The deep models see the original photo, as in training.
"""

from __future__ import annotations

import numpy as np

LEVELS = 4            # geodesic bands inside a shadow
SHADOW_DROP = 0.75    # illumination below 75 % of the lit road = shadow


def geodesic_shadow_removal(rgb: np.ndarray, levels: int = LEVELS, drop: float = SHADOW_DROP, denoise: bool = True):
    """GSR: return (shadow-free, denoised RGB image, boolean shadow mask).
    Images without shadows come back unchanged (apart from the Gaussian filter, if denoise)."""
    import cv2

    rgb = np.ascontiguousarray(rgb)
    h, w = rgb.shape[:2]
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
    L = lab[:, :, 0].astype(np.float32)

    # 1. illumination: closing removes dark detail narrower than ~3 % of the image (cracks)
    k = max(15, int(0.03 * max(h, w)) | 1)
    illum = cv2.morphologyEx(L, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    illum = cv2.GaussianBlur(illum, (0, 0), k / 2)

    # 2. shadow = clearly darker than the lit road (upper part of the illumination histogram)
    lit_level = float(np.percentile(illum, 75))
    shadow = illum < drop * lit_level
    shadow = cv2.morphologyEx(shadow.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(bool)
    lit = ~shadow
    if shadow.sum() < 0.01 * h * w or lit.sum() < 0.05 * h * w:
        out_rgb = cv2.GaussianBlur(rgb, (3, 3), 0) if denoise else rgb.copy()
        return out_rgb, np.zeros((h, w), bool)

    # 3. geodesic distance to the shadow border, measured inside the shadow region only
    dist = cv2.distanceTransform(shadow.astype(np.uint8), cv2.DIST_L2, 5)
    edges = np.quantile(dist[shadow], np.linspace(0, 1, levels + 1))

    # 4. match each band to the lit road (mean and spread of luminance)
    lit_mean, lit_std = float(L[lit].mean()), float(L[lit].std()) + 1e-6
    out = L.copy()
    for i in range(levels):
        band = shadow & (dist >= edges[i]) & (dist <= edges[i + 1] + (1e-6 if i == levels - 1 else 0))
        if band.sum() < 20:
            continue
        m, s = float(L[band].mean()), float(L[band].std()) + 1e-6
        out[band] = (L[band] - m) * (lit_std / s) + lit_mean
    lab[:, :, 0] = np.clip(out, 0, 255).astype(np.uint8)
    out_rgb = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB)
    if denoise:                          # 5. Gaussian filter
        out_rgb = cv2.GaussianBlur(out_rgb, (3, 3), 0)
    return out_rgb, shadow


remove_shadows = geodesic_shadow_removal   # short name used elsewhere
