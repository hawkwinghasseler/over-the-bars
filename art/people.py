# people.py OUT NAME : dresses one of the PEOPLE below. Bodies, clothes and shoes are drawn in code over the bare limbs of the
# first rider (art/build/base must exist); heads are cut from art/src/heads-*.png. Positions are pixels on the rider reference,
# y down; colours are BGR. Everyone has the same joints, so any of them fits any vehicle; children are the same drawing made smaller.
import sys,os,json,numpy as np,cv2;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import paint
from paint import *
HERE=os.path.dirname(os.path.abspath(__file__));SKIN=np.array((109,178,241),np.float32);WHITE=(240,240,238);BLK=(52,50,50)
BASE=json.load(open(HERE+'/build/base/parts.json'));J={k:np.array(v,float) if isinstance(v,list) else v for k,v in BASE['joints'].items()}
Hc,K,An,S,E,G,N=[J[k] for k in('H','K','An','S','E','G','N')]
yy,xx=np.mgrid[0:H,0:W].astype(np.float32);bump=lambda y,c,s:np.exp(-((np.asarray(y,float)-c)/s)**2)
def bare(n):                              # a limb of the first rider, back on the full canvas
    m=BASE['parts'];a=np.zeros((H,W),np.float32);f=np.full((H,W,3),SKIN,np.float32)
    o=cv2.imread(f'{HERE}/build/base/{n}_o.png',-1);q=m[n+'_o'];a[q['y']:q['y']+q['h'],q['x']:q['x']+q['w']]=o[...,3]/255.
    o=cv2.imread(f'{HERE}/build/base/{n}_f.png',-1);q=m[n+'_f'];f[q['y']:q['y']+q['h'],q['x']:q['x']+q['w']]=o[...,:3];return a,f
def widen(af,A,B,k,keep=9e9):             # thicker or thinner about the line A-B; unchanged past `keep` along it
    u=(B-A)/np.linalg.norm(B-A);v=np.array([-u[1],u[0]]);s=(xx-A[0])*u[0]+(yy-A[1])*u[1];t=(xx-A[0])*v[0]+(yy-A[1])*v[1]
    q=k+(1-k)*np.clip((s-keep+60)/60,0,1);mx=(A[0]+u[0]*s+v[0]*t/q).astype(np.float32);my=(A[1]+u[1]*s+v[1]*t/q).astype(np.float32)
    return [cv2.remap(i,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE) for i in af]
def tube(A,B,widths):                     # a sleeve or trouser leg; widths = [(how far along 0-1, side one, side two)]
    d=B-A;n=np.array([-d[1],d[0]])/np.linalg.norm(d);l=[A+d*t+n*a for t,a,_ in widths];r=[A+d*t-n*c for t,_,c in widths]
    return mask(spline(l,False).tolist()+spline(r,False).tolist()[::-1])
tint=lambda f,c:f*(np.array(c,np.float32)/SKIN);dark=lambda c,k=.8:tuple(v*k for v in c);poly=lambda *p:mask(p);curve=lambda *p:mask(spline(p))
stroke=lambda w,*p:line(spline(p,False) if len(p)>2 else p,w)
def rib(img,c,m,edge=1.8):return over(over(img,c,m),INK,np.clip(m-shrink(m,edge),0,1)*.75)      # a shape with a thin outline
def garment(m,c):return over(flat(INK),c,shrink(m,paint.OW))

CELLS=dict(tl=(0,0,512,525),tr=(512,0,1024,525),ml=(0,525,512,1000),mr=(512,525,1024,1000),bl=(0,980,512,1536),br=(512,980,1024,1536))
def head(sheet,cell,k=.6,shift=0):        # the cut-out head with its neck in the collar, and its skin colour
    x0,y0,x1,y1=CELLS[cell];A=cv2.imread(f'{HERE}/src/heads-{sheet}.png').astype(np.float32)[y0:y1,x0:x1]
    bg=np.median(np.concatenate([A[:6].reshape(-1,3),A[-6:].reshape(-1,3)]),0);fg=(np.abs(A-bg).sum(2)>44).astype(np.uint8);fg=cv2.morphologyEx(fg,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
    cs,_=cv2.findContours(fg,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);solid=cv2.drawContours(np.zeros_like(fg),[max(cs,key=cv2.contourArea)],-1,1,-1);a=np.clip((cv2.GaussianBlur(solid.astype(np.float32),(0,0),.9)-.45)/.5,0,1)
    low=np.nonzero(solid.any(1))[0].max()-14;xs=np.nonzero(solid[low])[0];nx=xs.mean();q=A[low-14:low,xs.min()+14:xs.max()-13].reshape(-1,3);q=q[np.argsort(q.sum(1))][int(len(q)*.6)]
    M=np.array([[k,0,320+shift-k*nx],[0,k,276-k*low]],np.float32);small=lambda i:cv2.warpAffine(cv2.GaussianBlur(i,(0,0),.55),M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE if i.ndim==3 else cv2.BORDER_CONSTANT)
    return small(A),small(a),q
# hair, capes and the like that hang from a point and swing: a path from the root down, drawn as one piece and bent by the rig
def along(path,widths):
    p=spline(path,False);n=len(p);t=np.linspace(0,1,n);d=np.gradient(p,axis=0);d/=np.linalg.norm(d,axis=1)[:,None];w=np.interp(t,np.linspace(0,1,len(widths)),widths)[:,None];v=np.stack([-d[:,1],d[:,0]],1);return (p+v*w).tolist()+(p-v*w).tolist()[::-1]
def ponytail(c,path,widths):m=mask(along(path,widths));return garment(m,c),m
def braid(c,path,r=22):
    p=spline(path,False);d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))];img,al=flat(INK),np.zeros((H,W),np.float32)
    for k,s in enumerate(np.arange(0,d[-1],r*1.25)):
        q=np.array([np.interp(s,d,p[:,0]),np.interp(s,d,p[:,1])]);m=cv2.resize(cv2.ellipse(np.zeros((H*2,W*2),np.uint8),(tuple((q*2).tolist()),(r*3.7,r*2.7),28 if k%2 else -28),255,-1,cv2.LINE_AA),(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255;img=over(img,garment(m,c),m);al=np.maximum(al,m)
    return img,al
TAILS=dict(ponytail=ponytail,cape=ponytail,braid=braid)
def person(p):
    kid=p.get('kid',1);paint.OW=6/kid;OW=paint.OW;hi,ha,skin=head(*p['head']);skin=p.get('skin',skin);globals().update(SKIN_NOW=skin);top,legs=p['top'],p['legs'];arm,leg,rH=p.get('arm',1),p.get('leg',1),p.get('hip',108);ln=np.linalg.norm
    put=(lambda n,i,a:save(n,i,a)) if kid==1 else (lambda n,i,a:save(n,*[cv2.warpAffine(q,M0,(W,H),flags=cv2.INTER_AREA,borderValue=0) for q in(i,a)]))
    M0=np.array([[kid,0,Hc[0]*(1-kid)],[0,kid,Hc[1]*(1-kid)]],np.float32)
    def pair(n,sil,fill):put(n+'_o',flat(INK),sil);put(n+'_f',fill,shrink(sil,OW))
    # arms
    cloth=p.get('sleeve','short');rE=52*arm;wrist=(690-E[0])/(G[0]-E[0]);a,f=widen(bare('forearm'),E,G,arm,(690-E[0])*1.02);f=tint(f,skin);u,uf=widen(bare('upperarm'),S,E,arm);uf=tint(uf,skin)
    if cloth=='long':
        w=p.get('cuff',38);m=np.maximum(tube(E,G,[(0,rE,rE),(.35,rE*.96,rE*.96),(wrist*.75,(w+rE)/2,(w+rE)/2),(wrist,w,w)]),circ(E,rE));a=np.maximum(a*(xx>E[0]+90),m);f=over(f,INK,m);f=over(f,p.get('arms',top),shrink(m,2.4)+(xx<620)*(m>0)*(1-shrink(m,2.4)))
        if 'glove' in p:f=over(f,p['glove'],np.clip((xx-694)/2,0,1)*(1-m))
        for z in p.get('armart',[]):f=z(f,m)
        u=np.maximum(tube(S,E,[(0,46*arm,46*arm),(.3,59*arm,59*arm),(.5,59*arm,59*arm),(1,rE,rE)]),circ(E,rE));uf=flat(p.get('arms',top))
        for z in p.get('upperart',[]):uf=z(uf,u)
    elif 'glove' in p:f=over(f,p['glove'],np.clip((xx-694)/2,0,1));f=over(f,INK,stroke(4,(692,250),(692,400)))
    pair('forearm',a,f);pair('upperarm',u,uf)
    q=(arm-1)*62;sc=p.get('arms',top)
    if cloth=='short':sl=spline([(228,330),(240,292-q),(275,266-q),(320,274-q),(355,292-q)],False).tolist()+[(394,316-q),(346-q*.3,407+q)]+spline([(330,405+q),(290,392+q),(252,378),(231,352),(228,330)],False).tolist();hem=line([(379,320-q),(334-q*.3,403+q)],1.6)
    else:sl=spline([(228,330),(240,292-q),(275,266-q),(330,280-q),(400,300-q)],False).tolist()+spline([(384,412+q),(330,405+q),(290,392+q),(252,378),(231,352),(228,330)],False).tolist();hem=None
    m=mask(sl);f=flat(sc);f=over(f,dark(sc),mask(spline([(236,350),(290,378),(345,398+q),(330,407+q),(290,396+q),(240,376)]))*.9)
    if hem is not None:f=over(f,INK,hem*.55)
    for z in p.get('sleeveart',[]):f=z(f,m)
    seam=np.clip((xx-300)/36,0,1);inner=shrink(m,OW)
    if cloth=='long':
        edge=np.clip((394-xx)/30,0,1);ax=(xx>352);clear=1-ax*(1-edge);m2=m*clear;inner=np.maximum(inner,shrink(m,OW)*1);put('sleeve',over(flat(INK),f,inner*seam+shrink(m,1.6)*(1-seam)),m2)
    elif cloth=='none':put('sleeve',flat(INK),m*.0+circ(S,3)*.01)
    else:put('sleeve',over(flat(INK),f,inner*seam+shrink(m,1.6)*(1-seam)),m)
    # torso
    wide,belly,bust,hump,hem=[p.get(k,d) for k,d in dict(wide=0,belly=0,bust=0,hump=0,hem=720).items()]
    back=[(266,234),(236,250),(208,284),(189,330),(183,385),(188,450),(197,515),(200,570),(193,612),(179,652),(171,690),(167,hem-4)];front=[(389,hem+3),(388,690),(394,650),(400,595),(398,540),(391,480),(390,430),(388,385),(381,340),(373,310),(371,292)]
    out=lambda x,y,s:x+s*wide*np.clip((y-240)/90,0,1)*.5;back=[(out(x,y,-1)-hump*bump(y,310,75),y) for x,y in back];front=[(out(x,y,1)+belly*bump(y,590,120)+bust*bump(y,430,58),y) for x,y in front]
    m=mask(spline(back,False).tolist()+spline([(back[-1][0],hem-4),(230,hem+2),(310,hem+5),(front[0][0],hem+3)],False).tolist()+spline(front,False).tolist()+spline([(371,292),(357,284),(332,263),(300,243),(266,234)],False).tolist())
    f=flat(top);f=over(f,dark(top,.84),mask(spline([(back[4][0]-5,380),(back[5][0]+4,470),(208,560),(back[8][0]+3,620),(back[-1][0],hem-4),(190,hem-2),(212,640),(222,570),(210,470),(200,380)]))*.75)
    f=over(f,INK,line(spline([(258,246),(294,258),(326,278),(350,298),(366,308)],False),1.6)*.6)
    for z in p.get('torsoart',[]):f=z(f,m)
    img,al=garment(m,f),m
    for z in p.get('behind',[]):i2,a2=z();img=over(i2,img,al);al=np.maximum(al,a2)
    for z in p.get('worn',[]):i2,a2=z();img=over(img,i2,a2);al=np.maximum(al,a2)
    put('torso',img,al)
    # head, with a neck that runs down under the collar
    nk=curve((288,262),(284,300),(290,345),(352,345),(362,300),(356,262));nk=nk if p.get('neck',1)==1 else widen([nk,nk],np.array((318.,196)),np.array((318.,352)),p['neck'])[0]
    img=over(garment(nk,skin),hi,ha);al=np.maximum(nk,ha)
    if 'neckart' in p:
        for z in p['neckart']:img=z(img,al)
    hk=p.get('bighead',1);M1=np.array([[kid*hk,0,Hc[0]*(1-kid)+kid*N[0]*(1-hk)],[0,kid*hk,Hc[1]*(1-kid)+kid*N[1]*(1-hk)]],np.float32);save('head',cv2.warpAffine(img,M1,(W,H),flags=cv2.INTER_AREA),cv2.warpAffine(al,M1,(W,H),flags=cv2.INTER_AREA))
    tails=[]
    for n,(kind,parent,path,*q) in enumerate(p.get('tails',[])):put(f'tail{n}',*TAILS[kind](q[0],path,*q[1:]));tails.append(dict(part=f'tail{n}',parent=parent,front=kind=='braid',path=[(Hc+(np.array(v)-Hc)*kid).tolist() for v in path]))
    # legs: bare under shorts, or trousers (knee and ankle half-widths)
    t,tf=widen(bare('thigh'),Hc,K,leg);s,sf=widen(bare('shin'),K,An,leg);tf,sf=tint(tf,skin),tint(sf,skin);tr=p.get('trousers')
    if 'socks' in p:sf=over(sf,p['socks'],np.clip((yy-p.get('sockline',K[1]))/2,0,1))
    if tr:
        rk,ra=tr;m=np.maximum(tube(K,An,[(q*p.get('to',.985),v,v) for q,v in((0,rk),(.3,rk),(.7,(rk+ra)/2),(1,ra))]),circ(K,rk));s=np.maximum(s*(yy>K[1]+(An[1]-K[1])*p.get('to',.985)-12),m);sf=over(over(sf,INK,m),legs,np.maximum(shrink(m,2.4),m*(yy<K[1]+(An[1]-K[1])*(p.get('to',.985)-.12))))
        for z in p.get('shinart',[]):sf=z(sf,m)
        t=np.maximum(tube(Hc,K,[(0,rH*.94,rH*.94),(.45,(rH+rk)*.49,(rH+rk)*.49),(1,rk,rk)]),circ(K,rk));tf=flat(legs)
    else:
        for z in p.get('shinart',[]):sf=z(sf,s)
    for z in p.get('thighart',[]):tf=z(tf,t)
    pair('thigh',t,tf);pair('shin',s,sf)
    r=rH/108;seat=np.maximum(mask([(Hc[0]-92*r,700),(Hc[0]+92*r,700),(Hc[0]+104*r,Hc[1]),(Hc[0]-104*r,Hc[1])]),circ(Hc,rH));fl=flat(legs);bot=p.get('short',930)
    if tr:sh=np.maximum(tube(Hc,K,[(0,rH*.96,rH*.96),(.25,(rH*.75+rk*.25)*.98,(rH*.75+rk*.25)*.98),(.5,(rH+rk)*.485,(rH+rk)*.485)]),circ(Hc,rH))
    else:
        x=p.get('flare',0);sh=np.maximum(mask(spline([(280-108*r,740),(280-100*r-x*.3,800),(280-91*r-x*.7,bot-90),(280-90*r-x,bot)],False).tolist()+[(290,bot+8)]+spline([(280+88*r+x,bot+6),(280+94*r+x*.7,bot-50),(280+100*r+x*.3,830),(280+108*r,740)],False).tolist()),circ(Hc,rH));fl=over(fl,INK,line([(180-x,bot-14),(290,bot-6),(376+x,bot-10)],1.6)*.7)
    for z in p.get('shortsart',[]):fl=z(fl,sh)
    pair('seat',seat,flat(legs));pair('shortsleg',sh,fl);kind,*c=p['shoes'];img,al=SHOES[kind](*c);put('shoe',img,al)
    T=lambda q:[float(v) for v in(Hc+(np.array(q)-Hc)*kid)];paint.finish(joints=dict({k:T(J[k]) for k in('H','K','An','S','E','G','N','Ball')},Hr=rH*kid),k=kid,headk=hk,stiff=p.get('stiff',222),tails=tails)

def sole(m,h,c):return m*np.clip((yy-h)/1.5,0,1),c
def sneaker(c,s=WHITE):
    m=curve((203,1397),(232,1415),(262,1398),(276,1387),(306,1410),(334,1434),(366,1449),(390,1461),(395,1476),(386,1492),(350,1499),(290,1498),(230,1492),(196,1484),(188,1466),(190,1440),(196,1415));f=flat(c);f=over(f,s,np.clip((yy-1470-(xx-190)*.045)/1.5,0,1));f=over(f,INK,stroke(2.4,(186,1470),(290,1474),(396,1479)))
    for k in range(4):f=over(f,WHITE,line([(276+k*17,1410+k*9),(296+k*17,1402+k*11)],4))
    return garment(m,f),m
def boot(c,s=BLK,h=1290,buckles=None):
    m=curve((188,h),(240,h-6),(300,h),(300,1370),(312,1408),(350,1436),(390,1456),(402,1478),(392,1498),(300,1502),(200,1502),(184,1486),(184,1400));f=over(flat(c),s,np.clip((yy-1482)/1.5,0,1));f=over(f,INK,stroke(2.4,(180,1482),(404,1482)))
    for y in buckles or []:f=over(f,INK,poly((184,y-9),(306,y-9),(306,y+9),(184,y+9)));f=over(f,(200,200,196),poly((262,y-6),(292,y-6),(292,y+6),(262,y+6)))
    return garment(m,f),m
def brogue(c,s=(40,40,44),spat=None):
    m=curve((202,1392),(240,1404),(284,1390),(306,1420),(346,1444),(392,1462),(404,1480),(392,1494),(320,1494),(268,1486),(246,1498),(194,1498),(188,1470),(192,1430));f=over(flat(c),s,np.clip((yy-1482)/1.5,0,1));f=over(f,INK,stroke(2,(330,1438),(322,1460),(334,1482)))
    if spat:f=over(f,spat,poly((150,1380),(318,1380),(318,1440),(290,1462),(150,1470)));f=over(f,INK,stroke(2,(318,1432),(290,1462),(186,1470)))
    return garment(m,f),m
def heel(c):m=np.maximum(curve((196,1420),(206,1412),(232,1440),(290,1470),(320,1452),(352,1462),(396,1482),(400,1494),(330,1498),(286,1494),(236,1466),(206,1470),(190,1446)),poly((192,1440),(222,1450),(212,1500),(198,1500)));i,a=foot(SKIN_NOW);return over(i,garment(m,flat(c)),m),np.maximum(a*(yy<1478),m)
def slipper(c,fluff=WHITE):
    m=curve((192,1462),(230,1470),(280,1450),(300,1418),(350,1430),(394,1456),(402,1480),(390,1498),(290,1500),(200,1498),(186,1482));f=over(flat(c),(120,116,112),np.clip((yy-1486)/1.5,0,1));q=curve((268,1452),(272,1420),(300,1398),(336,1408),(344,1432),(320,1448),(296,1464));i,a=foot(SKIN_NOW);return over(over(i,garment(m,f),m),garment(q,fluff),q),np.maximum(a*(yy<1486),np.maximum(m,q))
def foot(c):m=curve((206,1390),(280,1388),(304,1428),(346,1452),(390,1466),(402,1482),(388,1496),(320,1496),(260,1488),(214,1496),(192,1480),(196,1440));f=flat(c);f=over(f,INK,stroke(2,(372,1466),(378,1482)));return garment(m,f),m
SHOES=dict(sneaker=sneaker,boot=boot,brogue=brogue,heel=heel,slipper=slipper,foot=foot)

# details: each takes (picture, garment mask) and returns the picture
band=lambda c,y0,y1:lambda f,m:rib(f,c,m*np.clip(yy-y0,0,1)*np.clip(y1-yy,0,1))
patch=lambda c,*p:lambda f,m:rib(f,c,curve(*p)*m)
plate=lambda c,*p:lambda f,m:rib(f,c,poly(*p)*m)
seamline=lambda *p,w=2.2,c=INK:lambda f,m:over(f,c,stroke(w,*p)*m)
def stripes(c,step,wid,y0=0,y1=1536):return lambda f,m:over(f,c,m*(np.mod(yy,step)<wid)*(yy>y0)*(yy<y1))
def check(c,step,wid,k=.5):return lambda f,m:over(over(f,c,m*(np.mod(yy,step)<wid)*k),c,m*(np.mod(xx,step)<wid)*k)
def dots(c,step,r):return lambda f,m:over(f,c,m*np.clip(r+.5-np.hypot(np.mod(xx+(np.floor(yy/step)%2)*step/2,step)-step/2,np.mod(yy,step)-step/2),0,1))
def item(c,*p):return lambda:(lambda m:(garment(m,c),m))(curve(*p))
exec(open(HERE+'/crew.py',encoding='utf8').read())
if __name__=='__main__':OUTDIR,NAME=sys.argv[1:3];paint.start(OUTDIR);person(PEOPLE[NAME])
