import json, base64, sys
import numpy as np
s = open(sys.argv[1]).read()
d = json.loads(s[s.find('{'):s.rfind('}')+1])
T = len(d['traits']); N = len(d['characters'])
R = np.frombuffer(base64.b64decode(d['characterRatings']), dtype='<i2').reshape(N, T) / 1000
B = np.frombuffer(base64.b64decode(d['basis']), dtype='<f4')
print(B.size, T*d['dimensions'])
B = B.reshape(T, d['dimensions'])
print('R range', R.min(), R.max(), 'col mean abs', np.abs(R.mean(0)).mean())
S = R @ B
size = np.linalg.norm(R, axis=1)
print('max size', size.max(), d['maximumSize'])
i = [c['slug'] for c in d['characters']].index('Breaking-Bad-Walter-White')
print('WW comps', (100*S[i,:8]/d['maximumSize']).round(1), 'size', 100*size[i]/d['maximumSize'])
var = (S**2).sum(0); print('var share', (100*var/var.sum())[:12].round(2))
print('orthonormal?', np.abs(B.T@B - np.eye(T)).max())
print('comp ranges', (100*S[:,:6]/d['maximumSize']).min(0).round(1), (100*S[:,:6]/d['maximumSize']).max(0).round(1))
