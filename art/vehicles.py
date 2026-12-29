# vehicles.py OUT NAME : draws a vehicle's parts in code. y goes UP here, 800 units = 1 metre, origin at the pedals or foot pegs.
import sys,os,numpy as np,cv2;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import paint
from paint import *
OUTDIR,NAME=sys.argv[1:3];paint.start(OUTDIR)
BW,BH,OX,OY=2000,1500,900,1000
MET=(190,186,180);BLK=(58,58,60);b=lambda x,y:(x+OX,OY-y)
def new():return flat(INK,BH,BW),np.zeros((BH,BW),np.float32)
def stroke(ia,pts,w,c):
    p=[b(*q) for q in pts];o=line(p,w+2*OW-2,BW,BH);return over(over(ia[0],INK,o),c,line(p,w-1,BW,BH)),np.maximum(ia[1],o)
def blob(ia,pts,c,smooth=True):
    p=[b(*q) for q in (spline(pts) if smooth else pts)];m=mask(p,BW,BH);return over(over(ia[0],INK,m),c,shrink(m,OW)),np.maximum(ia[1],m)
def mark(ia,pts,c,smooth=True):           # colour on top, no outline
    return over(ia[0],c,mask([b(*q) for q in (spline(pts) if smooth else pts)],BW,BH)*ia[1]),ia[1]
def put(n,ia):save(n,ia[0],ia[1],(-OX,-OY))
def disc(sz,fn):
    im=np.zeros((sz*SS,sz*SS,4),np.uint8);fn(im,sz*SS/2);im=im.astype(np.float32);al=im[...,3:]/255;pm=cv2.resize(im[...,:3]*al,(sz,sz),interpolation=cv2.INTER_AREA);al=cv2.resize(al,(sz,sz),interpolation=cv2.INTER_AREA);return pm/np.maximum(al[...,None],1e-4),al
def ring(im,c,r,w,col):cv2.circle(im,(int(c),)*2,int(r*SS),(*col,255),int(w*SS),cv2.LINE_8)
def dot(im,c,r,col,at=(0,0)):cv2.circle(im,(int(c+at[0]*SS),int(c+at[1]*SS)),int(r*SS),(*col,255),-1)
def wheel(name,R,tyre,knobs=0,spokes=16,hub=20,reflector=False,brake=0):
    def fn(im,c):
        p=lambda r,q:(int(c+np.cos(q)*r*SS),int(c+np.sin(q)*r*SS))
        for k in range(spokes):cv2.line(im,(int(c),)*2,p(R-tyre-4,k*2*np.pi/spokes),(120,118,116,255),int(2.6*SS))
        for k in range(knobs):
            t=k*2*np.pi/knobs;cv2.line(im,p(R-12,t),p(R-5,t),(*INK,255),14*SS);cv2.line(im,p(R-14,t),p(R-9,t),(46,46,48,255),8*SS)
        e=R-(8 if knobs else 0);ring(im,c,e-tyre/2,tyre,(40,40,42));ring(im,c,e-1.5,3,INK);ring(im,c,e-tyre-2,9,INK);ring(im,c,e-tyre-2,4.5,MET)
        if reflector:t=np.radians(11.25);cv2.line(im,p(150,t),p(178,t),(*INK,255),20*SS);cv2.line(im,p(153,t),p(175,t),(60,150,240,255),12*SS)
        if brake:
            dot(im,c,brake+5,INK);dot(im,c,brake,MET);dot(im,c,brake-16,INK);dot(im,c,brake-21,(150,146,142))
            for k in range(8):t=k*np.pi/4;dot(im,c,5,INK,(np.cos(t)*(brake-8),np.sin(t)*(brake-8)))
        dot(im,c,hub,INK);dot(im,c,hub-6,MET)
    sz=2*R+10;im,al=disc(sz,fn);save(name,im,al,(-sz/2,-sz/2),0)
def bicycle():
    FR=(96,128,40);RA,FA=(-335,52),(475,52);SEATT=(-150,366);HT,HB=(346,478),(378,356)
    ia=new()
    for q in([RA,(0,0)],[RA,(-140,330)]):ia=stroke(ia,q,11,FR)
    ia=stroke(ia,[(-203,502),SEATT],12,MET)
    for q in([(0,0),SEATT],[(-138,322),(360,420)],[(0,0),(374,372)]):ia=stroke(ia,q,19,FR)
    ia=stroke(ia,[HB,(390,316),(430,190),FA],13,FR);put('frame',stroke(ia,[HT,HB],25,FR))
    ia=stroke(new(),[HT,(326,560)],12,MET);put('bars',stroke(ia,spline([(326,560),(336,612),(326,654),(290,673),(236,670)],False),11,MET))
    put('grip',stroke(new(),[(292,674),(230,670)],19,BLK))
    put('saddle',blob(new(),[(-292,494),(-262,503),(-205,494),(-150,494),(-102,488),(-96,478),(-140,470),(-195,456),(-240,448),(-284,462)],BLK))
    wheel('wheel',246,20,reflector=True)
    def cr(im,c):
        dot(im,c,56,INK);dot(im,c,50,MET)
        for k in range(5):t=np.radians(k*72+36);q=(np.cos(t)*30,np.sin(t)*30);dot(im,c,13,INK,q);dot(im,c,9,(120,118,116),q)
    im,al=disc(120,cr);save('chainring',im,al,(-60,-60),0)
    a=np.zeros((BH,BW),np.float32)
    for q in([(-335,76),(0,54)],[(-335,28),(0,-54)]):a=np.maximum(a,line([b(*v) for v in q],5,BW,BH))
    put('chain',(flat(INK,BH,BW),a))
    put('crank',stroke(new(),[(0,0),(118,0)],15,MET));put('pedal',stroke(new(),[(-36,0),(36,0)],13,BLK))
def motorbike():
    RED=(52,66,214);WHT=(232,238,240);GRY=(104,102,100);DK=(74,72,72)
    # frame, engine and exhaust
    ia=stroke(new(),[(-90,60),(-120,330),(330,430)],20,DK);ia=stroke(ia,[(330,430),(300,120),(60,-30),(-80,20)],20,DK)
    ia=stroke(ia,[(150,120),(270,150),(262,30),(140,-20),(-60,60),(-230,150)],24,MET)
    ia=blob(ia,[(-70,130),(-80,10),(-20,-50),(120,-62),(200,-20),(206,70),(120,130)],GRY)
    ia=blob(ia,[(70,110),(96,300),(236,280),(200,86)],GRY,False)
    for k in range(5):t=k/5;ia=stroke(ia,[(66+30*t,138+t*150),(232+22*t,116+t*150)],3,DK)
    for c,r in(((26,34),62),((132,20),40)):
        q=[(c[0]+np.cos(t)*r,c[1]+np.sin(t)*r) for t in np.linspace(0,2*np.pi,28,endpoint=False)];ia=blob(ia,q,(150,146,142))
    ia=blob(ia,[(-420,300),(-400,250),(-190,140),(-170,176),(-200,214),(-390,320)],MET)
    put('frame',ia)
    # bodywork: tail, seat, tank with shroud, front number plate
    ia=blob(new(),[(-560,470),(-420,420),(-250,370),(-90,350),(-70,430),(-250,440),(-430,470)],RED)
    ia=blob(ia,[(-440,462),(-300,478),(-120,468),(20,500),(110,548),(150,520),(90,450),(-40,410),(-240,420),(-400,440)],BLK)
    ia=blob(ia,[(40,470),(120,560),(230,560),(330,500),(340,430),(250,250),(150,230),(100,340)],RED)
    ia=mark(ia,[(120,430),(240,520),(300,480),(236,330),(180,320)],WHT)
    ia=blob(ia,[(352,610),(410,590),(432,440),(384,420),(350,500)],WHT);put('body',ia)
    ia=stroke(new(),[(352,520),(330,600),(262,618)],15,MET);put('bars',ia)
    put('grip',stroke(new(),[(290,612),(222,622)],20,BLK))
    put('fork_top',stroke(new(),[(326,560),(420,300)],26,MET))
    # these two are drawn about their own pivots: the front axle and the swingarm bolt
    ia=stroke(new(),[(0,0),(-104,288)],24,RED);ia=blob(ia,[(-250,250),(-120,300),(40,310),(170,262),(20,282),(-110,262)],RED);put('fork_low',ia)
    put('swingarm',stroke(stroke(new(),[(0,0),(-390,-10)],26,MET),[(-300,-4),(-392,-10)],34,MET))
    a=np.zeros((BH,BW),np.float32)
    for q in([(-390,30),(0,26)],[(-390,-48),(0,-20)]):a=np.maximum(a,line([b(*v) for v in q],6,BW,BH))
    put('chain',(flat(INK,BH,BW),a))
    put('peg',stroke(new(),[(-26,0),(26,0)],13,BLK))
    wheel('wheel_r',270,46,30,18,30,brake=62);wheel('wheel_f',282,34,34,20,24,brake=74)
def small_wheel(name,R,colour,hub):
    def fn(im,c):dot(im,c,R,INK);dot(im,c,R-6,colour);dot(im,c,hub+5,INK);dot(im,c,hub,MET);dot(im,c,5,INK,(hub*.45,0));dot(im,c,5,INK,(-hub*.45,0))
    sz=2*R+10;im,al=disc(sz,fn);save(name,im,al,(-sz/2,-sz/2),0)
def deck(L,wood,tail,thick=14):
    top=[(-L-tail,52),(-L-tail*.5,24),(-L,2),(-L*.5,-3),(0,-5),(L*.5,-3),(L,2),(L+tail*.5,24),(L+tail,52)]
    ia=stroke(new(),spline([(x,y-thick/2) for x,y in top],False),thick+4,wood);a=ia[1]
    return over(ia[0],(44,42,42),line([b(*q) for q in spline([(x,y+1) for x,y in top],False)],6,BW,BH)*a),a      # grip tape
def truck(ia,x,y):ia=blob(ia,[(x-46,-12),(x+46,-12),(x+22,-40),(x-22,-40)],MET,False);return stroke(ia,[(x,-34),(x,y)],20,MET)
def skateboard():
    ia=truck(truck(new(),-215,-75),215,-75);d=deck(265,(70,120,214),85);put('frame',(over(ia[0],d[0],d[1]),np.maximum(ia[1],d[1])));small_wheel('wheel',45,(206,232,240),17)
def longboard():
    ia=truck(truck(new(),-285,-85),285,-85);ia=blob(ia,[(-180,-10),(-160,-58),(160,-58),(180,-10)],(66,62,60),False);ia=mark(ia,[(96,-30),(140,-30),(140,-40),(96,-40)],(120,220,90),False)
    d=deck(350,(150,120,40),44,16);put('frame',(over(ia[0],d[0],d[1]),np.maximum(ia[1],d[1])));small_wheel('wheel',62,(80,170,240),26)
def scooter(col,wr,wf,top,bars,R,power):
    ia=stroke(new(),[wr,(wr[0]+90,-12)],16,MET)
    ia=stroke(ia,[(wf[0]-250,-14),(wf[0]-150,20),(wf[0]-78,250)],26,col)
    x0,x1=wr[0]+75,wf[0]-205
    if power:
        ia=blob(ia,[(x0,2),(x1+10,2),(x1-20,-58),(x0+14,-58)],col,False);ia=mark(ia,[(x0+40,-22),(x1-50,-22),(x1-56,-34),(x0+44,-34)],(90,220,150),False)
    else:ia=blob(ia,[(x0,2),(x1+10,2),(x1-4,-28),(x0+10,-28)],col,False)
    i,a=ia;i=over(i,(44,42,42),line([b(x0+8,-3),b(x1,-3)],7,BW,BH)*a);ia=(i,a)
    ia=stroke(ia,[(wf[0]-70,250),top],16 if not power else 24,MET if not power else (70,66,64))
    ia=stroke(ia,[(wf[0]-64,205),(wf[0]-82,300)],28,col)
    ia=stroke(ia,[top,(top[0]-8,top[1]+22),bars],13,MET if not power else (70,66,64))
    if power:
        ia=blob(ia,[(top[0]-6,top[1]-60),(top[0]+34,top[1]-52),(top[0]+34,top[1]-90),(top[0]+2,top[1]-96)],(150,236,250),False)
        ia=stroke(ia,[(wr[0]-R*1.12,R*.62),(wr[0]-R*.92,R*.9)],16,(48,48,200))
    ia=stroke(ia,[(wr[0]+np.cos(t)*(R+18),np.sin(t)*(R+18)) for t in np.linspace(np.radians(150),np.radians(25),16)],10,(70,66,64));put('frame',ia)
    put('fork',stroke(new(),[(0,0),(-62,212)],18,col));put('grip',stroke(new(),[(bars[0]+30,bars[1]),(bars[0]-34,bars[1])],20,BLK))
def kickscooter():
    # the folding aluminium kind: bare metal, low thin deck, tiny see-through wheels, skinny T-bar, foam grips
    ALU=(214,210,204);SHADE=(168,162,156);FOAM=(60,60,214);r,f,y=-345,385,-28
    ia=blob(new(),[(r-8,y+14),(r+92,-2),(r+92,-26),(r-8,y-14)],ALU,False)
    ia=blob(ia,[(r+70,0),(238,0),(250,-10),(238,-26),(r+76,-26)],ALU,False);ia=mark(ia,[(r+80,-17),(236,-17),(236,-24),(r+84,-24)],SHADE,False)
    i,a=ia;ia=(over(i,(44,42,42),line([b(r+84,-3),b(196,-3)],6,BW,BH)*a),a)
    ia=stroke(ia,[(228,-12),(300,64),(342,150)],20,ALU)                                   # neck
    ia=blob(ia,[(268,20),(308,8),(330,52),(296,78),(264,56)],SHADE);ia=stroke(ia,[(276,58),(238,84)],7,BLK)   # folding hinge and its lever
    ia=stroke(ia,[(366,96),(292,700)],15,ALU);ia=stroke(ia,[(350,226),(322,452)],22,ALU)  # T-bar, sleeve
    ia=stroke(ia,[(330,440),(300,446)],8,BLK);ia=stroke(ia,[(362,120),(346,248)],30,ALU)  # clamp, head tube
    ia=stroke(ia,[(292,700),(286,756)],13,ALU);ia=stroke(ia,[(286,758),(262,762)],13,ALU)
    ia=stroke(ia,[(r+np.cos(t)*66,y+np.sin(t)*66) for t in np.linspace(np.radians(158),np.radians(28),14)],9,ALU);put('frame',ia)   # brake over the back wheel
    ia=stroke(new(),[(0,0),(-24,130)],17,ALU);ia=blob(ia,[(-46,120),(0,128),(4,154),(-44,146)],SHADE,False);put('fork',ia)
    put('grip',stroke(new(),[(300,762),(222,766)],24,FOAM));small_wheel('wheel',52,(214,150,70),24)
def escooter():
    scooter((72,70,70),(-450,0),(490,0),(338,790),(300,807),130,True);wheel('wheel',130,38,0,6,34)
dict(bicycle=bicycle,motorbike=motorbike,skateboard=skateboard,longboard=longboard,kickscooter=kickscooter,escooter=escooter)[NAME]();paint.finish()
