// The one graphics program of the page. Every object is a rectangle on the screen that finds, pixel by
// pixel, where its own ray meets the shape (ray marching).
//
// Instance attributes, in the order of VERTEX:
//   r  the rectangle on the canvas            ic  centre of the object, and its kind
//   m0 m1 m2  its rotation
//   ig half width, half height, half depth, scale (workers: puff, tall, stout, size)
//   iu where the glyph lies in the atlas (workers: open mouth, smile, shade of blue, seated)
//   is letters: shear, squash, flash, how far behind it the wall is; cubes: -, ghost, flash, colour; workers: run, squash, eyes up, stride
//   ib cubes: half size; workers: arms up, eyes aside, eyelids, 0 plain, 1 glasses, 2 the lead
// Kinds: 0 ground, 1 letter, 2 worker, 3 letter's shadow on the floor, 4 letter's shadow on the wall,
//        5 soft round shadow, 6 a letter's empty place, 7 cube, 8 the object's shadow on the floor
// Looks ("e"): 0 blueprint, 1 gloss, 2 flat, 3 bold, 4 glass. E holds, for looks 1 to 4, the x up to which each has arrived.
// Lengths are CSS pixels, y down; the light always comes from the upper left, in front.

export const VERTEX = `#version 300 es
layout(location=0)in vec2 a;layout(location=1)in vec4 r;layout(location=2)in vec4 ic;layout(location=3)in vec4 m0;layout(location=4)in vec4 m1;layout(location=5)in vec4 m2;layout(location=6)in vec4 ig;layout(location=7)in vec4 iu;layout(location=8)in vec4 is;layout(location=9)in vec4 ib;
uniform vec2 R;flat out vec4 c,g,uv,s,w;flat out mat3 M;
void main(){c=ic;g=ig;uv=iu;s=is;w=ib;M=mat3(m0.xyz,m1.xyz,m2.xyz);vec2 p=mix(r.xy,r.zw,a)/R*2.-1.;gl_Position=vec4(p.x,-p.y,0,1);}`;

export const FRAGMENT = `#version 300 es
precision highp float;precision highp int;precision highp sampler3D;out vec4 o;
uniform vec2 R,TX,Lp;uniform float D,F,Pad,Dawn,Ou;uniform vec4 E;uniform vec3 eye,Sky,Bg,Bl,Ga,Gb,Oc;uniform mat3 Om;uniform sampler2D S;uniform sampler3D V;
flat in vec4 c,g,uv,s,w;flat in mat3 M;
const vec3 ink=vec3(.133,.024,.18),SUN=vec3(-.36,-.83,.43),FALL=vec3(.30,1.,-.42);
int era(float x){return x<E.w?4:x<E.z?3:x<E.y?2:x<E.x?1:0;}
float aa(float d){return clamp(.5-d*D,0.,1.);}
float box(vec2 p,vec2 h,float soft){vec2 d=smoothstep(h+soft,h-soft,abs(p));return d.x*d.y;}

/* ---------- the set: a floor that curves up into a wall, lit from the upper left ---------- */
vec3 studio(vec2 p){
 float dy=p.y-eye.y,z=dy>1.?eye.z*(1.-(F-eye.y)/dy):-1e4,floorness=smoothstep(-700.,-120.,z);
 float L=max(R.x,F*.9);vec2 q=(p-vec2(R.x*.36,F-L*.20))/L;float pool=exp(-dot(q,q)*5.);
 vec3 wall=Sky*mix(.93,1.05,pool),ground=mix(Sky,vec3(1),.34+.30*exp(-dot(q,q)*3.));
 float near=smoothstep(F+260.,F+40.,p.y);ground=mix(mix(Sky,vec3(1),.40),ground,near);
 vec3 k=min(mix(wall,ground,floorness),vec3(1));k=mix(Sky,k,Dawn);
 return k+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;}
vec3 ground(int e,vec2 p){
 if(e==4)return studio(p);if(e==3)return Bg;if(e==2)return vec3(1.,.44,.66);
 if(e==1){if(Pad>.5){ // the yellow notepad
   float q=mod(p.y,34.);vec3 k=mix(vec3(1.,.965,.70),vec3(.62,.76,.90),aa(abs(q-17.)-.7)*(p.y>F+40.?.3:.8));float m=min(abs(p.x-R.x*.955),abs(p.x-R.x*.955-6.));return mix(k,vec3(.88,.32,.36),aa(m-.8)*.7);}
  float q=mod(p.y,4.);return mix(vec3(.80,.90,1.),vec3(.70,.83,.985),smoothstep(1.4,2.,q)*(1.-smoothstep(3.4,4.,q)))*mix(1.04,.93,p.y/R.y);}
 vec2 k=abs(fract(p/24.)-.5)*24.;return mix(vec3(.925,.918,.953),vec3(.72,.69,.82),aa(length(k-12.)-1.1)*.9);}

/* ---------- light ---------- */
vec3 lamp(){return normalize(vec3((Lp-R*.5)/R.x*.7+vec2(-.42,-.80),.95));}
/** The studio seen in a shiny surface: a large soft window that follows the hand, and a strip light on the right. */
float mirror(vec3 r){vec2 k=r.xy/(1.05+r.z);vec3 l=lamp();vec2 a=k-l.xy/(1.+l.z);a=mat2(.97,-.24,.24,.97)*a;
 return .95*box(a,vec2(.17,.10),.025)+.55*box(k-vec2(.60,.02),vec2(.035,.34),.03);}
// one shape sampled around a point gives its normal: a loop, because written out it is compiled over and over
vec3 corner(int i){return i==0?vec3(1,-1,-1):i==1?vec3(-1,-1,1):i==2?vec3(-1,1,-1):vec3(1);}

/* ---------- the object's own light: which cells of its grid are full ---------- */
vec3 cellOf(vec3 X){vec3 l=transpose(Om)*(X-Oc)/Ou;return vec3(l.x,-l.y-.5,l.z);}
float full(vec3 q){vec3 u=(q+vec3(12.5,.5,12.5))/25.;return u==clamp(u,0.,1.)?texture(V,u).r:0.;}
/** How much of the light from the lamp reaches this cell, 0 to 1. */
float lit(vec3 q,vec3 l,float steps){float k=0.;for(float i=0.;i<steps;i++){vec3 a=q+l*(.35+i*.72);k=max(k,smoothstep(.18,.85,full(a))*(1.-i/steps*.45));}return 1.-k;}
/** The same from a point outside: it starts where the way to the lamp enters the grid, however high the object has jumped. */
float reached(vec3 q,vec3 l){vec3 a=(vec3(-12.5,-.5,-12.5)-q)/l,b=(vec3(12.5,24.5,12.5)-q)/l,m=min(a,b);q+=l*max(0.,max(m.x,max(m.y,m.z)));
 float k=0.;for(float i=0.;i<26.;i++)k=max(k,smoothstep(.18,.85,full(q+l*(.3+i*.8))));return 1.-k;}
vec3 toCells(vec3 v){v=transpose(Om)*v;return vec3(v.x,-v.y,v.z);}

/* ---------- letters: a distance field extruded and rounded; how much depends on the look ---------- */
float TT,rr;
vec2 atl(vec2 q){vec2 u=(q+g.xy)/(2.*g.xy),k=clamp(u,0.,1.);vec2 v=texture(S,mix(uv.xy,uv.zw,k)).rg*vec2(g.w,g.w*g.w);v.x+=length((u-k)*2.*g.xy);return v;}
vec3 undo(vec3 p){float y=(p.y-g.y)/(1.+s.y)+g.y;float k=(g.y-y)/(2.*g.y);return vec3(p.x/(1.-s.y*.5)-s.x*k*k,y,p.z);}
float lmap(vec3 p){p=undo(p);vec2 q=vec2(atl(p.xy).x+rr,abs(p.z)-TT+rr);return min(max(q.x,q.y),0.)+length(max(q,0.))-rr;}
vec3 lnorm(vec3 q){vec3 n=vec3(0);for(int i=0;i<4;i++){vec3 h=corner(i);n+=h*lmap(q+h*1.1);}return normalize(n);}
/** The colour of the glass at this x: it changes along the title. */
vec3 tint(float x){return mix(Ga,Gb,smoothstep(0.,1.,(x-TX.x)/max(TX.y-TX.x,1.)));}

/** The shiny red plastic of 2008. */
vec3 gel(vec3 n,vec3 rd,vec3 deep,vec3 mid,vec3 bright,float rim){float f=max(dot(n,-rd),0.);
 vec3 q=mix(deep,mid,smoothstep(.12,.75,f));q=mix(q,bright,pow(clamp(.62+.5*n.y,0.,1.),2.4)*smoothstep(.15,.7,f)*.95);
 q=mix(q,vec3(1.,.95,.96),min(1.,mirror(reflect(rd,n))));return mix(q,deep*.7,rim*.55);}
/** Coloured glass: dark where it is seen edge on, glowing where the light that came in from above gathers. */
vec3 glass(vec3 n,vec3 rd,vec2 p,vec3 col,float rim){float f=max(dot(n,-rd),0.);vec3 deep=col*col*.62;
 vec3 q=mix(deep,col,smoothstep(.10,.80,f));
 float gather=pow(clamp(.5+.5*dot(n,normalize(vec3(.38,.86,.12))),0.,1.),2.6);
 // a colour that is light by itself glows less, or it would fade into the sky
 float glow=1.-.75*smoothstep(.10,.24,dot(col*col,vec3(.21,.72,.07)));
 q=mix(q,mix(col,vec3(1),.46)*mix(vec3(1),Sky,.25),gather*.80*glow*smoothstep(.08,.5,f));
 q+=col*.22*glow*smoothstep(.75,1.,f);
 q=mix(q,studio(p-n.xy*30.),.10);
 q=mix(q,vec3(1),min(1.,mirror(reflect(rd,n)))*.94);
 q=mix(q,mix(Sky,vec3(1),.6),pow(1.-f,4.)*.55);
 return mix(q,deep*.75,rim*.5);}

vec4 letter(vec2 p,int e){
 TT=e==0?g.z*.5:e==2?max(g.z*.10,1.2):e==3?g.z*.5:g.z;rr=e==1||e==4?TT*.97:min(1.2,TT*.5);
 mat3 I=transpose(M);vec3 rw=normalize(vec3(p,0)-eye),ro=I*(eye-c.xyz),rd=I*rw;vec3 b=vec3(g.xy*(1.+abs(s.y))+vec2(abs(s.x),0),TT+1.5),iv=1./rd,t0=(-b-ro)*iv,t1=(b-ro)*iv,lo=min(t0,t1),hi=max(t0,t1);
 float a=max(max(lo.x,lo.y),lo.z),z=min(min(hi.x,hi.y),hi.z);if(a>z)discard;float m=1e5,tm=a;
 for(int i=0;i<44;i++){float f=lmap(ro+rd*a);if(f<m){m=f;tm=a;}if(f<.12)break;a+=max(f*.82,.35);if(a>z)break;}
 float cov=m<.12?1.:clamp(1.-(m-.12)*D,0.,1.);if(cov<=0.)discard;vec3 q=ro+rd*tm;
 vec3 n=lnorm(q);
 vec3 u=undo(q);vec2 v=atl(u.xy);float rim=1.-smoothstep(0.,2.3,-v.x);
 if(rr>2.){vec2 gr=vec2(atl(u.xy+vec2(2.4,0)).y-atl(u.xy-vec2(2.4,0)).y,atl(u.xy+vec2(0,2.4)).y-atl(u.xy-vec2(0,2.4)).y)/4.8;vec3 nh=normalize(vec3(-gr,(sqrt(2.*max(v.y,0.))+.6)*(rd.z<0.?1.:-1.)));n=normalize(mix(n,nh,.94));}
 float fz=abs(n.z);n=M*n;rw=normalize(mix(rw,vec3(0,0,-1),.85));if(dot(n,rw)>0.)n=normalize(n-1.02*dot(n,rw)*rw);vec3 k;
 if(e==1)k=gel(n,rw,vec3(.52,0.,.10),vec3(.93,.02,.16),vec3(1.,.42,.36),rim*step(.3,fz));
 else if(e==4)k=glass(n,rw,p,tint(p.x),rim);
 else if(e==2)k=vec3(.23,.02,.62);
 else if(e==3)k=fz>.6?Bl:mix(Bl,Bg,mix(.30,.48,clamp(.5-n.y*.5,0.,1.)));
 else{k=fz>.6?vec3(1):vec3(.86,.84,.92);k=mix(k,ink,max(aa(abs(v.x)-1.)*step(.6,fz),aa(abs(abs(u.z)-TT)-.8)*step(fz,.6)));}
 return vec4(mix(k,vec3(1),s.z*.45),1)*cov;}

/* ---------- cubes: w.x half size; s.z flash, s.w colour ---------- */
float bmap(vec3 p){float r=w.x*.24;vec3 e=abs(p)-w.x+r;return length(max(e,0.))+min(max(e.x,max(e.y,e.z)),0.)-r;}
vec3 bnorm(vec3 q){vec3 n=vec3(0);for(int i=0;i<4;i++){vec3 h=corner(i);n+=h*bmap(q+h*.5);}return normalize(n);}
vec3 dye(float i){return i<1.?vec3(.93,.20,.17):i<2.?vec3(1.,.76,.16):i<3.?vec3(.0,.62,.56):i<4.?vec3(.98,.45,.66):i<5.?vec3(.32,.17,.80):i<6.?vec3(.92,.92,.94):i<7.?vec3(.15,.09,.22):i<8.?vec3(.16,.42,.98):i<9.?vec3(.95,.58,.20):i<10.?vec3(.42,.21,.14):i<11.?vec3(.12,.58,.32):i<12.?vec3(.62,.06,.24):i<13.?vec3(1.,.93,.80):vec3(.66,.80,.16);}
vec4 brick(vec2 p,int e){
 mat3 I=transpose(M);vec3 rw=normalize(vec3(p,0)-eye),ro=I*(eye-c.xyz),rd=I*rw,b=vec3(w.x+1.5),iv=1./rd,t0=(-b-ro)*iv,t1=(b-ro)*iv,lo=min(t0,t1),hi=max(t0,t1);
 float a=max(max(lo.x,lo.y),lo.z),z=min(min(hi.x,hi.y),hi.z);if(a>z)discard;float m=1e5,tm=a;
 for(int i=0;i<32;i++){float f=bmap(ro+rd*a);if(f<m){m=f;tm=a;}if(f<.12)break;a+=max(f*.95,.25);if(a>z)break;}
 float cov=m<.12?1.:clamp(1.-(m-.12)*D,0.,1.);if(cov<=0.)discard;vec3 q=ro+rd*tm;
 vec3 n=M*bnorm(q),col=dye(s.w),k;if(dot(n,rw)>0.)n=normalize(n-1.02*dot(n,rw)*rw);
 vec3 b3=smoothstep(vec3(.70),vec3(.93),abs(q)/w.x);float ed=min(1.,b3.x*b3.y+b3.y*b3.z+b3.z*b3.x);
 if(s.y>.5){vec2 f=abs(q.xy)/w.x;float a=q.z>w.x*.9?mix(.10,.34,smoothstep(.84,.92,max(f.x,f.y)))*cov:0.;return vec4(ink*a,a);} // not built yet: its front, as on a pattern to follow
 if(e==0)return vec4(mix(ink,vec3(1),smoothstep(.82,.9,max(abs(n.z),max(abs(n.x),abs(n.y))))),1)*cov;
 if(e==2)return vec4(mix(col*(n.y<-.6?1.:abs(n.z)>.6?.92:.80),vec3(1),s.z*.5),1)*cov;
 vec3 at=cellOf(M*q+c.xyz),up=toCells(n),ln=toCells(SUN);
 float open=1.-.55*full(at+up*.62)-.45*full(at+up*1.35),sun=lit(at+up*.62,ln,7.),di=max(dot(n,SUN),0.);
 if(e==3)k=mix(col*mix(.42,.62,open),col*(n.y<-.6?1.10:1.),smoothstep(.35,.6,sun)*smoothstep(.12,.30,di));
 else{
  vec3 air=mix(Sky,vec3(1),.62),bounce=mix(Sky,vec3(1),.25);
  vec3 low=col*mix(air,bounce,clamp(n.y*.5+.5,0.,1.))*(.30+.38*max(open,0.))+col*col*.10;
  k=low+col*vec3(1.,.96,.90)*.66*sun*smoothstep(-.12,1.,di);
  float fr=pow(1.-max(dot(n,-rw),0.),4.);k+=air*fr*.22*open;
  k=mix(k,vec3(1),min(1.,mirror(reflect(rw,n)))*(e==1?.75:.30)*max(open,0.)*mix(.35,1.,sun));
  k+=ed*.10*sun*air;}
 return vec4(mix(k,vec3(1),s.z*.5),1)*cov;}

/* ---------- workers, in units of their own size, y up from the floor ---------- */
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
float melt(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float bob(){return abs(sin(s.w))*.045*s.x;}
/** From a point beside the worker to its own proportions, upright and at rest. */
vec3 own(vec3 p){vec3 q=vec3(p.x,-p.y,p.z)/g.w;q.y/=(1.+s.y)*g.y;q.xz/=(1.-s.y*.5)*g.z;q.xz/=1.+g.x*.36;q.y/=1.+g.x*.06;q.y-=bob();return q;}
int part; // 0 body, 1 boots and mouth, 2 helmet, 4 gloves; 3 is the white of the eyes, painted on the body
float wmap(vec3 p){vec3 q=own(p);float ph=s.w,am=w.x,side=q.x<0.?-1.:1.,b;vec3 k=vec3(abs(q.x),q.yz);part=0;
 b=melt(ell(q-vec3(0,.36,0),vec3(.265,.27,.245)),ell(q-vec3(0,.54,-.005),vec3(.235,.25,.225)),.12);
 vec3 ha=mix(vec3(.335,.255+.04*sin(ph)*side*s.x,.09+.12*sin(ph)*side*s.x),vec3(.30,.96,.04),am);ha=mix(ha,vec3(.27,.13,.20),uv.w*(1.-am));
 b=melt(b,cap(k,vec3(.205,.415,.0),ha,.042),.04);
 float gl=length(k-ha)-.070;if(gl<b){b=gl;part=4;}
 float turn=ph+(side>0.?0.:3.14159);vec3 fo=vec3(.12*side,.062+max(0.,-cos(turn))*.08*s.x-bob(),.05+sin(turn)*s.x*.14);fo=mix(fo,vec3(.13*side,.03+.05*sin(ph+side),.30),uv.w);
 float f=ell(q-fo,vec3(.105,.068,.15));if(f<b){b=f;part=1;}
 vec3 h=q-vec3(0,.675,-.012);h.yz=mat2(.995,-.10,.10,.995)*h.yz;float hat=max(ell(h,vec3(.262,.195,.262)),-h.y);hat=min(hat,max(ell(h,vec3(.055,.222,.285)),-h.y));hat=min(hat,ell(h-vec3(0,.006,.055),vec3(.292,.026,.325)));if(hat<b){b=hat;part=2;}
 if(uv.x>.01){float mo=ell(q-vec3(0,.385,.232),vec3(.054,.058,.07)*uv.x);if(mo<b){b=mo;part=1;}}
 return b*g.w*(1.-abs(s.y)*.5)*.92;}
vec3 wnorm(vec3 q){vec3 n=vec3(0);for(int i=0;i<5;i++){vec3 h=i==4?vec3(0):corner(i);n+=h*wmap(q+h*.5);}return normalize(n);}
vec4 worker(vec2 p,int e){
 mat3 I=transpose(M);vec3 rw=normalize(vec3(p,0)-eye),ro=I*(eye-c.xyz),rd=I*rw;float a=length(eye-c.xyz)-g.w*1.5,z=a+g.w*3.,m=1e5,tm=a;
 for(int i=0;i<38;i++){float f=wmap(ro+rd*a);if(f<m){m=f;tm=a;}if(f<.1)break;a+=max(f*.9,.25);if(a>z)break;}
 float cov=m<.1?1.:clamp(1.-(m-.1)*D,0.,1.);if(cov<=0.)discard;vec3 q=ro+rd*tm;
 vec3 n=wnorm(q);int pt=part;vec3 q2=own(q),nw=M*n;float px=1.2/(g.w*D);
 vec3 skin=mix(vec3(.15,.31,.90),uv.z>0.?vec3(.13,.45,.93):vec3(.29,.24,.84),abs(uv.z)),hatc=w.w>1.5?vec3(1.,.74,.10):vec3(.98,.98,1.);
 vec3 col=pt==1?ink:pt==0?skin:pt==2?hatc:vec3(.98,.98,1.);float glow=0.;
 if(pt==0&&q2.z>0.){ // the eyes are painted on: the white, the pupil with its glint, and the lid, a line that comes down
  float sd=q2.x<0.?-1.:1.;vec2 k=q2.xy-vec2(.100*sd,.530),pu=k-vec2(w.y*.030-.008*sd,s.z*.028);
  float lid=mix(.12,-.035,w.z)-k.x*k.x*4.,low=mix(-.13,-.062,uv.y)-k.x*k.x*3.,white=(length(k/vec2(.076,.094))-1.)*.082,open=max(white,max(k.y-lid,low-k.y));
  col=mix(col,vec3(.98,.98,1.),smoothstep(px,-px,open));if(open<0.)pt=3;
  col=mix(col,ink,smoothstep(px,-px,max(open,length(pu*vec2(1.,.88))-.047)));glow=smoothstep(px,-px,max(open,length(pu-vec2(-.016,.021))-.016));
  float lash=max(abs(k.y-lid)-.010,abs(k.x)-.074);if(w.z>.12&&lid<.09)col=mix(col,ink,smoothstep(px,-px,lash)*.9);}
 if(pt==0&&q2.z>0.&&uv.x<.01){vec2 k=q2.xy-vec2(0,.395);float r=mix(.10,.062,uv.y),sm=abs(length(k-vec2(0,r*.8))-r)-.0085;if(k.y<r*.8-r*mix(.86,.45,uv.y))col=mix(col,ink,smoothstep(px,-px,sm)*.9);}
 if(w.w>.5&&w.w<1.5&&q2.z>.05&&pt!=4&&pt!=2){vec2 k=vec2(abs(q2.x),q2.y)-vec2(.104,.530);float ring=min(abs(length(k)-.094)-.010,max(abs(k.y-.02)-.009,k.x+.09));col=mix(col,ink,smoothstep(px,-px,ring));glow*=1.-smoothstep(px,-px,ring);}
 float f=max(dot(nw,-rw),0.),di=dot(nw,SUN)*.5+.5;
 if(e==0)return vec4(mix(ink,pt==1||col==ink?ink:pt==3?col:vec3(1),smoothstep(.22,.34,f)),1)*cov;
 if(e==2)return vec4(col,1)*cov;
 if(e==3)return vec4(mix(col*vec3(.42,.42,.62),col,smoothstep(.50,.54,di)),1)*cov;
 // soft vinyl: the shade is a deeper blue, not a grey one, and the floor sends its colour back up
 float under=mix(.45,1.,smoothstep(.0,.13,abs(q2.y-.655)+step(.66,q2.y))),low=mix(.55,1.,smoothstep(.0,.30,q2.y));if(pt==1||pt==4)under=1.;
 vec3 air=mix(Sky,vec3(1),.70),shade=pt==0?col*col*vec3(.50,.55,.62)+col*.10:col*.50*air;
 vec3 k=mix(shade,col*vec3(1.08,1.05,1.),smoothstep(.18,.95,di)*under)*mix(.8,1.,low);
 k+=Sky*max(nw.y,0.)*.20*(col==ink?.25:1.);
 float fr=pow(1.-f,3.);k+=air*fr*(pt==0?.42:.18);if(pt==0)k+=vec3(.10,.14,.10)*smoothstep(.72,1.,di)*under;
 k=mix(k,vec3(1),min(1.,mirror(reflect(rw,nw)))*(pt==3||pt==2?.75:pt==1?.40:.14)*under);
 k=mix(k,vec3(1),glow);
 return vec4(k,1)*cov;}

/* ---------- shadows ---------- */
vec4 shade(int e,float k){vec4 q=e==0?vec4(ink,.13):e==1?vec4(.30,.10,.36,.42):e==2?vec4(.72,.05,.42,.28):e==3?vec4(Bg*vec3(.62,.50,.62),.72):vec4(Sky*Sky*vec3(.42,.36,.55),.52);float a=q.a*clamp(k,0.,1.);return vec4(q.rgb*a,a);}
/** Where the ray through this pixel meets the floor. */
vec3 onFloor(vec2 p){vec3 r=vec3(p,0)-eye;if(r.y<1.)discard;return eye+r*((F-eye.y)/r.y);}
vec4 shadowOf(vec2 p,int e,bool wall){vec3 X,Ld;if(wall){vec3 rw=vec3(p,0)-eye;X=eye+rw*((-s.w-eye.z)/rw.z);Ld=vec3(.16,.36,-1);}else{X=onFloor(p);if(X.z<-560.)discard;Ld=FALL;}
 vec3 n=M[2];float dn=dot(n,Ld);if(abs(dn)<.06)discard;float k=dot(n,X-c.xyz)/dn;vec3 q=transpose(M)*(X-Ld*k-c.xyz);if(k<-g.z)discard;vec2 u=undo(q).xy;float d=atl(u).x;
 float so=wall?s.w*.37:4.+k*(e==4?.15:.045);if(e==2)so=1.;
 float a=smoothstep(so,-so*.7,d)*(wall?(e==2||e==0||e==4?0.:.95):1.*exp(-max(k-6.,0.)*(e==4?.016:.010)));
 if(e!=4)return shade(e,a);
 // light that has gone through coloured glass leaves its colour on the floor
 vec3 col=mix(tint(c.x),vec3(1),.10);a*=.62;return vec4(col*a,a);}
void main(){vec2 p=vec2(gl_FragCoord.x,R.y*D-gl_FragCoord.y)/D;int e=era(p.x),k=int(c.w+.5);
 if(k==0)o=vec4(ground(e,p),1);
 else if(k==1)o=letter(p,e);
 else if(k==2)o=worker(p,e);
 else if(k==3)o=shadowOf(p,e,false);
 else if(k==4)o=shadowOf(p,e,true);
 else if(k==7)o=brick(p,e);
 else if(k==8){vec3 q=cellOf(onFloor(p));float sun=1.-reached(q,toCells(-normalize(FALL))),near=full(q+vec3(0,.45,0));if(e==3||e==2)sun=smoothstep(.3,.42,sun);o=shade(e,max(sun*(e==4||e==1?.85:1.),near));}
 else if(k==5){vec3 X=onFloor(p);float d=length((X.xz-c.xz)/vec2(g.w*.36,g.w*.34)),u=1.+max(F-c.y,0.)*.012;o=shade(e,(1.-smoothstep(e==2?.95:.30,u,d))/u*1.15);}
 else{float d=atl(p-c.xy).x;vec4 f=vec4(1)*aa(d)*(e==0?.92:.42);float l=aa(abs(d)-.85);o=mix(f,vec4(ink,1),l)*s.z;}}`;
