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
    bone('hip');bone('pelvis','hip',H,0,60);bone('torso','hip',H,90,380)
    bone('ribs','torso',V((288,440)),90,60);bone('belly','torso',V((300,612)),90,40);bone('neck','torso',N,90);bone('head','neck',N,90,120);bone('shoulders','torso',S,90)
    for s in 'nf':
        bone('thigh_'+s,'hip',H,ang(K-H),ln(H,K));bone('shin_'+s,'thigh_'+s,K,ang(An-K),ln(K,An));bone('foot_'+s,'shin_'+s,An,0,90)
        bone('uarm_'+s,'shoulders',S,ang(E-S),ln(S,E));bone('farm_'+s,'uarm_'+s,E,ang(G-E),ln(E,G))
    def leg(s,p,c):
        for q in 'of':slot(f'{p}thigh_{q}','thigh_'+s,'thigh_'+q,OFF,c);slot(f'{p}shin_{q}','shin_'+s,'shin_'+q,OFF,c)
        slot(p+'shoe','foot_'+s,'shoe',OFF,c)
    def arm(s,p,c):
        for q in 'of':slot(f'{p}uarm_{q}','uarm_'+s,'upperarm_'+q,OFF,c);slot(f'{p}farm_{q}','farm_'+s,'forearm_'+q,OFF,c)
        slot(p+'sleeve','uarm_'+s,'sleeve',OFF,c)
    arm('f','far_',FAR);leg('f','far_',FAR);slot('far_shorts_o','thigh_f','shortsleg_o',OFF);slot('far_shorts_f','thigh_f','shortsleg_f',OFF,'C8C8CCFF')
    slot('seat_o','pelvis','seat_o',OFF);leg('n','',None);slot('shorts_o','thigh_n','shortsleg_o',OFF);slot('seat_f','pelvis','seat_f',OFF);slot('shorts_f','thigh_n','shortsleg_f',OFF);slot('head','head','head',OFF)
    # the shirt is a grid that follows ribs, belly, shoulders and pelvis
    idx={b['name']:i for i,b in enumerate(bones)};m=M['torso'];nx,ny=8,20;W1=nx+1;ss=lambda x,a,b:(lambda t:t*t*(3-2*t))(min(1,max(0,(x-a)/(b-a))));uv=[];vs=[]
    for j in range(ny+1):
        for i in range(nx+1):
            u,v=i/nx,j/ny;x=m['x']+u*m['w'];y=m['y']+v*m['h'];uv.append((round(u,5),round(v,5)))
            w={'ribs':.95*math.exp(-((y-440)/95)**2),'belly':.9*math.exp(-((y-612)/62)**2)*ss(x,215,345),'shoulders':.75*(1-ss(y,262,350)),'pelvis':.75*ss(y,632,726)}
            t=sum(w.values());w={k:q/max(t,1) for k,q in w.items()};w['torso']=max(0,1-sum(w.values()));w=dict(sorted(w.items(),key=lambda q:-q[1])[:4]);t=sum(w.values());w={k:q/t for k,q in w.items() if q/t>.002};t=sum(w.values());r=[len(w)]
            for k,q in w.items():o,a=bind[k];l=R(-a)@(V((x,y))-o);r+=[idx[k],rnd(l[0]),rnd(l[1]),round(q/t,5)]
            vs.append(r)
    tri=[q for j in range(ny) for i in range(nx) for a in [j*W1+i] for q in(a,a+1,a+W1,a+1,a+W1+1,a+W1)]
    hull=list(range(W1))+[j*W1+nx for j in range(1,ny+1)]+[ny*W1+i for i in range(nx-1,-1,-1)]+[j*W1 for j in range(ny-1,0,-1)];order=hull+[i for i in range(len(vs)) if i not in set(hull)];new={o:i for i,o in enumerate(order)}
    slots.append(dict(name='torso',bone='torso',attachment='torso'));att['torso']={'torso':dict(type='mesh',uvs=[q for o in order for q in uv[o]],triangles=[new[i] for i in tri],vertices=[q for o in order for q in vs[o]],hull=len(hull),width=m['w'],height=m['h'])}
    arm('n','',None)
    def ease(ks):
        for a,c in zip(ks,ks[1:]):dt=c['time']-a['time'];a['curve']=[q for f in a if f not in('time','curve') for q in(rnd(a['time']+dt*.42),a[f],rnd(a['time']+dt*.58),c[f])]
        return ks
    env=[(0,0),(1.7,1),(3.5,0),(4,0)];late=[(0,0),(.15,0),(1.95,1),(3.6,0),(4,0)]
    tr=lambda x,y,e=env:ease([dict(time=t,x=rnd(x*v),y=rnd(y*v)) for t,v in e]);sc=lambda x,y:ease([dict(time=t,x=rnd(1+(x-1)*v),y=rnd(1+(y-1)*v)) for t,v in env])
    anims['breathe']={'bones':{'ribs':{'translate':tr(11,-12),'scale':sc(1.03,1.18)},'belly':{'translate':tr(2,-15,late)},'shoulders':{'translate':tr(20,5)},'neck':{'translate':tr(13,2)}}}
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
