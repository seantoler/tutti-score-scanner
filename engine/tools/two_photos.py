# two_photos.py — a test, not part of the app: can the real shape of a page be measured from TWO photos of it,
# taken from two places a couple of inches apart, well enough to flatten it? (docs/ENGINE-PLAN.md, section 11,
# idea 3; results in docs/TEST-RESULTS.md, Dec 20, 2026.)
#
#   python3 two_photos.py photoA.jpg photoB.jpg book.pdf pageNumber name [appPage.pdf appPageNumber]
#
# How it works: print that is found in both photos sits a little differently in each, the more so the nearer it
# is to the camera. From thousands of such pairs the place of the second camera is worked out, and then where
# each bit of print is in space. The page is then laid flat three ways (as a flat sheet; as a sheet curled around
# one direction; as any smooth sheet, keeping lengths) and compared with the book's own PDF page, which says
# where every bit of print should end up. With the app's PDF of photo A as well, the app's page is measured the
# same way beside them.
#
# What it leans on that an app would not have: the PDF page is used to pick out the page's own print and to
# pair it between the photos. The camera's place and the shape come from the two photos alone, with the lens's
# length as the photo's own notes give it (24 mm on 35 mm film: a Pixel 6).
#
# Lengths are for the real book (9 x 12 inches); misses are in pixels of a 300 dpi page of that size.
# Needs Python with numpy, opencv and scipy, and pdftoppm.
import cv2, numpy as np, sys, subprocess, tempfile, os, glob
a_path, b_path, truth_pdf, page_no, name = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
def pdf_page(pdf, number, dpi):
    d = tempfile.mkdtemp(); subprocess.run(['pdftoppm', '-r', str(dpi), '-gray', '-f', str(number), '-l', str(number), pdf, os.path.join(d, 'p')], check=True)
    return cv2.imread(glob.glob(os.path.join(d, 'p*'))[0], 0)
A, B = cv2.imread(a_path, 0), cv2.imread(b_path, 0)
T = pdf_page(truth_pdf, page_no, 266)                  # the PDF is the book at three quarters of its size: 266 dpi of it is 200 dpi of the book
PX = 2700 / T.shape[1]                                 # 300 dpi page pixels for one pixel of T
MM = 9 * 25.4 / T.shape[1]                             # millimeters of the real book for one pixel of T
h, w = A.shape
f0 = np.hypot(w, h) * 24.0 / 43.27                     # the lens as the photo's own notes give it (24 mm on 35 mm film)
sift = cv2.SIFT_create(60000, contrastThreshold=0.015)
kA, dA = sift.detectAndCompute(A, None); kB, dB = sift.detectAndCompute(B, None); kT, dT = sift.detectAndCompute(T, None)
flann = cv2.FlannBasedMatcher(dict(algorithm=1, trees=6), dict(checks=100))
def matches(d1, d2, ratio=0.8): return [x for x, y in flann.knnMatch(d1, d2, k=2) if x.distance < ratio * y.distance]
def on_truth(k, d):                                    # a photo's points that the truth page has too: truth point -> photo place
    m = matches(d, dT); p = np.float64([k[x.queryIdx].pt for x in m]); t = np.float64([kT[x.trainIdx].pt for x in m])
    H, inl = cv2.findHomography(p, t, cv2.RANSAC, 60)   # loose: a curled page's points must stay
    return {x.trainIdx: k[x.queryIdx].pt for x, ok in zip(m, inl.ravel()) if ok}
tA, tB = on_truth(kA, dA), on_truth(kB, dB)
both = sorted(set(tA) & set(tB))
pa = np.float64([tA[i] for i in both]); pb = np.float64([tB[i] for i in both]); U = np.float64([kT[i].pt for i in both])
mAB = matches(dA, dB, 0.75); qa = np.float64([kA[m.queryIdx].pt for m in mAB]); qb = np.float64([kB[m.trainIdx].pt for m in mAB])
print(f'{name}: print found on the truth page in photo A {len(tA)}, in photo B {len(tB)}, in both {len(both)}; other matches between the photos {len(mAB)}')
def space(f, cx=w / 2, cy=h / 2):
    K = np.array([[f, 0, cx], [0, f, cy], [0, 0, 1]])
    E, good = cv2.findEssentialMat(np.vstack([qa, pa]), np.vstack([qb, pb]), K, cv2.RANSAC, 0.9995, 1.0)
    n, R, t, good = cv2.recoverPose(E, np.vstack([qa, pa]), np.vstack([qb, pb]), K, mask=good)
    P1 = K @ np.hstack([np.eye(3), np.zeros((3, 1))]); P2 = K @ np.hstack([R, t])
    X = cv2.triangulatePoints(P1, P2, pa.T, pb.T); X = (X[:3] / X[3]).T
    back = (P2 @ np.hstack([X, np.ones((len(X), 1))]).T).T; miss = np.hypot(*(back[:, :2] / back[:, 2:] - pb).T)
    return X, miss, int(good.sum())
def fit(src, dst, kind):                               # the best fit of one set of points onto the other; what is left, in page pixels
    src, dst = np.float64(src), np.float64(dst)
    def solve(sel):
        a, b = np.float32(src[sel]), np.float32(dst[sel])
        if kind == 'turn': M, _ = cv2.estimateAffinePartial2D(a, b, method=cv2.LMEDS); return lambda p: p @ M[:, :2].T + M[:, 2], M
        if kind == 'stretch':
            G = np.hstack([src[sel], np.ones((int(sel.sum()), 1))]); M, *_ = np.linalg.lstsq(G, dst[sel], rcond=None); return lambda p: np.hstack([p, np.ones((len(p), 1))]) @ M, M.T
        M, _ = cv2.findHomography(a, b, 0); return lambda p: cv2.perspectiveTransform(np.float32(p)[None], M)[0].astype(np.float64), M
    sel = np.ones(len(src), bool)
    if kind != 'turn':
        first, _ = cv2.estimateAffine2D(np.float32(src), np.float32(dst), method=cv2.LMEDS) if kind == 'stretch' else cv2.findHomography(np.float32(src), np.float32(dst), cv2.LMEDS)
        pred = src @ first[:, :2].T + first[:, 2] if kind == 'stretch' else cv2.perspectiveTransform(np.float32(src)[None], first)[0]
        r = np.hypot(*(pred - dst).T); sel = r <= np.percentile(r, 90)
    else:
        M0, _ = cv2.estimateAffinePartial2D(np.float32(src), np.float32(dst), method=cv2.LMEDS); r = np.hypot(*((src @ M0[:, :2].T + M0[:, 2]) - dst).T); sel = r <= np.percentile(r, 90)
        # least squares for turn-and-size on the kept points
        a, b = src[sel], dst[sel]; ca, cb = a.mean(0), b.mean(0); A0, B0 = a - ca, b - cb
        Hm = A0.T @ B0; Uu, Ss, Vv = np.linalg.svd(Hm); Rr = (Uu @ Vv).T
        if np.linalg.det(Rr) < 0: Vv[-1] *= -1; Rr = (Uu @ Vv).T
        sc = np.trace(Rr @ Hm) / (A0 ** 2).sum(); M = np.hstack([sc * Rr, (cb - sc * Rr @ ca)[:, None]])
        return np.hypot(*((src @ M[:, :2].T + M[:, 2]) - dst).T) * PX, M
    go, M = solve(sel)
    return np.hypot(*(go(src) - dst).T) * PX, M
rows = {}
def say(label, src, dst=None):
    dst = U if dst is None else dst; out = []
    for kind in ('turn', 'stretch', 'camera'):
        r, _ = fit(src, dst, kind); out += [float(np.median(r)), float(np.percentile(r, 95))]
    rows[label] = out
    print('  %-40s %5.1f / %5.1f     %5.1f / %5.1f     %5.1f / %5.1f' % (label, *out))
def sheet(X, label):
    ok = (X[:, 2] > 0)
    c = X[ok].mean(0); _, _, Vt = np.linalg.svd(X[ok] - c, full_matrices=False); Q = (X - c) @ Vt.T
    z = Q[:, 2]; ok &= np.abs(z - np.median(z[ok])) < 8 * 1.4826 * np.median(np.abs(z[ok] - np.median(z[ok])))
    Q, Uo = Q[ok], U[ok]
    G0 = np.hstack([Q[:, :2], np.ones((len(Q), 1))]); M0, *_ = np.linalg.lstsq(G0, Uo, rcond=None)
    if np.linalg.det(M0[:2]) < 0: Q = Q * np.array([1, -1, -1])
    _, M = fit(Q[:, :2], Uo, 'turn'); unit = np.hypot(M[0, 0], M[1, 0]) * MM      # millimeters for one unit of space
    # the page's own directions: along its width (u) and its height (v), from the truth page
    G = np.hstack([Uo, np.ones((len(Uo), 1))]); toQ, *_ = np.linalg.lstsq(G, Q[:, :2], rcond=None)
    say(label + ', page taken as flat', Q[:, :2], Uo)
    # a sheet that curls around one direction: height a smooth curve across it (and a plain tilt along it)
    def curl(theta, degree=7):
        s = Q[:, 0] * np.cos(theta) + Q[:, 1] * np.sin(theta); r = -Q[:, 0] * np.sin(theta) + Q[:, 1] * np.cos(theta)
        s0, s1 = np.percentile(s, 0), np.percentile(s, 100); sn = (s - s0) / (s1 - s0) * 2 - 1
        G = np.hstack([np.polynomial.chebyshev.chebvander(sn, degree), (r * sn)[:, None], r[:, None]])
        co, *_ = np.linalg.lstsq(G, Q[:, 2], rcond=None); left = Q[:, 2] - G @ co
        keep = np.abs(left) < 3 * 1.4826 * np.median(np.abs(left)) + 1e-12
        co, *_ = np.linalg.lstsq(G[keep], Q[keep, 2], rcond=None)
        return s, r, s0, s1, co, Q[:, 2] - G @ co
    best = min(np.linspace(0, np.pi, 181), key=lambda th: np.median(np.abs(curl(th)[5])))
    s, r, s0, s1, co, left = curl(best)
    grid = np.linspace(-1, 1, 4001); curve = np.polynomial.chebyshev.chebvander(grid, 7) @ co[:8]
    slope = np.gradient(curve, grid) * 2 / (s1 - s0); arc = np.concatenate([[0], np.cumsum(np.sqrt(1 + slope[:-1] ** 2) * np.diff(grid) * (s1 - s0) / 2)])
    along = np.interp((s - s0) / (s1 - s0) * 2 - 1, grid, arc)
    bow = curve - np.polyval(np.polyfit(grid, curve, 1), grid)
    say(label + ', curled sheet unrolled', np.column_stack([along, r]), Uo)
    # any smooth sheet: its height as a smooth surface over the page, then laid flat keeping lengths (a net of springs)
    from scipy.interpolate import RBFInterpolator
    from scipy.optimize import least_squares
    from scipy.sparse import lil_matrix
    keep = np.abs(left) < 4 * 1.4826 * np.median(np.abs(left)) + 1e-12
    span = Q[:, :2].max(0) - Q[:, :2].min(0)
    surf = RBFInterpolator(Q[keep, :2], Q[keep, 2], kernel='thin_plate_spline', smoothing=len(Q) * (np.median(np.abs(left)) * 1.5) ** 2 * 40 / span.max() ** 2 * span.max() ** 2)
    left2 = Q[:, 2] - surf(Q[:, :2])
    nx, ny = 36, 48; gx = np.linspace(Q[:, 0].min(), Q[:, 0].max(), nx); gy = np.linspace(Q[:, 1].min(), Q[:, 1].max(), ny)
    GX, GY = np.meshgrid(gx, gy); P3 = np.column_stack([GX.ravel(), GY.ravel(), surf(np.column_stack([GX.ravel(), GY.ravel()]))])
    idx = np.arange(nx * ny).reshape(ny, nx); pairs = []
    for di, dj in ((0, 1), (1, 0), (1, 1), (1, -1), (0, 2), (2, 0)):
        a = idx[max(0, -di):ny - max(0, di), max(0, -dj):nx - max(0, dj)]; b = idx[max(0, di):, max(0, dj):nx + min(0, dj)] if dj >= 0 else idx[di:, :nx + dj]
        if dj < 0: a = idx[:ny - di, -dj:]
        pairs.append(np.column_stack([a.ravel(), b.ravel()]))
    pairs = np.vstack(pairs); L = np.linalg.norm(P3[pairs[:, 0]] - P3[pairs[:, 1]], axis=1)
    def gaps(p): p = p.reshape(-1, 2); return np.linalg.norm(p[pairs[:, 0]] - p[pairs[:, 1]], axis=1) - L
    sp = lil_matrix((len(pairs), nx * ny * 2), dtype=int)
    for k in range(2): sp[np.arange(len(pairs)), pairs[:, 0] * 2 + k] = 1; sp[np.arange(len(pairs)), pairs[:, 1] * 2 + k] = 1
    sol = least_squares(gaps, P3[:, :2].ravel(), jac_sparsity=sp, method='trf', x_scale='jac', max_nfev=60)
    flat = sol.x.reshape(ny, nx, 2)
    fx = (Q[:, 0] - gx[0]) / (gx[1] - gx[0]); fy = (Q[:, 1] - gy[0]) / (gy[1] - gy[0])
    laid = np.column_stack([cv2.remap(flat[..., k].astype(np.float32), fx.astype(np.float32)[None], fy.astype(np.float32)[None], cv2.INTER_LINEAR)[0] for k in range(2)]).astype(np.float64)
    say(label + ', any smooth sheet laid flat', laid, Uo)
    print('     (the smooth sheet: a point stands %.2f mm (typical) off it; the springs are left %.3f mm (typical) from their lengths)' % (np.median(np.abs(left2)) * unit, np.median(np.abs(sol.fun)) * unit))
    # which way the curl runs on the page: the angle between its axis and the page's long side
    axis = np.array([-np.sin(best), np.cos(best)]); vdir = toQ[1] / np.linalg.norm(toQ[1]); angle = np.degrees(np.arccos(abs(axis @ vdir)))
    info = dict(moved_mm=float(unit), away_mm=float(c[2] * unit), points=int(len(Q)), curl_mm=float((bow.max() - bow.min()) * unit), noise_mm=float(np.median(np.abs(left)) * unit), axis_from_binding_deg=float(angle))
    return info, dict(Q=Q, U=Uo, left=left, unit=unit, curve=curve, s=s, r=r, laid=laid, height=surf(Q[:, :2]))
print('  what is left after the best fit that may...     turn and size     also stretch     also tilt like a camera   (typical / 95 in 100, page pixels at 300 dpi)')
Hf, _ = cv2.findHomography(np.float32(pa), np.float32(U), cv2.LMEDS)
if len(sys.argv) > 7:
    app = pdf_page(sys.argv[6], int(sys.argv[7]), 200); kP, dP = sift.detectAndCompute(app, None)
    m = matches(dP, dT); p = np.float64([kP[x.queryIdx].pt for x in m]); t = np.float64([kT[x.trainIdx].pt for x in m])
    _, inl = cv2.findHomography(p, t, cv2.RANSAC, 60); inl = inl.ravel() > 0
    say("the app's page from photo A", p[inl], t[inl])
X, miss, used = space(f0)
# a point matched wrongly in one photo does not sit on the line the other photo allows it: such points are left out
fine = miss < 1.0
print(f'  points that agree between the two photos: {int(fine.sum())} of {len(miss)}')
pa, pb, U, X, miss = pa[fine], pb[fine], U[fine], X[fine], miss[fine]
say('one photo, page taken as flat', pa)
info, data = sheet(X, 'two photos')
print('  the phone moved %.0f mm; the page was %.0f mm away; %d points; the curl is %.1f mm high, its axis %.0f degrees off the binding; a point stands %.2f mm (typical) off the smooth sheet; putting points back into photo B misses by %.2f px (typical)' % (info['moved_mm'], info['away_mm'], info['points'], info['curl_mm'], info['axis_from_binding_deg'], info['noise_mm'], np.median(miss)))
