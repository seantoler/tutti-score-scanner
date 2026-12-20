# camera_trial.py — a trial, not part of the app or the engine: step 1 of the page model (docs/ENGINE-PLAN.md,
# Milestone 4) tried outside the engine first, to see what it is worth before building it in.
#
#   python3 camera_trial.py ours.pdf truth.pdf pages|- "Name" photo1.jpg photo2.jpg ...
#     ours.pdf: the engine's pages; the photos they were made from, in the same order;
#     truth.pdf: the book's own PDF; pages: which of its pages each of ours is ("1,2,1,2"), or - for the same numbers.
#
# What it does, for each page, using only the photo and our finished page (never the book's PDF):
#   1. finds where each bit of our page is in the photo (matching print);
#   2. takes our page's long level strokes (staff lines) and long upright strokes (barlines, stems; strokes on one
#      column joined into one line), and looks where their pictures in the photo meet: with the lens's length (from
#      the photo's own notes) that gives the one camera and flat sheet that fit;
#   3. either takes the sheet as that camera sees it ("the camera's flat sheet"), or only re-spaces our page along
#      and down, by a gentle curve each way, to agree with that camera ("re-spaced to the camera": level lines stay
#      level and upright lines upright).
# Then both are measured against the book's PDF as against_pdf.py does (moved, turned and sized only), beside the
# page as it is and beside the best any camera-like tilt could do ("tilt allowed", which uses the PDF).
#
# Two ways that did NOT work, kept here in words so they are not tried again:
#   - fitting any tilt at all between photo and page: a page that is itself a tilted view of the photo fits
#     perfectly as it is, so nothing is learned;
#   - a real camera with its lens known but nothing said about the page's lines: knowing the lens does not say
#     how the sheet lies; only lines that are parallel on the paper do.
# Needs Python with numpy, opencv, scipy and Pillow, and pdftoppm.
import sys, numpy as np, cv2
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from against_pdf import pdf_pages, measure, fit
from PIL import Image
def focal_px(path, w, h):
    e = Image.open(path).getexif(); f35 = e.get_ifd(0x8769).get(0xA405) or 26
    return float(np.hypot(w, h) * f35 / 43.27), f35
def cheb(n, degree): return np.polynomial.chebyshev.chebvander(n, degree)[:, 2:]          # the bending parts only (no shift, no size)
from scipy.interpolate import RBFInterpolator
def long_lines(page, upright):
    """Long level strokes (staff lines) or upright strokes (barlines, stems) of a finished page: a list of point runs."""
    ink = (page < 128).astype(np.uint8)
    if upright: kernel, least = np.ones((34, 1), np.uint8), 34
    else: kernel, least = np.ones((1, 120), np.uint8), 200
    mask = cv2.morphologyEx(ink, cv2.MORPH_OPEN, kernel); n, lab, st, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    runs = []
    for k in range(1, n):
        x, y, w, h, area = st[k]
        if (h if upright else w) < least or (w if upright else h) > 8: continue
        ys, xs = np.nonzero(lab[y:y + h, x:x + w] == k)
        if upright: pts = np.array([[x + xs[ys == r].mean(), y + r] for r in range(0, h, 4)])
        else: pts = np.array([[x + c, y + ys[xs == c].mean()] for c in range(0, w, 12)])
        runs.append(pts)
    return runs
def joined(runs, axis, within=2.5):
    """Upright strokes that stand on one column of the page (or level ones on one row) are one long line."""
    runs = sorted(runs, key=lambda r: r[:, axis].mean()); groups = []
    for r in runs:
        if groups and abs(r[:, axis].mean() - groups[-1][-1][:, axis].mean()) <= within: groups[-1].append(r)
        else: groups.append([r])
    return [np.vstack(g) for g in groups]
def meeting_point(runs, to_photo):
    """Where the photo's pictures of these lines all meet (their vanishing point), as a direction in the photo."""
    rows = []
    for pts in runs:
        q = to_photo(pts); c = q.mean(0); _, s, Vt = np.linalg.svd(q - c); d = Vt[0]; nrm = np.array([-d[1], d[0]])
        reach = np.ptp(q @ d)                             # a long line says more about where the lines meet than a short one
        line = np.array([nrm[0], nrm[1], -nrm @ c]); rows.append(line * reach)
    A = np.array(rows); A[:, :2] *= 1000                 # (numbers of like size: the photo in thousands of pixels)
    _, _, Vt = np.linalg.svd(A); v = Vt[-1]; return np.array([v[0] * 1000, v[1] * 1000, v[2]])
def camera_view(vh, vv, K):
    """The flat sheet as one real camera sees it: from where level lines meet and where upright lines meet."""
    Ki = np.linalg.inv(K); dh, dv = Ki @ vh, Ki @ vv; dh /= np.linalg.norm(dh); dv /= np.linalg.norm(dv)
    if dh[0] < 0: dh = -dh
    if dv[1] < 0: dv = -dv
    n = np.cross(dh, dv); n /= np.linalg.norm(n); e2 = np.cross(n, dh)
    if e2 @ dv < 0: e2 = -e2
    M = np.vstack([dh, e2, n]) @ Ki; return M, float(np.degrees(np.arccos(abs(n[2])))), float(90 - np.degrees(np.arccos(abs(dh @ dv))))
ours, truth, pages, name, photos = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:]
mine, theirs = pdf_pages(ours, 150), pdf_pages(truth, 150); which = [int(n) for n in pages.split(',')] if pages != '-' else range(1, len(mine) + 1)
tot = {}
for page, t, photo_path in zip(mine, which, photos):
    photo = cv2.imread(photo_path, 0); h, w = photo.shape; f, f35 = focal_px(photo_path, w, h)
    sift = cv2.SIFT_create(30000, contrastThreshold=0.02); ka, da = sift.detectAndCompute(page, None); kp, dp = sift.detectAndCompute(photo, None)
    pairs = [x for x, y in cv2.FlannBasedMatcher(dict(algorithm=1, trees=6), dict(checks=80)).knnMatch(da, dp, k=2) if x.distance < 0.75 * y.distance]
    xy = np.float64([ka[m.queryIdx].pt for m in pairs]); p = np.float64([kp[m.trainIdx].pt for m in pairs])
    _, ok = cv2.findHomography(np.float32(xy), np.float32(p), cv2.RANSAC, 60 * w / 4000); ok = ok.ravel() > 0; xy, p = xy[ok], p[ok]
    a, b, left = measure(page, theirs[t - 1]); to = 2700 / page.shape[1]
    row = {'as it is': left['sized'], 'tilt allowed': left['tilted']}
    K = np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]])
    to_photo = RBFInterpolator(xy, p, kernel='thin_plate_spline', smoothing=len(xy) * 0.5, neighbors=60)   # where a point of our page is in the photo
    level, upright = joined(long_lines(page, False), 1, 1.5), joined(long_lines(page, True), 0)
    M, tilt, skew = camera_view(meeting_point(level, to_photo), meeting_point(upright, to_photo), K)
    def flat(points): return cv2.perspectiveTransform(np.float32(to_photo(points))[None], M)[0].astype(np.float64)
    # (the same way round as our page, never its mirror image)
    probe = np.vstack(level + upright); G = np.hstack([probe, np.ones((len(probe), 1))]); lin, *_ = np.linalg.lstsq(G, flat(probe), rcond=None)
    if np.linalg.det(lin[:2]) < 0: M = np.diag([1.0, -1.0, 1.0]) @ M
    row["the camera's flat sheet"] = np.hypot(*(fit(flat(a), b, 'sized') - b).T) * to
    # the page re-spaced along and down to agree with that camera (level lines stay level, upright lines upright)
    on = np.vstack(level + upright); q = flat(on); lo, span = on.min(0), on.max(0) - on.min(0)
    sim = fit(q, on, 'sized'); out = np.zeros_like(a)
    for k in (0, 1):
        V = np.polynomial.chebyshev.chebvander((on[:, k] - lo[k]) / span[k] * 2 - 1, 3); co, *_ = np.linalg.lstsq(V, sim[:, k], rcond=None)
        out[:, k] = np.polynomial.chebyshev.chebvander((a[:, k] - lo[k]) / span[k] * 2 - 1, 3) @ co
    # (the camera's sheet was laid onto ours with a turn and a size only, so its shape, height against width, is kept)
    row['re-spaced to the camera'] = np.hypot(*(fit(out, b, 'sized') - b).T) * to
    note = 'pairs %d; lines level %d, upright %d; camera tilted %.1f deg; its level and upright %.1f deg off square; lens %s mm' % (len(xy), len(level), len(upright), tilt, skew, f35)
    for k, v in row.items(): tot.setdefault(k, []).append(v)
    print('  ' + '  '.join('%s %4.1f/%5.1f' % (k, np.median(v), np.percentile(v, 95)) for k, v in row.items()) + '   | ' + note)
print(name, 'ALL: ' + '  '.join('%s %4.1f/%5.1f' % (k, np.median(np.concatenate(v)), np.percentile(np.concatenate(v), 95)) for k, v in tot.items()))
