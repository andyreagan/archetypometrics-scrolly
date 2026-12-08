"""Build the compact data files for the scrolly from the mirrored Archetypome site.

usage: uv run --with numpy python scripts/build_data.py <builder-data.js> <stories index.html> <outdir>
"""
import base64, html, json, re, sys
from pathlib import Path
import numpy as np

src, stories_html, out = sys.argv[1], sys.argv[2], Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
s = open(src).read()
d = json.loads(s[s.find("{"): s.rfind("}") + 1])
T, N = len(d["traits"]), len(d["characters"])
R = np.frombuffer(base64.b64decode(d["characterRatings"]), dtype="<i2").reshape(N, T) / 1000
B = np.frombuffer(base64.b64decode(d["basis"]), dtype="<f4").reshape(T, d["dimensions"]).astype(float)
MAX = d["maximumSize"]
S = R @ B
comp = 100 * S / MAX
size = 100 * np.linalg.norm(R, axis=1) / MAX
poles = d["poles"]

def tiers(row):
    cos = row / np.linalg.norm(row)
    floor = (cos[6:] ** 2).max()
    order = sorted(range(6), key=lambda k: -cos[k] ** 2)
    groups, run, cnt = [[order[0]]], cos[order[0]] ** 2, 1
    for k in order[1:]:
        e = cos[k] ** 2
        if e >= run / cnt / d["tierFactor"]:
            groups[-1].append(k); run += e; cnt += 1
        else:
            groups.append([k]); run, cnt = e, 1
    res = []
    for g in groups:
        energy = sum(abs(cos[k]) for k in g) ** 2 / len(g)
        # pole index: 2*dim + (1 if positive)
        res.append(([2 * k + int(cos[k] > 0) for k in g], energy, energy > floor))
    return res

# stories
sh = open(stories_html).read()
stories, sidx = [], {}
for m in re.finditer(r'<li data-search="[^"]*" data-title="[^"]*" data-cast="(\d+)"[^>]*data-medium="([^"]*)" data-genre="([^"]*)"><a href="[^"]*/stories/([^/]+)/"><span class="sheet-title">(.*?)</span>', sh):
    title = html.unescape(m.group(5))
    sidx[title] = len(stories)
    stories.append({"title": title, "slug": m.group(4), "medium": m.group(2), "genres": html.unescape(m.group(3)).split("|") if m.group(3) else []})
print(len(stories), "stories")

chars = []
for i, c in enumerate(d["characters"]):
    t = tiers(S[i])
    arche = t[0][0]
    sub = t[1][0] if len(t) > 1 and t[1][2] else []
    chars.append({
        "n": c["name"], "s": sidx[c["story"]], "g": c["slug"],
        "c": [round(float(x), 1) for x in comp[i, :6]],
        "z": round(float(size[i]), 1),
        "a": arche, "b": sub, "e": round(100 * float(t[0][1]), 1),
        "d": 2 * int(np.argmax(np.abs(S[i, :6]))) + int(S[i, int(np.argmax(np.abs(S[i, :6])))] > 0),
    })

# quiz: greedy forward selection of traits that best predict the six scores
Y = S[:, :6]
Yc = Y - Y.mean(0)
tot = (Yc ** 2).sum()
chosen, quiz = [], []
K = 36
def fit(cols):
    X = np.column_stack([R[:, cols], np.ones(N)])
    W, *_ = np.linalg.lstsq(X, Y, rcond=None)
    res = Y - X @ W
    return W, res
for k in range(K):
    best = None
    for j in range(T):
        if j in chosen: continue
        W, res = fit(chosen + [j])
        sse = (res ** 2).sum()
        if best is None or sse < best[0]: best = (sse, j, W, res)
    sse, j, W, res = best
    chosen.append(j)
    r2 = 1 - (res ** 2).sum(0) / (Yc ** 2).sum(0)
    quiz.append({"t": j, "r2": [round(float(x), 3) for x in r2], "R2": round(float(1 - sse / tot), 3),
                 "w": [[round(float(x) * 100 / MAX, 3) for x in row] for row in W]})  # weights give components directly
    print(k + 1, d["traits"][j]["left"], "/", d["traits"][j]["right"], quiz[-1]["R2"], quiz[-1]["r2"])

var = (S ** 2).sum(0)
meta = {
    "poles": poles,
    "traits": [[t["left"], t["right"]] for t in d["traits"]],
    "stories": stories,
    "chars": chars,
    "variance": [round(float(x), 2) for x in (100 * var / var.sum())[:20]],
    "loadings": [[round(float(x), 4) for x in row] for row in B[:, :6]],
    "quiz": quiz,
    "build": d["build"],
}
(out / "data.json").write_text(json.dumps(meta, separators=(",", ":"), ensure_ascii=False))
q = np.clip(np.round(R * 254), -127, 127).astype(np.int8)
(out / "ratings.bin").write_bytes(q.tobytes())
print("data.json", (out / "data.json").stat().st_size, "ratings.bin", q.size)

# report
from collections import Counter
names = [p for pair in poles for p in pair]
cnt = Counter("-".join(names[p] for p in sorted(c["a"])) for c in chars)
print(cnt.most_common(14))
print("tier sizes", Counter(len(c["a"]) for c in chars))
dom = Counter(names[2 * int(np.argmax(np.abs(S[i, :6]))) + int(S[i, int(np.argmax(np.abs(S[i, :6])))] > 0)] for i in range(N))
print("dominant", dom)
C = np.corrcoef(R.T); np.fill_diagonal(C, 0)
idx = np.dstack(np.unravel_index(np.argsort(-np.abs(C), axis=None)[:40:2], C.shape))[0]
for a, b in idx: print(round(C[a, b], 2), d["traits"][a]["left"], d["traits"][a]["right"], "|", d["traits"][b]["left"], d["traits"][b]["right"])
sc = Counter(c["s"] for c in chars)
print([(stories[k]["title"], v) for k, v in sc.most_common(25)])
for k in range(6):
    o = np.argsort(B[:, k])
    print(poles[k], [d["traits"][j]["left"]+"/"+d["traits"][j]["right"] for j in o[:4]], [d["traits"][j]["left"]+"/"+d["traits"][j]["right"] for j in o[-4:]])
