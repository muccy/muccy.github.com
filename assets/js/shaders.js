// The one graphics program of the page. Every object is a rectangle on the screen that finds, pixel by
// pixel, where its own ray meets the shape (ray marching). The compact GLSL below is grouped by object.
//
// Instance attributes, in the order of VS:
//   r  the rectangle on the canvas            ic  centre of the object, and its kind
//   m0 m1 m2  its rotation, with "w" in the fourth numbers
//   ig half width, half height, half depth, scale (for a worker: puff, -, -, size)
//   iu where the glyph lies in the atlas (for a worker: open mouth)
//   is letters: shear, squash, flash, off its place; cubes: -, ghost, flash, colour; workers: run, squash, -, stride
//   ib cubes: half size; workers: arms up, look, blink
// Kinds: 0 ground, 1 letter, 2 worker, 3 letter's shadow on the floor, 4 letter's shadow on the wall,
//        5 soft round shadow, 6 a letter's empty place, 7 cube
// Looks ("e"): 0 blueprint, 1 gloss, 2 flat, 3 bold, 4 glass. E holds, for looks 1 to 4, the x up to which each has arrived.

export const VERTEX = `#version 300 es
layout(location=0)in vec2 a;layout(location=1)in vec4 r;layout(location=2)in vec4 ic;layout(location=3)in vec4 m0;layout(location=4)in vec4 m1;layout(location=5)in vec4 m2;layout(location=6)in vec4 ig;layout(location=7)in vec4 iu;layout(location=8)in vec4 is;layout(location=9)in vec4 ib;
uniform vec2 R;flat out vec4 c,g,uv,s,w,cell;flat out mat3 M;
void main(){c=ic;g=ig;uv=iu;s=is;cell=ib;M=mat3(m0.xyz,m1.xyz,m2.xyz);w=vec4(m0.w,m1.w,m2.w,0);vec2 p=mix(r.xy,r.zw,a)/R*2.-1.;gl_Position=vec4(p.x,-p.y,0,1);}`;

export const FRAGMENT = `#version 300 es
precision highp float;precision highp int;out vec4 o;
uniform vec2 R,TY,Lp;uniform float D,t,F;uniform vec4 E;uniform vec3 eye,Sky,Bg,Bl;uniform float Rib,Pad;uniform sampler2D S;
flat in vec4 c,g,uv,s,w,cell;flat in mat3 M;
const vec3 ink=vec3(.133,.024,.18);
int era(float x){return x<E.w?4:x<E.z?3:x<E.y?2:x<E.x?1:0;}
float aa(float d){return clamp(.5-d*D,0.,1.);}
vec3 candy(float i){return i<1.?vec3(1.,.30,.22):i<2.?vec3(1.,.78,.10):i<3.?vec3(.0,.70,.58):i<4.?vec3(1.,.44,.68):vec3(.30,.10,.78);}
vec3 stripes(vec2 p){float a=p.x*.42+p.y*.92+34.*sin(p.x*.0052+t*.22)+14.*sin(p.y*.011-t*.17);return candy(mod(floor(a/max(R.x*.05,30.)),5.));}
vec3 glassBg(vec2 p,vec3 sky){float h=TY.y-TY.x,v=26.*sin(p.x*.0045+t*.3),lo=TY.x+h*.2+v,hi=TY.x+h*.8+26.*sin(p.x*.0045+t*.3+.6);float front=Rib*R.x*1.3-R.x*.15-(p.y-lo)*.35;return mix(sky,stripes(p),aa(-min(min(p.y-lo,hi-p.y),front-p.x)));}
vec3 ground(int e,vec2 p){
 if(e==4)return glassBg(p,Sky);if(e==3)return Bg;if(e==2)return vec3(1.,.44,.66);
 if(e==1){if(Pad>.5){float q=mod(p.y,34.);vec3 k=mix(vec3(1.,.965,.70),vec3(.62,.76,.90),aa(abs(q-17.)-.7)*(p.y>F+40.?.3:.8));float m=min(abs(p.x-R.x*.955),abs(p.x-R.x*.955-6.));return mix(k,vec3(.88,.32,.36),aa(m-.8)*.7);} // the yellow notepad
  float q=mod(p.y,4.);return mix(vec3(.80,.90,1.),vec3(.70,.83,.985),smoothstep(1.4,2.,q)*(1.-smoothstep(3.4,4.,q)))*mix(1.04,.93,p.y/R.y);}
 vec2 k=abs(fract(p/24.)-.5)*24.;return mix(vec3(.925,.918,.953),vec3(.72,.69,.82),aa(length(k-12.)-1.1)*.9);}

// one shape sampled around a point gives its normal: a loop, because written out it is compiled over and over
vec3 corner(int i){return i==0?vec3(1,-1,-1):i==1?vec3(-1,-1,1):i==2?vec3(-1,1,-1):vec3(1);}

// letters: a distance field extruded and rounded; how much depends on the era
float TT,rr;
vec2 atl(vec2 q){vec2 u=(q+g.xy)/(2.*g.xy),k=clamp(u,0.,1.);vec2 v=texture(S,mix(uv.xy,uv.zw,k)).rg*vec2(g.w,g.w*g.w);v.x+=length((u-k)*2.*g.xy);return v;}
vec3 undo(vec3 p){float y=(p.y-g.y)/(1.+s.y)+g.y;float k=(g.y-y)/(2.*g.y);return vec3(p.x/(1.-s.y*.5)-s.x*k*k,y,p.z);}
float lmap(vec3 p){p=undo(p);vec2 q=vec2(atl(p.xy).x+rr,abs(p.z)-TT+rr);return min(max(q.x,q.y),0.)+length(max(q,0.))-rr;}

vec3 lnorm(vec3 q){vec3 n=vec3(0);for(int i=0;i<4;i++){vec3 h=corner(i);n+=h*lmap(q+h*1.1);}return normalize(n);}
// cubes: w.x half size; s.z flash, s.w colour
float bmap(vec3 p){float r=w.x*.34;vec3 e=abs(p)-w.x+r;return length(max(e,0.))+min(max(e.x,max(e.y,e.z)),0.)-r;}

vec3 bnorm(vec3 q){vec3 n=vec3(0);for(int i=0;i<4;i++){vec3 h=corner(i);n+=h*bmap(q+h*.5);}return normalize(n);}
// workers, in units of their own height, y up from the floor
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
int part;
float wmap(vec3 p){vec3 q=vec3(p.x,-p.y,p.z)/g.w;q.y/=1.+s.y;q.xz/=1.-s.y*.5;q.xz/=1.+g.x*.36;q.y/=1.+g.x*.06;float ph=s.w,am=w.x,bob=abs(sin(ph))*.045*s.x;
 float b=ell(q-vec3(0,.45+bob,0),vec3(.27,.33,.25));part=0;vec3 k=vec3(abs(q.x),q.yz);float side=q.x<0.?-1.:1.;
 float up=am>.5?1.:0.;vec3 ha=mix(vec3(.35,.27+.03*sin(ph)*side*s.x,.08+.10*sin(ph)*side*s.x),vec3(.27,.94,.03),am);
 b=min(b,cap(k,vec3(.23,.48+bob,.02),ha,.05));
 float sw=sin(ph+(side>0.?0.:3.14159))*s.x;float f=ell(q-vec3(.115*side,.065+max(0.,-cos(ph+(side>0.?0.:3.14159)))*.07*s.x,.05+sw*.13),vec3(.10,.065,.145));if(f<b){b=f;part=1;}
 vec3 h=q-vec3(0,.66+bob,-.01);float hat=max(ell(h,vec3(.262,.185,.255)),-h.y);hat=min(hat,ell(h-vec3(0,.005,.05),vec3(.29,.028,.32)));if(hat<b){b=hat;part=2;}
 float y=length(k-vec3(.092,.535+bob,.205))-.074;if(y<b&&w.z<.5){b=y;part=3;}
 if(uv.x>.01){float mo=ell(q-vec3(0,.415+bob,.235),vec3(.052,.056,.07)*uv.x);if(mo<b){b=mo;part=1;}}
 return b*g.w*(1.-abs(s.y)*.5);}
vec3 wnorm(vec3 q){vec3 n=vec3(0);for(int i=0;i<5;i++){vec3 h=i==4?vec3(0):corner(i);n+=h*wmap(q+h*.5);}return normalize(n);}

vec3 L(){return normalize(vec3((Lp-R*.5)/R.x*.9+vec2(-.25,-.95),.95));}
vec3 gel(vec3 n,vec3 rd,vec3 deep,vec3 mid,vec3 lit,float rim){vec3 l=L(),r=reflect(rd,n);float f=max(dot(n,-rd),0.),k=dot(r,l);
 vec3 q=mix(deep,mid,smoothstep(.12,.75,f));q=mix(q,lit,pow(clamp(.62+.5*n.y,0.,1.),2.4)*smoothstep(.15,.7,f)*.95);q+=lit*.5*pow(max(dot(n,normalize(vec3(.1,.78,.5))),0.),5.);
 q=mix(q,vec3(1.,.95,.96),smoothstep(.60,.70,k)*mix(.70,.96,smoothstep(.6,1.,k)));return mix(q,deep*.7,rim*.55);}
vec3 lens(vec3 n,vec3 rd,vec2 p,float pow_,float rim){vec2 k=-n.xy*pow_;vec3 q=vec3(glassBg(p+k*.93,Sky).r,glassBg(p+k,Sky).g,glassBg(p+k*1.07,Sky).b);q=mix(q,vec3(1),.20);
 vec3 l=L(),r=reflect(rd,n);float d=dot(r,l);q+=.95*smoothstep(.86,.92,d)+.25*smoothstep(.35,.9,d);q+=.55*smoothstep(.88,.94,dot(r,normalize(vec3(-l.xy,l.z))));
 q=mix(q,vec3(1),pow(1.-max(dot(n,-rd),0.),2.6)*.55);return mix(q,q*vec3(.38,.30,.62),rim*.85);}

vec4 letter(vec2 p,int e){
 TT=e==0?g.z*.5:e==2?max(g.z*.10,1.2):e==3?g.z*1.35:g.z;rr=e==1||e==4?TT*.97:min(1.2,TT*.5);
 mat3 I=transpose(M);vec3 rw=normalize(vec3(p,0)-eye),ro=I*(eye-c.xyz),rd=I*rw;vec3 b=vec3(g.xy*(1.+abs(s.y))+vec2(abs(s.x),0),TT+1.5),iv=1./rd,t0=(-b-ro)*iv,t1=(b-ro)*iv,lo=min(t0,t1),hi=max(t0,t1);
 float a=max(max(lo.x,lo.y),lo.z),z=min(min(hi.x,hi.y),hi.z);if(a>z)discard;float m=1e5,tm=a;
 for(int i=0;i<44;i++){float f=lmap(ro+rd*a);if(f<m){m=f;tm=a;}if(f<.12)break;a+=max(f*.82,.35);if(a>z)break;}
 float cov=m<.12?1.:clamp(1.-(m-.12)*D,0.,1.);if(cov<=0.)discard;vec3 q=ro+rd*tm;
 vec3 n=lnorm(q);
 vec3 u=undo(q);vec2 v=atl(u.xy);float rim=1.-smoothstep(0.,2.3,-v.x);
 if(rr>2.){vec2 gr=vec2(atl(u.xy+vec2(2.4,0)).y-atl(u.xy-vec2(2.4,0)).y,atl(u.xy+vec2(0,2.4)).y-atl(u.xy-vec2(0,2.4)).y)/4.8;vec3 nh=normalize(vec3(-gr,(sqrt(2.*max(v.y,0.))+.6)*(rd.z<0.?1.:-1.)));n=normalize(mix(n,nh,.94));}
 float fz=abs(n.z);n=M*n;rw=normalize(mix(rw,vec3(0,0,-1),.85));if(dot(n,rw)>0.)n=normalize(n-1.02*dot(n,rw)*rw);vec3 k;
 if(e==1)k=gel(n,rw,vec3(.52,0.,.10),vec3(.93,.02,.16),vec3(1.,.42,.36),rim*step(.3,fz));
 else if(e==4)k=lens(n,rw,p,(12.+g.z*2.1)*mix(.35,1.,smoothstep(0.,5.,-v.x)),rim);
 else if(e==2)k=vec3(.23,.02,.62);
 else if(e==3)k=fz>.6?Bl:mix(Bl*.34,Bl*.66,clamp(.5-n.y*.5,0.,1.));
 else{k=fz>.6?vec3(1):vec3(.86,.84,.92);k=mix(k,ink,max(aa(abs(v.x)-1.)*step(.6,fz),aa(abs(abs(u.z)-TT)-.8)*step(fz,.6)));}
 k=mix(k,vec3(1),s.z*.45);return vec4(k,1)*cov;}

vec3 dye(float i){return i<5.?candy(i):i<6.?vec3(1):i<7.?ink:i<8.?vec3(.10,.30,.98):i<9.?vec3(.98,.58,.16):i<10.?vec3(.45,.20,.12):i<11.?vec3(.0,.60,.32):vec3(.66,.05,.24);}
vec4 brick(vec2 p,int e){
 mat3 I=transpose(M);vec3 rw=normalize(vec3(p,0)-eye),ro=I*(eye-c.xyz),rd=I*rw,b=vec3(w.x+1.5),iv=1./rd,t0=(-b-ro)*iv,t1=(b-ro)*iv,lo=min(t0,t1),hi=max(t0,t1);
 float a=max(max(lo.x,lo.y),lo.z),z=min(min(hi.x,hi.y),hi.z);if(a>z)discard;float m=1e5,tm=a;
 for(int i=0;i<32;i++){float f=bmap(ro+rd*a);if(f<m){m=f;tm=a;}if(f<.12)break;a+=max(f*.95,.25);if(a>z)break;}
 float cov=m<.12?1.:clamp(1.-(m-.12)*D,0.,1.);if(cov<=0.)discard;vec3 q=ro+rd*tm;
 vec3 n=M*bnorm(q),col=dye(s.w),k;if(dot(n,rw)>0.)n=normalize(n-1.02*dot(n,rw)*rw);
 vec3 b3=smoothstep(vec3(.70),vec3(.93),abs(q)/w.x);float ed=min(1.,b3.x*b3.y+b3.y*b3.z+b3.z*b3.x);
 if(s.y>.5){float a=ed*.58*cov;return vec4(ink*a,a);} // not built yet: only its edges, as clear on every ground as on the blueprint
 if(e==4){vec3 g=glassBg(p-n.xy*26.-q.xy*.5,Sky),r=reflect(rw,n);float fr=pow(1.-max(dot(n,-rw),0.),2.2);
  k=mix(mix(g,g*col,.45),s.w>4.5&&s.w<5.5?vec3(.93,.93,.97):col*1.10+.03,s.w>4.5&&s.w<6.5?.86:.68)*(.92-.16*n.y)+ed*.34+fr*.30+.30*smoothstep(.80,.92,dot(r,L()));float a=.90*cov;return vec4(mix(k,vec3(1),s.z*.5)*a,a);}
 if(e==1)k=gel(n,rw,col*.45,col,mix(col,vec3(1),.5),0.);
 else if(e==2)k=col*(n.y<-.6?1.:abs(n.z)>.6?.92:.80);
 else if(e==3)k=col*(n.y<-.6?1.12:abs(n.z)>.6?1.:.6);
 else k=mix(ink,vec3(1),smoothstep(.82,.9,max(abs(n.z),max(abs(n.x),abs(n.y)))));
 return vec4(mix(k,vec3(1),s.z*.5),1)*cov;}

vec4 worker(vec2 p,int e){
 mat3 I=transpose(M);vec3 rw=normalize(vec3(p,0)-eye),ro=I*(eye-c.xyz),rd=I*rw;float a=length(eye-c.xyz)-g.w*1.3,z=a+g.w*2.6,m=1e5,tm=a;
 for(int i=0;i<34;i++){float f=wmap(ro+rd*a);if(f<m){m=f;tm=a;}if(f<.1)break;a+=max(f*.9,.25);if(a>z)break;}
 float cov=m<.1?1.:clamp(1.-(m-.1)*D,0.,1.);if(cov<=0.)discard;vec3 q=ro+rd*tm;
 vec3 n=wnorm(q);int pt=part;
 vec3 l=normalize(vec3(-.4,-.8,.7)),nw=M*n;float f=max(dot(nw,-rw),0.),di=clamp(dot(nw,l)*.5+.5,0.,1.);vec3 col=pt==1?ink:pt==0?vec3(.10,.24,.96):vec3(1);
 if(pt==3){vec3 q2=vec3(q.x,-q.y,q.z)/g.w;q2.y/=1.+s.y;q2.x/=1.+g.x*.36;q2.y/=1.+g.x*.06;vec3 ec=vec3(q2.x<0.?-.092:.092,.535+abs(sin(s.w))*.045*s.x,.205);if(length((q2-ec).xy-vec2(w.y*.024,w.w*.02))<.041)col=ink;}
 vec3 k;if(e==0){k=pt==1||col==ink?ink:vec3(1);k=mix(ink,k,smoothstep(.22,.34,f));}
 else if(e==2)k=pt==0?vec3(.10,.24,.96):col;
 else if(e==3){k=col*(di>.55?1.:.62);if(pt==0&&di<=.55)k=vec3(.04,.08,.55);}
 else if(pt==0){k=e==1?gel(nw,rw,vec3(.02,.05,.45),vec3(.08,.22,.95),vec3(.35,.75,1.),0.):mix(lens(nw,rw,p,26.,1.-smoothstep(.2,.4,f)),vec3(.08,.26,.98),.70);}
 else{k=col*mix(.62,1.05,di);vec3 r=reflect(rw,nw);k+=.6*smoothstep(.86,.95,dot(r,l))*(col==ink?.5:1.);}
 return vec4(k,1)*cov;}

vec4 shade(int e,float k){vec4 q=e==0?vec4(ink,.13):e==1?vec4(.42,.06,.34,.40):e==2?vec4(.72,.05,.42,.28):e==3?vec4(Bg*vec3(.62,.50,.62),.72):vec4(.12,.14,.52,.42);float a=q.a*k;return vec4(q.rgb*a,a);}
vec4 shadowOf(vec2 p,int e,bool wall){vec3 rw=vec3(p,0)-eye,X,Ld;if(wall){X=eye+rw*((-46.-eye.z)/rw.z);Ld=vec3(.16,.36,-1);}else{if(rw.y<1.)discard;X=eye+rw*((F-eye.y)/rw.y);if(X.z<-560.)discard;Ld=vec3(.25,1.,-.42);}
 vec3 n=M[2];float dn=dot(n,Ld);if(abs(dn)<.06)discard;float k=dot(n,X-c.xyz)/dn;vec3 q=transpose(M)*(X-Ld*k-c.xyz);if(k<-g.z)discard;vec2 u=undo(q).xy;float d=atl(u).x;float so=wall?17.:4.+k*.045;if(e==2)so=1.;
 return shade(e,smoothstep(so,-so*.7,d)*(wall?(e==2||e==0?0.:.95):1./(1.+max(k,0.)*.0035)));}
void main(){vec2 p=vec2(gl_FragCoord.x,R.y*D-gl_FragCoord.y)/D;int e=era(p.x),k=int(c.w+.5);
 if(k==0)o=vec4(ground(e,p),1);
 else if(k==1)o=letter(p,e);
 else if(k==2)o=worker(p,e);
 else if(k==3)o=shadowOf(p,e,false);
 else if(k==4)o=shadowOf(p,e,true);
 else if(k==7)o=brick(p,e);
 else if(k==5){vec3 rw=vec3(p,0)-eye;if(rw.y<1.)discard;vec3 X=eye+rw*((F-eye.y)/rw.y);float d=length((X.xz-c.xz)/vec2(g.w*.36,g.w*.34)),u=1.+max(F-c.y,0.)*.012;o=shade(e,(1.-smoothstep(e==2?.95:.35,u,d))/u*1.15);}
 else{float d=atl(p-c.xy).x;vec4 f=vec4(1)*aa(d)*(e==0?.92:.42);float l=aa(abs(d)-.85);o=mix(f*vec3(1).x,vec4(ink,1),l)*s.z;}}`;
