import json, sys
import numpy as np
d = json.load(open("site/data/data.json")); R = np.frombuffer(open("site/data/ratings.bin","rb").read(), dtype=np.int8).reshape(2000,464)/254
ch = d["chars"]; st = d["stories"]; tr = {a+"|"+b: j for j,(a,b) in enumerate(d["traits"])}
def rank(name, trait):
    j = tr[trait]; i = next(k for k,c in enumerate(ch) if c["n"]==name)
    return f"{name} {trait}: {R[i,j]:.2f}, rank from left {(R[:,j]<R[i,j]).sum()+1}"
for n,t in [("Michael Scott","playful|serious"),("Walter White","playful|serious"),("Joffrey Baratheon","cruel|kind"),("Ted Lasso","cruel|kind")]: print(rank(n,t))
print("genius side share", (R[:,tr["dunce|genius"]]>0).mean())
for title in ["Breaking Bad","The Office","Game of Thrones","Harry Potter"]:
    sid = next(k for k,s in enumerate(st) if s["title"]==title); cast=[c for c in ch if c["s"]==sid]
    print(title, len(cast), "hero-side", sum(c["c"][0]>0 for c in cast), "dim2 range", min(c["c"][1] for c in cast), max(c["c"][1] for c in cast), "max hero", max(cast,key=lambda c:c["c"][0])["n"], "max demon", max(cast,key=lambda c:c["c"][1])["n"])
print("max size", max(ch,key=lambda c:c["z"])["n"])
ms=next(c for c in ch if c["n"]=="Michael Scott"); tl=next(c for c in ch if c["n"]=="Ted Lasso"); print("MS",ms["c"],"TL",tl["c"])
from collections import Counter
print(Counter(d["poles"][c["d"]//2][c["d"]%2] for c in ch).most_common(), "pure", sum(len(c["a"])==1 for c in ch))
print("all GoT dim2 extremes overall: max demon overall", max(ch,key=lambda c:c["c"][1])["n"], "min", min(ch,key=lambda c:c["c"][1])["n"])
