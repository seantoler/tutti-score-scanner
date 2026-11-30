# Scorecard: reads finished pages (PNG or JPG, ours or another app's) and measures how straight and level
# the staff lines are, how upright the barlines are, and how clean the page edges are. The same code
# judges every page, so two scanners can be compared fairly. Needs Python with numpy and opencv:
#   python3 engine/tools/scorecard.py page1.png page2.png ...
# Columns: wavy = average wobble of a staff line, as a percent of the gap between two lines; worst = the
# biggest single bump; wander = how far a line strays from level end to end; tilt = average slope in
# degrees; bar_lean = how far barlines lean from upright; edge_dirt = dark area in the outer frame.
import sys, json, numpy as np, cv2
def score(path, debug=None):
    g = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
    H0, W0 = g.shape
    s = 2000 / H0                                   # measure every page at the same height
    g = cv2.resize(g, (int(W0 * s), 2000), interpolation=cv2.INTER_AREA)
    H, W = g.shape
    paper = cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    paper = cv2.blur(paper, (51, 51))
    ink = ((g.astype(np.int16) - paper) < -45).astype(np.uint8)
    # long thin horizontal runs = staff lines
    k = max(25, W // 28)
    hl = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((1, k), np.uint8))
    step = 8; xs = np.arange(step, W - step, step)
    pts = []                                        # per column: centres of line crossings
    for x in xs:
        col = hl[:, x - 2:x + 3].max(axis=1)
        d = np.diff(np.concatenate([[0], col, [0]]))
        a = np.where(d == 1)[0]; b = np.where(d == -1)[0]
        pts.append([(u + v - 1) / 2 for u, v in zip(a, b) if v - u <= 8])
    lines = []                                      # link crossings left to right
    open_ = []
    for i, x in enumerate(xs):
        used = set(); nxt = []
        for L in open_:
            if x - L[-1][0] > 6 * step: lines.append(L); continue
            best = None
            for j, y in enumerate(pts[i]):
                if j in used: continue
                if abs(y - L[-1][1]) <= 2.0 and (best is None or abs(y - L[-1][1]) < abs(pts[i][best] - L[-1][1])): best = j
            if best is not None: used.add(best); L.append((x, pts[i][best]))
            nxt.append(L)
        for j, y in enumerate(pts[i]):
            if j not in used: nxt.append([(x, y)])
        open_ = nxt
    lines += open_
    lines = [np.array(L) for L in lines if L[-1][0] - L[0][0] > 0.45 * W and len(L) > 0.5 * (L[-1][0] - L[0][0]) / step]
    if len(lines) < 5: return dict(file=path, lines=len(lines))
    ys = sorted(float(L[:, 1].mean()) for L in lines)
    gaps = np.diff(ys); d = float(np.median(gaps[gaps < np.percentile(gaps, 60) * 1.5]))
    rms, mx, slope, bow = [], [], [], []
    for L in lines:
        x, y = L[:, 0], L[:, 1]
        p = np.polyfit(x, y, 1); r = y - np.polyval(p, x)
        rms.append(np.sqrt((r ** 2).mean()) / d); mx.append(np.abs(r).max() / d)
        slope.append(np.degrees(np.arctan(p[0])))
        bow.append((np.abs(y - y.mean()).max()) / d)   # total wander from a level line, tilt included
    # barlines: tall thin vertical runs
    vl = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((int(3.5 * d), 1), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(vl, 8)
    ang = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if h < 4 * d or w > 2.5 * d: continue
        yy, xx = np.where(lab[y:y + h, x:x + w] == i)
        if len(yy) < 10: continue
        ang.append(np.degrees(np.arctan(np.polyfit(yy, xx, 1)[0])))
    ang = np.array(ang) if ang else np.array([0.0])
    # dirt: dark, non-white area in the outer 4% frame
    m = int(0.04 * min(H, W)); fr = np.ones((H, W), bool); fr[m:H - m, m:W - m] = False
    dirt = float((g[fr] < 140).mean() * 100)
    white = float(np.median(g[g > 128])) if (g > 128).any() else 0
    r = dict(file=path.split('/')[-1], px=f'{W0}x{H0}', lines=len(lines), space=round(d, 1),
             wavy_pct=round(100 * float(np.mean(rms)), 1), worst_pct=round(100 * float(np.max(mx)), 0),
             tilt_deg=round(float(np.mean(np.abs(slope))), 2), tilt_spread=round(float(np.std(slope)), 2),
             wander_pct=round(100 * float(np.mean(bow)), 0),
             bars=len(ang), bar_lean_deg=round(float(np.mean(np.abs(ang))), 2), edge_dirt_pct=round(dirt, 2), paper=round(white))
    if debug:
        c = cv2.cvtColor(g, cv2.COLOR_GRAY2BGR)
        for L in lines: cv2.polylines(c, [L.astype(np.int32)], False, (0, 0, 255), 1)
        cv2.imwrite(debug, c)
    return r
if __name__ == '__main__':
    rows = [score(f) for f in sys.argv[1:]]
    keys = ['file','px','lines','space','wavy_pct','worst_pct','wander_pct','tilt_deg','tilt_spread','bars','bar_lean_deg','edge_dirt_pct','paper']
    print(' | '.join(keys))
    for r in rows: print(' | '.join(str(r.get(k,'')) for k in keys))
    num = [k for k in keys[4:]]
    ok = [r for r in rows if 'wavy_pct' in r]
    if ok: print('MEAN | | | | ' + ' | '.join(str(round(float(np.mean([r[k] for r in ok])), 2)) for k in num))
