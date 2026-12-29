# lineup.py OUT.png [NAME...] : everyone side by side in the drawing pose, to check new riders.
import sys,os,json,numpy as np,cv2
HERE=os.path.dirname(os.path.abspath(__file__));ORDER='thigh_o shin_o shoe shortsleg_o seat_o thigh_f shin_f shoe seat_f shortsleg_f head torso upperarm_o forearm_o upperarm_f forearm_f sleeve'.split()
def one(n):
    D=json.load(open(f'{HERE}/build/{n}/parts.json'))['parts'];c=np.full((1560,900,3),(196,214,222),np.float32)
    T=[f'tail{k}' for k in range(4) if f'tail{k}' in D];fr={t['part'] for t in json.load(open(f'{HERE}/build/{n}/parts.json')).get('tails',[]) if t['front']}
    for p in [t for t in T if t not in fr]+sum([[q]+(sorted(fr) if q=='torso' else []) for q in ORDER],[]):
        m=D[p];i=cv2.imread(f'{HERE}/build/{n}/{p}.png',-1).astype(np.float32);x,y=m['x']+60,m['y']+40;a=i[...,3:]/255;r=c[y:y+m['h'],x:x+m['w']];r[:]=r*(1-a[:r.shape[0],:r.shape[1]])+i[:r.shape[0],:r.shape[1],:3]*a[:r.shape[0],:r.shape[1]]
    return cv2.resize(c,None,fx=.42,fy=.42,interpolation=cv2.INTER_AREA)
N=sys.argv[2:];im=[one(n) for n in N];k=(len(im)+1)//2 if len(im)>4 else len(im);im+=[np.zeros_like(im[0])]*(-len(im)%k);cv2.imwrite(sys.argv[1],np.vstack([np.hstack(im[i:i+k]) for i in range(0,len(im),k)]).astype(np.uint8))
