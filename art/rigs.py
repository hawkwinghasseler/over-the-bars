# rigs.py PARTS OUT.json rider|VEHICLE : bones, draw order, shirt mesh and breathing for one figure. y is up, 800 units = 1 metre.
# Slots named far_* are drawn behind the vehicle (rider) or behind the rider (vehicle); the game draws the layers in that order.
import sys,json,math,os,shutil,numpy as np
P,OUT,KIND=sys.argv[1:4];D=json.load(open(P+'/parts.json'));M=D['parts']
img=os.path.dirname(OUT)+'/images';shutil.rmtree(img,ignore_errors=True);os.makedirs(img)
for n in M:shutil.copy(f'{P}/{n}.png',f'{img}/{n}.png')
bones=[];bind={};slots=[];att={};anims={}
def R(a):a=math.radians(a);return np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]])
ang=lambda v:math.degrees(math.atan2(v[1],v[0]));rnd=lambda v:round(float(v),4)
def bone(n,par=None,o=(0,0),a=0,length=0):      # o, a: where the bone sits in the drawing
    po,pa=bind.get(par,(np.zeros(2),0));l=R(-pa)@(np.array(o,float)-po);b={'name':n};par and b.update(parent=par)
    b.update({k:rnd(v) for k,v in dict(x=l[0],y=l[1],rotation=a-pa,length=length).items()});bones.append(b);bind[n]=(np.array(o,float),a)
def slot(name,bn,part,off=(0,0),color=None,flip=0):    # off: where the picture's own origin sits in the drawing
    m=M[part];o,a=bind[bn];c=np.array([m['x']+m['w']/2,-(m['y']+m['h']/2)])
    c=R(-a)@(R(flip)@c+np.array(off,float)-o);s=dict(name=name,bone=bn,attachment=part);color and s.update(color=color);slots.append(s)
    att[name]={part:dict(x=rnd(c[0]),y=rnd(c[1]),rotation=flip-a,width=m['w'],height=m['h'])}
FAR='B9B9BFFF'
if KIND=='rider':
    J=D['joints'];hip=np.array([J['H'][0],-J['H'][1]],float);V=lambda q:np.array([q[0],-q[1]],float)-hip;OFF=-hip
    H,K,An,S,E,G,N=[V(J[k]) for k in('H','K','An','S','E','G','N')];ln=lambda a,b:np.linalg.norm(b-a)
    bone('hip');J['H']=np.array(J['H'],float);bone('pelvis','hip',H,0,60);bone('torso','hip',H,90,380)
    k=D.get('k',1);T=lambda p:J['H']+(np.array(p,float)-J['H'])*k;bone('ribs','torso',V(T((288,440))),90,60);bone('belly','torso',V(T((300,612))),90,40);hk=D.get('headk',1);sk=lambda x,y:N+(np.array((x-312,262-y),float))*k*hk;bone('neck','torso',N,90,48);bone('head','neck',sk(316,214),90,120);bone('shoulders','torso',S,90)
    for s in 'nf':
        bone('thigh_'+s,'hip',H,ang(K-H),ln(H,K));bone('shin_'+s,'thigh_'+s,K,ang(An-K),ln(K,An));bone('foot_'+s,'shin_'+s,An,0,90)
        bone('uarm_'+s,'shoulders',S,ang(E-S),ln(S,E));bone('farm_'+s,'uarm_'+s,E,ang(G-E),ln(E,G))
    ss=lambda x,a,b:(lambda t:t*t*(3-2*t))(min(1,max(0,(x-a)/(b-a))))
    def skin(name,part,bn,nx,ny,weigh,color=None):       # a picture on a grid; weigh(x, y down, in the drawing) shares each corner out between bones
        m=M[part];idx={b['name']:i for i,b in enumerate(bones)};uv=[];vs=[];X=nx+1
        for j in range(ny+1):
            for i in range(nx+1):
                x=m['x']+i/nx*m['w'];y=m['y']+j/ny*m['h'];w={n:q for n,q in weigh(x,y).items() if q>.002};t=sum(w.values());r=[len(w)]
                for n,q in w.items():o,a=bind[n];l=R(-a)@(V((x,y))-o);r+=[idx[n],rnd(l[0]),rnd(l[1]),round(q/t,5)]
                uv.append((round(i/nx,5),round(j/ny,5)));vs.append(r)
        tri=[q for j in range(ny) for i in range(nx) for a in [j*X+i] for q in(a,a+1,a+X,a+1,a+X+1,a+X)]
        hull=list(range(X))+[j*X+nx for j in range(1,ny+1)]+[ny*X+i for i in range(nx-1,-1,-1)]+[j*X for j in range(ny-1,0,-1)];order=hull+[i for i in range(len(vs)) if i not in set(hull)];new={o:i for i,o in enumerate(order)}
        s=dict(name=name,bone=bn,attachment=part);color and s.update(color=color);slots.append(s)
        att[name]={part:dict(type='mesh',uvs=[q for o in order for q in uv[o]],triangles=[new[i] for i in tri],vertices=[q for o in order for q in vs[o]],hull=len(hull),width=m['w'],height=m['h'])}
    grown=lambda x,y:J['H']+(np.array((x,y))-J['H'])/k      # where a point of a child's drawing is on an adult
    def leg(s,p,c):
        for q in 'of':slot(f'{p}thigh_{q}','thigh_'+s,'thigh_'+q,OFF,c);slot(f'{p}shin_{q}','shin_'+s,'shin_'+q,OFF,c)
        if grown(0,M['shoe']['y'])[1]>1370:slot(p+'shoe','foot_'+s,'shoe',OFF,c)
        else:                                             # a boot: the shaft goes with the shin and bends at the ankle
            def shaft(x,y):q=1-ss(grown(x,y)[1],1345,1425);return {'shin_'+s:q,'foot_'+s:1-q}
            skin(p+'shoe','shoe','foot_'+s,6,18,shaft,c)
    def arm(s,p,c):
        for q in 'of':slot(f'{p}uarm_{q}','uarm_'+s,'upperarm_'+q,OFF,c);slot(f'{p}farm_{q}','farm_'+s,'forearm_'+q,OFF,c)
        slot(p+'sleeve','uarm_'+s,'sleeve',OFF,c)
    arm('f','far_',FAR);leg('f','far_',FAR);slot('far_shorts_o','thigh_f','shortsleg_o',OFF);slot('far_shorts_f','thigh_f','shortsleg_f',OFF,'C8C8CCFF')
    # hair and capes: a chain of bones the game swings, bending one mesh
    tails=[]
    for n,t in enumerate(D.get('tails',[])):
        p=[V(q) for q in t['path']];nm=t['part'];par=t['parent']
        for i in range(len(p)-1):bone(f'{nm}_{i}',par if i==0 else f'{nm}_{i-1}',p[i],ang(p[i+1]-p[i]),ln(p[i],p[i+1]))
        tails.append((nm,p,t['front']))
    def tail(nm,p):
        L=[ln(a,c) for a,c in zip(p,p[1:])];n=len(p)-1
        def near(x,y):                                    # blend into the next bone towards each joint
            q=V((x,y));u=[min(1,max(0,np.dot(q-p[i],p[i+1]-p[i])/L[i]**2)) for i in range(n)];b=min(range(n),key=lambda i:ln(q,p[i]+(p[i+1]-p[i])*u[i]));t=u[b]
            w={b:1.5-t,b+1:t-.5} if t>.5 and b<n-1 else {b:.5+t,b-1:.5-t} if t<.5 and b>0 else {b:1};return {f'{nm}_{i}':q for i,q in w.items()}
        skin(nm,nm,f'{nm}_0',3,16,near)
    for nm,p,front in tails:
        if not front:tail(nm,p)
    slot('seat_o','pelvis','seat_o',OFF);leg('n','',None);slot('shorts_o','thigh_n','shortsleg_o',OFF);slot('seat_f','pelvis','seat_f',OFF);slot('shorts_f','thigh_n','shortsleg_f',OFF);
    # head and neck are one picture that bends in a narrow column between jaw and collar; chin, hair and helmet stay stiff
    stiff=D.get('stiff',222)
    def nape(x,y):
        x,y=np.array((312,262))+(grown(x,y)-np.array((312,262)))/hk;q=ss(y,stiff,276)*ss(x,262,292)*(1-ss(x,350,372)) if y<276 else 1;return {'neck':q,'head':1-q}
    skin('head','head','head',14,22,nape)
    # the shirt is a grid that follows ribs, belly, shoulders and pelvis
    def shirt(x,y):
        ax,ay=grown(x,y);w={'ribs':.95*math.exp(-((ay-440)/95)**2),'belly':.9*math.exp(-((ay-612)/62)**2)*ss(ax,215,345),'shoulders':.75*(1-ss(ay,262,350)),'pelvis':.75*ss(ay,632,726)}
        t=sum(w.values());w={n:q/max(t,1) for n,q in w.items()};w['torso']=max(0,1-sum(w.values()));return dict(sorted(w.items(),key=lambda q:-q[1])[:4])
    skin('torso','torso','torso',8,20,shirt)
    for nm,p,front in tails:
        if front:tail(nm,p)
    arm('n','',None)
    def ease(ks):
        for a,c in zip(ks,ks[1:]):dt=c['time']-a['time'];a['curve']=[q for f in a if f not in('time','curve') for q in(rnd(a['time']+dt*.42),a[f],rnd(a['time']+dt*.58),c[f])]
        return ks
    env=[(0,0),(1.7,1),(3.5,0),(4,0)];late=[(0,0),(.15,0),(1.95,1),(3.6,0),(4,0)]
    tr=lambda x,y,e=env:ease([dict(time=t,x=rnd(x*v*k),y=rnd(y*v*k)) for t,v in e]);sc=lambda x,y:ease([dict(time=t,x=rnd(1+(x-1)*v),y=rnd(1+(y-1)*v)) for t,v in env])
    anims['breathe']={'bones':{'ribs':{'translate':tr(11,-12),'scale':sc(1.03,1.18)},'belly':{'translate':tr(2,-15,late)},'shoulders':{'translate':tr(20,5)},'neck':{'translate':tr(13,2)}}}
elif KIND in('penny','unicycle','tandem'):
    # pedals come in pairs; the front (or only) pair is crank, a second pair is crank2
    wf,wr,L=dict(penny=((0,0),(-622,-350),118),unicycle=((0,0),None,95),tandem=((475,52),(-1025,52),118))[KIND];sets=[('',(0,0))]+([('2',(-690,0))] if KIND=='tandem' else [])
    bone('chassis');wr and bone('wheel_r','chassis',wr);bone('wheel_f','chassis',wf)
    for n,o in sets:bone('crank'+n,'chassis',o);bone('pedal_n'+n,'crank'+n,(o[0]+L,0));bone('pedal_f'+n,'crank'+n,(o[0]-L,0));slot('far_pedal'+n,'pedal_f'+n,'pedal',(o[0]-L,0));slot('far_crank'+n,'crank'+n,'crank',o,FAR,180)
    if KIND=='unicycle':slot('wheel_f','wheel_f','wheel')
    else:slot('wheel_r','wheel_r','wheel_r' if KIND=='penny' else 'wheel',wr);slot('wheel_f','wheel_f','wheel_f' if KIND=='penny' else 'wheel',wf)
    for n in dict(penny=('frame','saddle','bars','grip','fork'),unicycle=('saddle','frame'),tandem=('chain','saddle','frame','bars','grip'))[KIND]:slot(n,'chassis',n)
    for n,o in sets:
        if KIND=='tandem':slot('chainring'+n,'crank'+n,'chainring',o)
        slot('pedal'+n,'pedal_n'+n,'pedal',(o[0]+L,0));slot('crank'+n,'crank'+n,'crank',o)
elif KIND=='pogo':
    bone('chassis');bone('wheel_f','chassis',(28,-300));bone('axle_f','chassis',(28,-300));slot('rod','axle_f','rod',(28,-300));slot('spring','axle_f','spring',(28,-276));slot('frame','chassis','frame');slot('grip','chassis','grip')
elif KIND in('chair','tub','trolley','soapbox'):
    # over_ slots are drawn in front of the riders
    xr,xf,y=dict(chair=(-236,236,-60),tub=(-400,400,-60),trolley=(-300,330,-330),soapbox=(-400,410,-50))[KIND];bone('chassis');bone('wheel_r','chassis',(xr,y));bone('wheel_f','chassis',(xf,y));under,front=dict(chair=(('base','back','seat'),('arm',)),tub=(('back',),('legs','front')),trolley=(('far','frame'),('near',)),soapbox=(('back',),('legs','front')))[KIND]
    W=lambda p:[slot(p+w,w,'wheel',(x,y)) for w,x in(('wheel_r',xr),('wheel_f',xf))]
    if KIND=='chair':W('')
    if KIND=='trolley':W('')
    for n in under:slot(n,'chassis',n)
    if KIND=='trolley':bone('blower','chassis',(-400,170));slot('blower','blower','blower')
    if KIND in('tub','soapbox'):slot('over_legs','chassis','legs');W('over_');slot('over_front','chassis','front')
    else:
        for n in front:slot('over_'+n,'chassis',n)
elif KIND=='bicycle':
    bone('chassis');bone('wheel_r','chassis',(-335,52));bone('wheel_f','chassis',(475,52));bone('crank','chassis');bone('pedal_n','crank',(118,0));bone('pedal_f','crank',(-118,0))
    slot('far_pedal','pedal_f','pedal',(-118,0));slot('far_crank','crank','crank',color=FAR,flip=180)
    slot('wheel_r','wheel_r','wheel',(-335,52));slot('wheel_f','wheel_f','wheel',(475,52));slot('chain','chassis','chain')
    for n in('saddle','frame','bars','grip'):slot(n,'chassis',n)
    slot('chainring','crank','chainring');slot('pedal','pedal_n','pedal',(118,0));slot('crank','crank','crank')
elif KIND in('skateboard','longboard'):
    x,y=dict(skateboard=(215,-75),longboard=(285,-85))[KIND]
    bone('chassis');bone('wheel_r','chassis',(-x,y));bone('wheel_f','chassis',(x,y))
    slot('frame','chassis','frame');slot('wheel_r','wheel_r','wheel',(-x,y));slot('wheel_f','wheel_f','wheel',(x,y))
elif KIND in('kickscooter','escooter'):
    r,f,y=dict(kickscooter=(-345,385,-28),escooter=(-450,490,0))[KIND]
    bone('chassis');bone('wheel_r','chassis',(r,y));bone('wheel_f','chassis',(f,y));bone('axle_f','chassis',(f,y))
    slot('wheel_r','wheel_r','wheel',(r,y));slot('wheel_f','wheel_f','wheel',(f,y));slot('frame','chassis','frame');slot('fork','axle_f','fork',(f,y));slot('grip','chassis','grip')
else:
    bone('chassis');bone('wheel_r','chassis',(-470,-30));bone('wheel_f','chassis',(560,-18));bone('axle_f','chassis',(560,-18));bone('swing','chassis',(-80,-20))
    slot('far_peg','chassis','peg',(30,4),FAR)
    slot('fork_top','chassis','fork_top');slot('wheel_f','wheel_f','wheel_f',(560,-18));slot('fork_low','axle_f','fork_low',(560,-18))
    slot('wheel_r','wheel_r','wheel_r',(-470,-30));slot('chain','swing','chain',(-80,-20));slot('swingarm','swing','swingarm',(-80,-20))
    for n in('frame','bars','body','grip'):slot(n,'chassis',n)
    slot('peg','chassis','peg')
json.dump(dict(skeleton=dict(hash='',spine='4.2.0',x=-600,y=-900,width=1400,height=1800,fps=30,images='./images/'),bones=bones,slots=slots,ik=[],skins=[dict(name='default',attachments=att)],animations=anims),open(OUT,'w'))
