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
  2. Shadow mask: road pixels (lower part of the photo) whose illumination is much darker than
     the lit road.
  3. Geodesic levels: inside the shadow, the distance to the shadow border (measured inside the
     shadow only) splits it into bands - the soft penumbra near the edge, the dark core inside.
  4. Compensation: each band is brightened by its own factor (lit road next to the shadow ÷ band
     brightness); the factors are smoothed so no seams appear. Multiplying keeps texture, so cracks
     inside the shadow stay darker than their surroundings.
     The shadow's blue colour cast (skylight) is moved back to the lit road's colour.
  5. Gaussian filter: light smoothing removes the remaining noise.

Used before the image-processing outline (pairing.classic_mask), which thresholds dark pixels and
is the step most fooled by shadows. The deep models see the original photo, as in training.
"""

from __future__ import annotations

import numpy as np

LEVELS = 4            # geodesic bands inside a shadow
SHADOW_DROP = 0.75    # illumination below 75 % of the lit road = shadow
ROAD_TOP = 0.35       # road photos: the road surface is below the top 35 % of the image
MAX_GAIN = 3.0        # never brighten a shadow more than 3x


def geodesic_shadow_removal(rgb: np.ndarray, levels: int = LEVELS, drop: float = SHADOW_DROP, denoise: bool = True):
    """GSR: return (shadow-free, denoised RGB image, boolean shadow mask).
    Images without road shadows come back unchanged (apart from the Gaussian filter, if denoise)."""
    import cv2

    rgb = np.ascontiguousarray(rgb)
    h, w = rgb.shape[:2]
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
    L = lab[:, :, 0].astype(np.float32)

    def unchanged():
        out = cv2.GaussianBlur(rgb, (3, 3), 0) if denoise else rgb.copy()
        return out, np.zeros((h, w), bool)

    # 1. illumination map: closing removes dark detail narrower than ~3 % of the image (cracks)
    k = max(15, int(0.03 * max(h, w)) | 1)
    illum = cv2.morphologyEx(L, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    illum = cv2.GaussianBlur(illum, (0, 0), k / 2)

    # 2. shadow on the road: only the road part of the photo (not sky, trees, buildings above it)
    road = np.zeros((h, w), bool)
    road[int(ROAD_TOP * h):, :] = True
    lit_level = float(np.percentile(illum[road], 75))
    shadow = road & (illum < drop * lit_level)
    shadow = cv2.morphologyEx(shadow.astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)).astype(bool)
    lit = road & ~shadow
    if shadow.sum() < 0.01 * h * w or lit.sum() < 0.05 * h * w:
        return unchanged()

    # reference = the lit road right next to the shadow (same surface, same camera exposure)
    ring = cv2.dilate(shadow.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * k + 1, 2 * k + 1))).astype(bool) & lit
    ref = ring if ring.sum() > 200 else lit
    ref_mean = float(np.median(L[ref]))

    # 3. geodesic distance to the shadow border, measured inside the shadow only -> bands
    dist = cv2.distanceTransform(shadow.astype(np.uint8), cv2.DIST_L2, 5)
    edges = np.quantile(dist[shadow], np.linspace(0, 1, levels + 1))

    # 4. one brightening factor per band (edge bands need less than the dark core) ...
    gain = np.ones((h, w), np.float32)
    for i in range(levels):
        band = shadow & (dist >= edges[i]) & (dist <= edges[i + 1] + (1e-6 if i == levels - 1 else 0))
        if band.sum() < 20:
            continue
        gain[band] = min(MAX_GAIN, max(1.0, ref_mean / max(1.0, float(np.median(L[band])))))
    # ... smoothed so there are no seams between bands or at the shadow border
    gain = cv2.GaussianBlur(gain, (0, 0), k / 3)
    # the smoothing must not brighten the sunlit road next to the shadow (bright halo):
    # outside the shadow the factor fades to 1 within a few pixels
    out_dist = cv2.distanceTransform((~shadow).astype(np.uint8), cv2.DIST_L2, 5)
    fade = np.clip(1.0 - out_dist / 4.0, 0.0, 1.0)
    gain = np.where(shadow, gain, 1.0 + (gain - 1.0) * fade).astype(np.float32)
    out = L * gain           # multiplying keeps the texture: a crack stays darker than its neighbours
    lab[:, :, 0] = np.clip(out, 0, 255).astype(np.uint8)
    # shadows are lit by blue skylight: move their colour (a, b) back to the lit road's colour
    soft = np.where(shadow, 1.0, fade).astype(np.float32)
    for c in (1, 2):
        ch = lab[:, :, c].astype(np.float32)
        shift = float(np.median(ch[ref])) - float(np.median(ch[shadow]))
        lab[:, :, c] = np.clip(ch + soft * shift, 0, 255).astype(np.uint8)
    out_rgb = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB)

    # 5. Gaussian filter against remaining noise
    if denoise:
        out_rgb = cv2.GaussianBlur(out_rgb, (3, 3), 0)
    return out_rgb, shadow


remove_shadows = geodesic_shadow_removal   # short name used elsewhere
