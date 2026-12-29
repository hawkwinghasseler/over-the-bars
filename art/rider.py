# rider.py REFERENCE OUT LOOK : cuts the side-view drawing into rig parts, recoloured for one of the LOOKS below.
# Every coordinate is a pixel position on art/src/rider-reference.png, so a new drawing needs new numbers. Colours are BGR.
import sys,os,numpy as np,cv2;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import paint
from paint import *
SKIN=(109,178,241)
LOOKS=dict(
 casual=dict(shirt=(140,109,70),shirt2=(118,88,54),legs=(50,53,54)),
 racer=dict(shirt=(58,178,238),shirt2=(40,142,205),legs=(192,206,212),suit=(58,178,238),trousers=(206,220,226),glove=(52,48,46),boots=.34,helmet=(48,62,214),stripe=(232,240,244)),
)
REF,OUTDIR,LOOK=sys.argv[1:4];C=LOOKS[LOOK];BLUE,BLUE2,DARK=C['shirt'],C['shirt2'],C['legs'];paint.start(OUTDIR)
A=cv2.imread(REF).astype(np.float32);assert A.shape[:2]==(H,W)
def tint(img,c):return img*(np.array(c,np.float32)/np.array(SKIN,np.float32))      # skin -> cloth, keeping the drawn shading
J=dict(H=(280,740),K=(270,1038),An=(240,1402),S=(288,332),E=(490,372),G=(772,308),N=(312,262),Ball=(322,1492))
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
def fade(c,r0,r1):                        # 1 near a joint, 0 away from it
    d=np.hypot(xx-c[0],yy-c[1]);return np.clip((r1-d)/(r1-r0),0,1)
bgd=np.abs(A-np.array([209,215,215])).sum(2)
# --- arm: straight from the drawing, split at the elbow
top=[];bot=[]
for x in range(400,690,6):
    ys=np.nonzero(bgd[300:420,x]>120)[0]+300;top.append((x,ys.min()));bot.append((x,ys.max()+1))
armfg=((bgd>70)&(xx>395)&(yy>262)&(yy<420)).astype(np.uint8);n,l,st,_=cv2.connectedComponentsWithStats(armfg);armfg=(l==1+st[1:,4].argmax()).astype(np.uint8)
cs,_=cv2.findContours(armfg,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);armfg=cv2.drawContours(np.zeros_like(armfg),[max(cs,key=len)],-1,1,-1)
armsil=cv2.GaussianBlur(cv2.resize(armfg*255,None,fx=SS,fy=SS,interpolation=cv2.INTER_CUBIC),(0,0),7);armsil=cv2.resize(((armsil>127)*255).astype(np.uint8),(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255
ytop=lambda x:np.interp(x,[p[0] for p in top],[p[1] for p in top]);ybot=lambda x:np.interp(x,[p[0] for p in bot],[p[1] for p in bot])
sm1=lambda p,ax:[(q[0],float(np.convolve(np.pad([z[1] for z in p],4,'edge'),np.ones(9)/9,'valid')[i])) if ax else (float(np.convolve(np.pad([z[0] for z in p],4,'edge'),np.ones(9)/9,'valid')[i]),q[1]) for i,q in enumerate(p)]
top=sm1(top,1);bot=sm1(bot,1)
E=J['E'];_c=np.nonzero(armsil[:,int(E[0])]>.5)[0];rE=(_c.max()+1-_c.min())/2;E=J['E']=(E[0],float((_c.max()+_c.min())/2))
fore=np.maximum(armsil*(xx>=E[0]),circ(E,rE))
up=[(300,302),(360,307),(400,ytop(400)),(430,ytop(430)),(460,ytop(460)),(E[0],E[1]-rE+.5),(E[0],E[1]+rE+.5),(460,ybot(460)),(430,ybot(430)),(400,ybot(400)),(360,398),(300,392)]
upper=np.maximum(mask(up),circ(E,rE))
def skinfill(joints):
    f=A.copy()
    for c,r0,r1 in joints:w=fade(c,r0,r1)[...,None];f=f*(1-w)+np.array(SKIN,np.float32)*w
    return f
ff=skinfill([(E,rE+4,rE+34)]);uf=np.full((H,W,3),SKIN,np.float32)
if 'suit' in C:                           # long sleeves and gloves
    cuff=np.clip((xx-690)/2,0,1);line_=np.clip(1-np.abs(xx-690)/2.2,0,1)
    ff=over(over(tint(ff,C['suit']),tint(ff,C['glove']),cuff),INK,line_*.9);uf=tint(uf,C['suit'])
pair('forearm',fore,ff);pair('upperarm',upper,uf)
# --- sleeve
S=J['S']
sl=spline([(228,330),(240,292),(275,266),(320,274),(355,292)],False).tolist()+[(394,316),(346,407)]+spline([(330,405),(290,392),(252,378),(231,352),(228,330)],False).tolist()
sm=mask(sl);inner=shrink(sm,OW)
hem=line([(379,320),(334,403)],1.6)
f=flat(BLUE);f=over(f,BLUE2,mask(spline([(236,350),(290,378),(345,398),(330,407),(290,396),(240,376)]))*.9);f=over(f,INK,hem*.55)
seam=np.clip(np.hypot(xx-S[0],yy-S[1])*0+((xx-300)/36),0,1)   # full outline on the arm side, thin seam where it meets the shirt
thin=shrink(sm,1.6)
al=sm.copy();img=over(flat(INK),f,inner*seam+thin*(1-seam));save('sleeve',img,al)
# --- torso (shirt), redrawn flat because the arm hid part of it
back=[(266,234),(236,250),(208,284),(189,330),(183,385),(188,450),(197,515),(200,570),(193,612),(179,652),(171,690),(167,716)]
front=[(389,723),(388,690),(394,650),(400,595),(398,540),(391,480),(390,430),(388,385),(381,340),(373,310),(371,292)]
poly=spline(back,False).tolist()+spline([(167,716),(230,722),(310,725),(389,723)],False).tolist()+spline(front,False).tolist()+spline([(371,292),(357,284),(332,263),(300,243),(266,234)],False).tolist()
t=mask(poly);f=flat(BLUE)
f=over(f,BLUE2,mask(spline([(178,380),(190,470),(205,560),(196,620),(168,716),(190,718),(212,640),(222,570),(208,470),(200,380)]))*.75)
f=over(f,INK,line(spline([(170,703),(230,709),(310,712),(388,710)],False),1.6)*.55);f=over(f,INK,line(spline([(258,246),(294,258),(326,278),(350,298),(366,308)],False),1.6)*.6)
img=over(flat(INK),f,shrink(t,OW));save('torso',img,t)
# --- head: everything above the collar, with extra neck hidden under the shirt
hp=[(0,0),(700,0),(700,250),(430,250),(396,262),(380,286),(366,288),(356,276),(330,254),(300,234),(276,226),(262,221),(0,221)]
hm=mask(hp);fg=(bgd>60).astype(np.uint8);fg[250:,384:]=0;fg[288:]=0;fg=cv2.morphologyEx(fg,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
cs,_=cv2.findContours(fg,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);fg=cv2.drawContours(np.zeros_like(fg),[max(cs,key=len)],-1,1,-1).astype(np.float32);fg=cv2.GaussianBlur(fg,(0,0),.7);fg=np.clip((fg-.25)/.6,0,1)
h1=fg*hm;neck=mask([(281,226),(300,232),(378,246),(373,263),(367,286),(363,350),(290,350),(272,290),(268,240)]);nf=over(flat(INK),SKIN,mask([(287,215),(373,238),(367,263),(361,286),(357,350),(296,350),(280,290),(276,236)]))
inart=np.clip(hm*1.,0,1)*(h1>0);img=over(nf,A,np.minimum(h1,shrink(hm,3)));ha=np.maximum(h1*1.,neck)
if 'helmet' in C:                         # full-face helmet drawn over the head
    shell=mask(spline([(246,150),(262,80),(318,34),(388,30),(436,62),(446,104),(452,150),(474,196),(470,246),(424,274),(372,268),(330,262),(292,250),(258,214)]))
    opening=mask(spline([(352,118),(400,104),(446,108),(456,152),(462,182),(420,186),(372,180),(350,152)]))
    lens=mask(spline([(366,126),(404,116),(438,120),(446,150),(450,172),(416,174),(380,168),(364,148)]))
    peak=mask([(330,60),(400,44),(500,66),(520,84),(440,92),(352,96)])
    img=over(img,INK,shell);img=over(img,C['helmet'],shrink(shell,OW))
    img=over(img,C['stripe'],mask(spline([(252,164),(300,150),(352,152),(360,176),(306,176),(256,192)]))*shrink(shell,OW))
    img=over(img,INK,opening);img=over(img,(150,118,74),lens);img=over(img,(196,170,130),mask([(384,122),(404,117),(394,170),(378,167)])*lens)
    for k in range(3):img=over(img,INK,line([(424+k*13,216+k*2),(420+k*13,244-k*2)],4))
    img=over(img,INK,peak);img=over(img,C['helmet'],shrink(peak,OW));ha=np.maximum(ha,np.maximum(shell,peak))
save('head',img,ha)
# --- leg: near leg traced from the drawing
def rowedge(y):x=np.nonzero(bgd[y,:420]>120)[0];return x.min(),x.max()+1
L=[];R=[]
for y in range(960,1385,8):
    a,b=rowedge(y)
    if y>1200:b=min(b,np.interp(y,[1200,1250,1300,1340,1384],[292,286,281,281,284]))
    L.append((a,y));R.append((b,y))
L=sm1(L,0);R=sm1(R,0)
K=J['K'];kl,kr=np.interp(K[1],[p[1] for p in L],[p[0] for p in L]),np.interp(K[1],[p[1] for p in R],[p[0] for p in R]);rK=(kr-kl)/2;K=J['K']=(float((kl+kr)/2),K[1]);An=J['An']
th=[(196,720),(203,880),(206,940)]+[p for p in L if p[1]<=K[1]]+[(kl,K[1]),(kr,K[1])]+[p for p in R if p[1]<=K[1]][::-1]+[(347,940),(358,880),(366,720)]
sh=[(kl,K[1])]+[p for p in L if p[1]>K[1]]+[(206,1402),(212,1425),(268,1425),(284,1402)]+[p for p in R if p[1]>K[1]][::-1]+[(kr,K[1])]
thigh=np.maximum(mask(th),circ(K,rK));shin=np.maximum(mask(sh),circ(K,rK))
leg_=(lambda f:tint(f,C['trousers'])) if 'trousers' in C else (lambda f:f)
pair('thigh',thigh,leg_(np.full((H,W,3),SKIN,np.float32)))
pair('shin',shin,leg_((lambda f,w:f*(1-w)+np.array(SKIN,np.float32)*w)(skinfill([(K,rK+2,rK+50)]),np.clip((yy-1310)/60,0,1)[...,None])))
# --- shorts: seat (on the pelvis) and leg (on the thigh), sharing a round hip
Hc=J['H'];rH=108
seat=np.maximum(mask([(188,700),(372,700),(384,Hc[1]),(176,Hc[1])]),circ(Hc,rH))
leg=np.maximum(mask(spline([(172,Hc[1]),(180,800),(189,840),(190,890),(189,928)],False).tolist()+[(228,934),(290,940),(368,936)]+spline([(368,936),(374,890),(380,830),(388,Hc[1])],False).tolist()),circ(Hc,rH))
fd=flat(DARK);fl=over(fd,INK,line([(189,915),(290,926),(370,922)],1.6)*.7)
pair('seat',seat,fd);pair('shortsleg',leg,fl)
# --- shoe, from the drawing
sp=spline([(203,1397),(232,1421),(258,1408),(264,1394),(276,1387),(287,1391),(306,1410),(334,1434),(366,1449),(388,1459),(395,1474),(388,1490),(350,1499),(290,1498),(230,1487),(196,1476),(188,1462),(190,1440),(196,1415)])
m=mask(sp);skn=((A[...,2]-A[...,0]>60)&(A[...,1]>85)&(yy<1430)).astype(np.uint8);skn=cv2.dilate(skn,np.ones((3,3),np.uint8));m=m*(1-cv2.GaussianBlur(skn.astype(np.float32),(0,0),.6));hal=cv2.GaussianBlur(((bgd<48)&(yy>1395)).astype(np.float32),(0,0),.6);m=m*(1-np.clip(hal*1.4,0,1));
shoe=A
if 'boots' in C:g=A.mean(2,keepdims=True);shoe=np.repeat(g*C['boots']+14,3,2)
save('shoe',shoe,m)
paint.finish(joints=dict(J,Hr=rH))
