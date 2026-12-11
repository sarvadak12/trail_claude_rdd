"""Geodesic Shadow Removal (GSR): the shadow goes, the crack stays (shadow.py)."""
import numpy as np
import cv2
from shadow import remove_shadows
from pairing import classic_mask


def road_with_shadow():
    shade = np.full((300, 400), 1.0, np.float32)
    cv2.circle(shade, (130, 150), 110, 0.45, -1)
    shade = cv2.GaussianBlur(shade, (0, 0), 8)
    base = np.full((300, 400, 3), 150, np.float32) + np.random.default_rng(1).integers(0, 12, (300, 400, 3))
    img = (base * shade[..., None]).astype(np.uint8)
    cv2.line(img, (300, 40), (330, 260), (40, 40, 40), 3)                # crack in the sun
    cv2.line(img, (100, 80), (150, 220), (15, 15, 15), 3)                # crack inside the shadow
    return img


def test_shadow_is_lifted_and_cracks_stay():
    img = road_with_shadow()
    out, mask = remove_shadows(img)
    assert mask[150, 60] and not mask[150, 330]                           # shadow found
    g_in, g_lit = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY), cv2.cvtColor(out, cv2.COLOR_RGB2GRAY)
    assert g_lit[150, 60] > g_in[150, 60] + 30                            # shadowed road brightened
    assert abs(int(g_lit[150, 60]) - int(g_lit[60, 360])) < 25            # now close to the lit road
    assert g_lit[150, 125] < g_lit[150, 60] - 25                          # crack in the shadow still dark


def test_outline_follows_crack_not_shadow_edge():
    img = road_with_shadow()
    box = [200, 40, 260, 260]                                             # strip across the shadow's edge, no crack
    raw = classic_mask(img, box).sum()
    clean = classic_mask(remove_shadows(img)[0], box).sum()
    assert clean <= raw


def test_no_shadow_no_change():
    img = np.full((200, 200, 3), 140, np.uint8)
    out, mask = remove_shadows(img, denoise=False)
    assert not mask.any() and np.array_equal(out, img)
