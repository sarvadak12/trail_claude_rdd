import numpy as np, cv2
def is_centreline(m):
    """Medial axis of an axis-aligned box: the middle part is a perfectly straight, exactly horizontal or vertical band."""
    ys, xs = np.nonzero(m)
    if len(xs) < 30: return False
    w, h = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1
    if w >= h:
        lo, hi = xs.min() + 0.2 * w, xs.max() - 0.2 * w; sel = (xs >= lo) & (xs <= hi); c = ys[sel]
        cols = xs[sel]
    else:
        lo, hi = ys.min() + 0.2 * h, ys.max() - 0.2 * h; sel = (ys >= lo) & (ys <= hi); c = xs[sel]
        cols = ys[sel]
    if len(c) < 15: return False
    # per column: centre of the band; a box medial axis has the same centre everywhere (spread ~0)
    centres = {}
    for a, b in zip(cols, c): centres.setdefault(int(a), []).append(b)
    cen = np.array([np.mean(v) for v in centres.values()])
    return cen.std() < 0.75 and len(cen) > 10
