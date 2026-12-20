# against_pdf.py — how far the print on a finished page sits from where the publisher's PDF has it.
# A computer tool, not part of the app. It is the measure for the page model (docs/ENGINE-PLAN.md, Milestone 4).
#
#   python3 against_pdf.py ours.pdf truth.pdf [--pages 1,2,1,2] [--name "Piece"] [--picture out.jpg]
#
# The ruler (ruler.py) measures lines of music. This measures everything printed: words, pictures, boxes, notes.
# Small patches of print are matched between our page and the PDF's page (several hundred a page). Then the best
# fit of the whole page onto the PDF's is taken out, three ways, and what is left is reported:
#   moved, turned, sized     what a reader sees: the page as a whole may sit anywhere and be any size
#   also stretched           the page may also be wider or taller than it should be, or sheared
#   also tilted              the page may also be seen as if from a camera held at an angle
# The more a number drops from one column to the next, the more of the fault is that kind of whole-page fault;
# what is left in the last column is local: print pushed about within the page.
# Numbers are pixels of a 9 x 12 inch page at 300 dpi: typical (the middle value) / the miss 95 in 100 stay within.
#
# --pages: which page of the truth PDF each of our pages is (default: the same number).
# Needs Python with numpy and opencv, and pdftoppm.
import cv2, numpy as np, sys, subprocess, tempfile, os, glob, argparse

def pdf_pages(pdf, dpi):
    folder = tempfile.mkdtemp(); subprocess.run(['pdftoppm', '-r', str(dpi), '-gray', pdf, os.path.join(folder, 'p')], check=True)
    return [cv2.imread(name, 0) for name in sorted(glob.glob(os.path.join(folder, 'p*')))]

def fit(source, target, kind):
    """The best fit of one set of points onto the other: a first sturdy fit, then least squares on the nearest
    nine tenths. Returns where the fit puts every source point."""
    source, target = np.float64(source), np.float64(target)
    if kind == 'sized': first, _ = cv2.estimateAffinePartial2D(np.float32(source), np.float32(target), method=cv2.LMEDS)
    elif kind == 'stretched': first, _ = cv2.estimateAffine2D(np.float32(source), np.float32(target), method=cv2.LMEDS)
    else: first, _ = cv2.findHomography(np.float32(source), np.float32(target), cv2.LMEDS)
    put = (lambda p, M: cv2.perspectiveTransform(np.float32(p)[None], M)[0].astype(np.float64)) if kind == 'tilted' else (lambda p, M: p @ M[:, :2].T + M[:, 2])
    miss = np.hypot(*(put(source, first) - target).T); near = miss <= np.percentile(miss, 90)
    a, b = source[near], target[near]
    if kind == 'sized':
        ca, cb = a.mean(0), b.mean(0); A, B = a - ca, b - cb; H = A.T @ B; U, S, V = np.linalg.svd(H); R = (U @ V).T
        if np.linalg.det(R) < 0: V[-1] *= -1; R = (U @ V).T
        scale = np.trace(R @ H) / (A ** 2).sum(); M = np.hstack([scale * R, (cb - scale * R @ ca)[:, None]])
    elif kind == 'stretched':
        G = np.hstack([a, np.ones((len(a), 1))]); M, *_ = np.linalg.lstsq(G, b, rcond=None); M = M.T
    else: M, _ = cv2.findHomography(np.float32(a), np.float32(b), 0)
    return put(source, M)

def measure(ours, truth):
    """Our page and the PDF's page (gray pictures). Returns the matched points and what is left after each fit."""
    truth = cv2.resize(truth, (ours.shape[1], ours.shape[0]), interpolation=cv2.INTER_AREA)
    sift = cv2.SIFT_create(20000, contrastThreshold=0.02)
    ka, da = sift.detectAndCompute(ours, None); kb, db = sift.detectAndCompute(truth, None)
    pairs = [x for x, y in cv2.BFMatcher().knnMatch(da, db, k=2) if x.distance < 0.75 * y.distance]
    a = np.float64([ka[m.queryIdx].pt for m in pairs]); b = np.float64([kb[m.trainIdx].pt for m in pairs])
    # wrong pairs out: a loose fit that a badly flattened page still passes (a fifth of an inch)
    _, kept = cv2.findHomography(np.float32(a), np.float32(b), cv2.RANSAC, ours.shape[1] / 9 * 0.2); kept = kept.ravel() > 0
    a, b = a[kept], b[kept]; to_page = 2700 / ours.shape[1]
    left = {kind: np.hypot(*(fit(a, b, kind) - b).T) * to_page for kind in ('sized', 'stretched', 'tilted')}
    return a, b, left

if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('ours'); parser.add_argument('truth')
    parser.add_argument('--pages'); parser.add_argument('--name'); parser.add_argument('--picture')
    args = parser.parse_args(); DPI = 150
    mine, theirs = pdf_pages(args.ours, DPI), pdf_pages(args.truth, DPI)
    which = [int(n) for n in args.pages.split(',')] if args.pages else list(range(1, len(mine) + 1))
    name = args.name or os.path.basename(args.ours); every = {kind: [] for kind in ('sized', 'stretched', 'tilted')}
    print(f'{name}: how far print sits from the PDF, typical / 95 in 100 (pixels at 300 dpi)')
    print('  page  points   moved, turned, sized    also stretched      also tilted')
    for number, (page, truth_number) in enumerate(zip(mine, which), 1):
        if truth_number > len(theirs): continue
        a, b, left = measure(page, theirs[truth_number - 1])
        print('  %4d  %6d   %7.1f / %5.1f      %7.1f / %5.1f     %7.1f / %5.1f' % (number, len(a), *[v for kind in every for v in (np.median(left[kind]), np.percentile(left[kind], 95))]))
        for kind in every: every[kind].append(left[kind])
        if args.picture and number == 1:
            drawn = cv2.cvtColor(page, cv2.COLOR_GRAY2BGR); put = fit(a, b, 'sized')
            for p, q in zip(a, put - b): cv2.arrowedLine(drawn, (int(p[0]), int(p[1])), (int(p[0] - 5 * q[0]), int(p[1] - 5 * q[1])), (0, 0, 255), 1, tipLength=0.3)
            cv2.imwrite(args.picture, drawn)
    if every['sized']:
        print('  all            %7.1f / %5.1f      %7.1f / %5.1f     %7.1f / %5.1f' % tuple(v for kind in every for v in (np.median(np.concatenate(every[kind])), np.percentile(np.concatenate(every[kind]), 95))))
