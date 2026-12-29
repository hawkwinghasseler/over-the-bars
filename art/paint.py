# paint.py: drawing helpers shared by the art scripts. Pictures are BGR floats 0-255 with a separate 0-1 mask; y goes down.
import os,json,numpy as np,cv2
SS=4;OW=6;INK=(18,18,18);W,H=1024,1536;OUT=None;meta={}
def start(folder):
    global OUT
    OUT=folder;meta.clear();os.makedirs(folder,exist_ok=True)
def spline(p,closed=True,n=14):          # Catmull-Rom through points
    p=np.array(p,float);m=len(p);o=[]
    for i in range(m if closed else m-1):
        g=lambda k:p[k%m] if closed else p[min(max(k,0),m-1)]
        a,b,c,d=g(i-1),g(i),g(i+1),g(i+2)
        for t in np.arange(n)/n:o.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    if not closed:o.append(p[-1])
    return np.array(o)
def mask(poly,w=W,h=H):                  # antialiased polygon mask
    m=np.zeros((h*SS,w*SS),np.uint8);cv2.fillPoly(m,[np.round((np.array(poly)+.5)*SS).astype(np.int32)],255);return cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA).astype(np.float32)/255
def circ(c,r):
    m=np.zeros((H*SS,W*SS),np.uint8);cv2.circle(m,tuple(int((v+.5)*SS) for v in c),int(r*SS),255,-1);return cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255
def line(pts,th,w=W,h=H):
    m=np.zeros((h*SS,w*SS),np.uint8);cv2.polylines(m,[np.round((np.array(pts)+.5)*SS).astype(np.int32)],False,255,int(th*SS),cv2.LINE_8);return cv2.resize(m,(w,h),interpolation=cv2.INTER_AREA).astype(np.float32)/255
def shrink(m,r):                          # inset a mask by r px
    k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(int(r*2*SS)//2*2+1,)*2);b=cv2.resize(m,None,fx=SS,fy=SS,interpolation=cv2.INTER_LINEAR);return cv2.resize(cv2.erode(b,k),(m.shape[1],m.shape[0]),interpolation=cv2.INTER_AREA)
def flat(c,h=H,w=W):return np.full((h,w,3),c,np.float32)
def over(img,c,m):return img*(1-m[...,None])+np.array(c,np.float32)*m[...,None] if not isinstance(c,np.ndarray) else img*(1-m[...,None])+c*m[...,None]
def save(name,img,al,off=(0,0),pad=3):
    ys,xs=np.nonzero(al>.004);x0,x1,y0,y1=max(xs.min()-pad,0),min(xs.max()+pad+1,al.shape[1]),max(ys.min()-pad,0),min(ys.max()+pad+1,al.shape[0])
    o=np.dstack([np.clip(img,0,255),np.clip(al*255,0,255)])[y0:y1,x0:x1].round().astype(np.uint8);cv2.imwrite(f'{OUT}/{name}.png',o)
    meta[name]=dict(x=int(x0+off[0]),y=int(y0+off[1]),w=int(x1-x0),h=int(y1-y0))
def pair(name,sil,fill):                  # _o = black silhouette (drawn underneath), _f = colour fill inset by the outline
    save(name+'_o',flat(INK),sil);save(name+'_f',fill,shrink(sil,OW))
def finish(**extra):json.dump(dict(extra,parts=meta),open(OUT+'/parts.json','w'),indent=1)
