import { looseCurls } from './curls'
import { seaKnot, type Knot } from './plait'
import { look } from './look'
import * as T from 'three'
import type { SurfState } from '../levels/wave'
import type { TideSky } from '../tide/sky'
import { TAU, clamp, mix, rng, smooth } from '../core/math'
import { v3 } from '../world/graphics'

const {cos,sin,pow,abs}=Math
type Vec=T.Vector3

const tie=v3(0,302,98)
const crown=v3(0,192,-6)
const toTie=v3(0,.744,.668).normalize()
function scalp(a:number,f:number,depth=0){
  const turn=Math.acos(clamp(cos(a),-1,1))
  const start=250+5.3*cos(a*5+.18)-34*smooth(.38,1.09,turn)
    -57*smooth(1.08,1.41,turn)-72*smooth(1.67,2.57,turn)+sin(9*a)*3.5
    +21.4*Math.exp(-(((turn-1.422)/.207)**2))
  const h=Math.asin((start-192)/141)
  const p=v3(sin(a)*cos(h),sin(h),-cos(a)*cos(h))
  const theta=Math.acos(clamp(p.dot(toTie),-.9999,.9999))
  const c=sin(theta)
  const q=p.multiplyScalar(sin((1-f)*theta)/c).addScaledVector(toTie,sin(f*theta)/c)
  const d=depth-14*smooth(1.58,2.63,turn)*(1.-smooth(.01,.19,f))+sin(f*Math.PI)*(1.9*cos(a*17+1.8*f)+1.1*cos(a*30+3.45*f))
  const v=v3(q.x*(111+d),192+q.y*(141+d),-4+q.z*(139+d))
  return v.lerp(tie,smooth(.91,1,f)*.75)
}

// Swept locks use elliptical cross sections. A separate longitudinal
// tangent gives broad anisotropic highlights along the arc of each curl.
function shape(style:number){
  const loose=style===1
  const p:number[]=[],info:number[]=[],flow:number[]=[],ids:number[]=[]
  const silk:number[]=[]
  const random=rng(4786)
  function at(v:Vec,t:Vec,color:number,uv:number,bend=0,mat=0){
    silk.push(0,0,0)
    v.toArray(p,p.length);t.toArray(flow,flow.length);info.push(color,uv,bend,mat)
  }
  const link=(i:number,j:number,d:number)=>ids.push(i,i+d,j,j,i+d,j+d)
  function lock(samples:Knot[],depth=.68,tone=1,fan=0,mat=0,n=32,k=12,axis?:Vec){
    const path=new T.CatmullRomCurve3(samples.map(a=>v3(a[0],a[1],a[2])),false,'centripetal')
    const widths=new T.CatmullRomCurve3(samples.map((a,i)=>v3(i*50,a[3],0)),false,'catmullrom')
    const start=p.length/3
    const offset=TAU*random()
    const e=v3(),wide=v3()
    for(let i=0;i<=n;i++){
      const f=i/n
      const mid=path.getPoint(f),tan=path.getTangent(f)
      const r=Math.max(.034,widths.getPoint(f).y)
      if(i===0||!axis){
        const a=axis??e.subVectors(mid,crown)
        wide.crossVectors(tan,a).normalize()
      }else{
        wide.addScaledVector(tan,-wide.dot(tan)).normalize()
      }
      const normal=v3().crossVectors(wide,tan).normalize()
      for(let j=0;j<=k;j++){
        const t=j/k*TAU
        const spiral=t+f*(mat===1?-1.26:mat===4?-.61:.097)
        const rib=mat?1:1+.021*cos(spiral*6+f*2.42+offset)
        const v=mid.clone().addScaledVector(wide,r*rib*cos(spiral)).addScaledVector(normal,r*depth*rib*sin(spiral))
        const w=fan>0?pow(f,1.52)*fan:0
        at(v,tan,tone,offset+t,w,mat)
        if(mat===4){silk[silk.length-3]=cos(spiral);silk[silk.length-2]=f}
        if(i<n&&j<k){
          const index=start+i*(k+1)+j
          link(index,index+1,k+1)
        }
      }
    }
  }
  const columns=154,rows=27
  for(let i=0;i<=rows;i++)for(let j=0;j<=columns;j++){
    const f=i/rows,a=j/columns*TAU
    const t=scalp(a,f+.001).sub(scalp(a,f-.001)).normalize()
    at(scalp(a,f),t,.88,a*17)
    if(i<rows&&j<columns){
      const index=i*(columns+1)+j
      link(index,index+1,columns+1)
    }
  }
  if(!loose)for(let j=0;j<25;j++){
    const a=TAU*(j+.132)/25
    const line:Knot[]=[]
    for(let i=0;i<=8;i++){
      const f=i/8
      const pt=scalp(a+.084*sin(3.45*f+j*.72)+.356*sin(3.78*f),f,-4.29*sin(f*Math.PI))
      const width=mix(20+5.8*sin(j*2.9),8.8,smooth(.031,.86,f))*(.064+.936*pow(Math.max(0,sin(f*Math.PI)),.49))
      line.push([pt.x,pt.y,pt.z,width])
    }
    lock(line,.53,.64+random()*.462,0,0,23,10)
  }
  if(loose)looseCurls(lock)
  else if(style===2)seaKnot(lock)
  else{
  // Hairline, swept forelock and soft flyaways by the ears.
  lock([[-56,269,-69,4],[-40,257,-98,11],[-23,250,-114,12],
    [3,245,-123,9],[31,235,-119,7],[62,219,-109,.5]],.73,.62,0,0,37,12,v3(0,0,-1))
  lock([[-22,263,-103,1],[-31,252,-119,7],[-55,244,-112,9],
    [-75,227,-96,10],[-96,197,-77,3],[-91,184,-74,.28]],.66,.73)
  lock([[-53,248,-94,5],[-33,281,-113,22],[2,285,-128,30],[34,252,-134,32],[65,231,-116,25],
    [96,220,-86,21],[112,197,-53,16],[119,168,-40,9],[133,148,-42,4],[149,143,-60,.3]],.78,1.01)
  lock([[-28,251,-111,4],[-14,293,-144,16],[20,277,-154,19],[46,243,-147,19],[85,222,-112,16],
    [118,194,-87,12],[139,157,-55,6],[132,125,-48,.12]],.77,1.26)
  lock([[-46,249,-98,6],[-25,303,-116,13],[6,319,-95,18],[50,304,-93,21],[89,259,-82,17],
    [112,208,-46,8],[123,190,-47,1]],.81,.86)
  lock([[-17,247,-129,1.3],[-1,261,-154,3.1],[21,243,-157,3.9],[24,213,-146,1.7],[43,196,-134,.04]],.67,1.34)
  lock([[-18,244,-103,8],[-51,264,-112,17],[-74,251,-94,21],[-90,228,-79,19],
    [-103,183,-50,15],[-111,142,-32,5],[-127,123,-26,.19]],.71,1.12)
  lock([[-18,248,-109,2],[-48,260,-121,9],[-76,239,-102,11],[-93,205,-82,8],
    [-103,173,-71,5],[-125,144,-66,3.1],[-110,108,-62,1.72],[-107,89,-79,.12]],.7,1.24)
  lock([[56,270,-89,2],[85,234,-81,12],[105,183,-71,8],[123,148,-58,6.2],
    [109,106,-53,4.8],[91,83,-43,3.1],[104,49,-19,.1]],.74,1.17)
  lock([[87,208,-70,2],[106,175,-61,3],[119,141,-67,2.87],[95,105,-68,1.3],[88,79,-57,.14]],.91,.87)
  for(let i=0;i<7;i++){
    const v=i/6
    lock([[-27+6*v,251,-107,1],[-22,291+6*v,-127-v*21,1.73],[25,271+10*v,-160+v*4,1.35],
      [77,233+5*v,-123+v*11,1.18],[110,211-5*v,-85+7*v,.06]],.69,1.3+.27*v,0,0,29,6)
  }
  // Gathered ponytail. Bend increases towards the tips so the roots
  // stay locked to the tie through a crouch, spin or running stride.
  for(let i=0;i<20;i++){
    const a=TAU*i/20,k=cos(a),l=sin(a)
    const spread=i%3===0?.46:1
    const rx=k*spread,ry=l*spread
    const distance=393-140*random()+(i%3===0?56:0)
    const b=25*random()-12.5
    const y=42+random()*73
    const curl=sin(a*2.07+.8)
    const shift=cos(a*2.82-.68)
    const wing=(i%5===0?1.29:1)
    lock([[rx*17,282+ry*11,67,6],
      [rx*25,308+ry*16,103,14],
      [rx*58+9,352+ry*53,158,21],
      [rx*74+37,331+ry*49+shift*17,217,24],
      [rx*75*wing+41+16*shift,269+ry*46,269+17*curl,23],
      [rx*54*wing+6+18*shift,206+ry*37,287+distance*.059+24*curl,21],
      [rx*53*wing-11+22*curl,138+ry*29,258+distance*.102+31*curl,17.4],
      [rx*56+23*curl+8,y+ry*31-20,251+distance*.167+b+36*shift,12],
      [rx*49+58+24*shift,y+ry*24-74+b-37*curl,272+distance*.215+2.5*b,4],
      [rx*36+90+31*shift,y+ry*24-97+b-41*curl+22*shift,310+distance*.212+2.2*b,.029]],
      .77,.66+random()*.64,1.,0,43,14,v3(0,1,-.27))
  }
  // Finer crossing curls soften the edge of the main bundle. Their own
  // phases and bend lengths keep the silhouette alive in a tail wind.
  for(let j=0;j<19;j++){
    const d=j%2===0?1:-1
    const f=random(),b=(j%4===0?1:0)
    const w=(.4+random()**2*4.35)
    const main=1.-f*.35,fan=d*main
    lock([[12*d,288,75,1],
      [36*fan,316,119,2],
      [70*fan+13,373+f*22,183+f*33,w*.87],
      [fan*91+39,327+31*f,222+f*59,w],
      [fan*82+51,273+28*f,283+f*51,w],
      [fan*63+4,201+51*f,308+f*45,w*.83],
      [fan*76-16,131+65*f,316+f*39,w*.7],
      [fan*72+4,57+49*f,325+f*58+22*b,w*.51],
      [fan*78+51,-12+39*f,334+f*69+24*b,1.46],
      [fan*54+117,-24+41*f,371+f*71+47*b,.042]],
      .617,.69+random()*.87,.9+.12*random(),0,45,7,v3(0,1,0))
  }
  for(const d of [-1,1]){
    lock([[24*d,301,82,5],[47*d,263,108,12],[56*d,169,108,16],
      [62*d,123,77,10],[43*d,88,69,6],[50*d,61,48,2],[33*d,52,38,.1]],.72,.83)
    lock([[51*d,274,38,.6],[92*d,222,63,3],[86*d,164,71,4],
      [74*d,123,62,3],[79*d,92,52,.8],[68*d,81,31,.1]],.86,1.19)
  }
  const band=v3(0,.521,.914).normalize()
  for(let i=0;i<3;i++){
    const y=298+i*4,z=88+i*6
    const path:Knot[]=[]
    for(let j=0;j<=20;j++){
      const a=j/20*TAU
      path.push([36*cos(a),y+30*sin(a),z-21*sin(a),9+2*cos(3*a+.44*i)])
    }
    lock(path,.79,.86+i*.15,0,2,42,10,band)
  }
  for(const d of [-1,1]){
    lock([[-28,306,99,8],[-49,312,114,14],[-81,306,167,13],
      [-112+d*8,295+21*d,201,13.4],[-124+d*19,285+31*d,278,11],[-165+d*35,241+46*d,343,9],[-207+d*48,179+59*d,389,.16]],
      .139,1.,.61,1,33,10,v3(-1,.12,.051))
  }
  }
  if(loose){
    // Blend adjacent roots into the same ellipsoidal crown.
    for(let i=0;i<p.length;i+=3){
      const h=p[i+1]
      if(h<244)continue
      const r=Math.sqrt((p[i]/137)**2+((h-193)/151)**2+((p[i+2]+1)/154)**2)
      const limit=mix(1,1/Math.max(1,r),smooth(244,323,h)*.83)
      p[i]*=limit
      p[i+1]=193+(h-193)*limit
      p[i+2]*=limit
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('lockInfo',new T.Float32BufferAttribute(info,4))
  geo.setAttribute('silk',new T.Float32BufferAttribute(silk,3))
  geo.setAttribute('fiber',new T.Float32BufferAttribute(flow,3))
  geo.setIndex(ids);geo.computeVertexNormals()
  return geo
}


// The shells, studs and frangipani share one draw call. The inner edge
// of each petal curves down into the throat and over the next petal.
function details(){
  const p:number[]=[],color:number[]=[],ids:number[]=[]
  function patch(n:number,k:number,fn:(u:number,v:number)=>[Vec,number,number,number,number]){
    const base=p.length/3
    for(let i=0;i<=n;i++)for(let j=0;j<=k;j++){
      const [point,r,g,b,id]=fn(i/n,j/k)
      point.toArray(p,p.length);color.push(r,g,b,id)
      if(i<n&&j<k){
        const a=base+i*(k+1)+j
        ids.push(a,a+1,a+k+1,a+1,a+k+2,a+k+1)
      }
    }
  }
  for(const d of [-1,1]){
    // The ear opens out and a little forward. The helix rolls behind
    // the shell, with two forks of the antihelix around the concha.
    const shell=(along:number,up:number,out:number)=>v3(
      d*(94.7+.563*along+.827*out+.083*up),151+up,-20.7+.827*along-.563*out+.113*up)
    patch(47,72,(u,v)=>{
      const phi=u*Math.PI,r=sin(phi),a=cos(TAU*v)*r,b=sin(TAU*v)*r
      const bell=(x:number)=>Math.exp(-x*x)
      const front=smooth(-.097,.24,cos(phi))
      const curl=bell((r-.825)*10.66)*smooth(-.96,-.42,b)
      const bowl=bell((a+.185)/.413)*bell((b+.062)/.483)
      const arc=bell((a-.369+.38*b*b-.12*b)*8)*bell((b+.02)/.548)
      const branch=bell((b-.34+.47*a)*9)*bell((a-.009)/.377)
      const tragus=bell((a+.623)*5.97)*bell((b+.185)*4.13)
      const lobe=bell((b+.729)*4.47)
      const notch=bell((b+.369)*10)*bell((a+.475)*6)
      const relief=4.31*curl-5.21*bowl+3.3*arc+2.71*branch+3.02*tragus+2.48*lobe-1.86*notch
      const out=13.96*cos(phi)+relief*front
      const form=shell(a*17.86*(1.+.248*b)-1.14*b,28.41*b,out)
      const warmth=.733+.267*front+front*(.086*curl-.28*bowl-.16*notch)
      return [form,.739*warmth,(.269-.06*bowl)*warmth,(.184-.05*bowl)*warmth,0]
    })
    const stud=shell(-3.3,-20.4,13.1)
    patch(16,24,(u,v)=>{
      const theta=(u-.5)*Math.PI,phi=v*TAU
      return [v3(d*5.74*cos(theta)*cos(phi),5.77*sin(theta),5.73*cos(theta)*sin(phi)).add(stud),.926,.479,.093,1]
    })
    patch(16,24,(u,v)=>{
      const theta=(u-.5)*Math.PI,phi=v*TAU
      return [v3(d*(3.03+3.78*cos(theta)*cos(phi)),3.8*sin(theta),-3.17+3.8*cos(theta)*sin(phi)).add(stud),.006,.447,.366,1]
    })
    patch(32,12,(u,v)=>{
      const t=u*TAU,phi=v*TAU,r=5.77+1.21*cos(phi)
      const along=cos(t)*r
      const normal=1.25*sin(phi)
      return [v3(d*(.811*along+.585*normal),-6.94+r*sin(t)*1.63,.585*along-.811*normal).add(stud),.949,.487,.125,1]
    })
  }
  const frame=v3(-.65,.144,-.761).normalize()
  const side=v3(-.761,0,.65).normalize(),up=v3().crossVectors(frame,side)
  for(let i=0;i<5;i++){
    patch(32,24,(u,v)=>{
      const phi=TAU*(i/5+.052-.052*u+.014*sin(i*7))
      const sideway=(v*2-1)
      const w=pow(Math.max(.0001,sin(Math.PI*(u**1.28))),.584)
      const r=.016+u*(36.49+3.37*cos(i*5.28))
      const x=sideway*(1.61*(1-u)+15.24*w)
      const fold=sideway+.17*sin(2.3*u)+.22*u
      const z=12.97*sin(u*2.3)+5.15*sideway*w+2.31*sideway*sideway*w-3.51*sin(u*TAU)
        +.57*w*cos(10*fold-.86*u)+.19*w*sin(18*fold+2.1*u)
      const point=v3(-103,201.6,-84.4).addScaledVector(side,cos(phi)*r-sin(phi)*x)
        .addScaledVector(up,sin(phi)*r+cos(phi)*x).addScaledVector(frame,z)
      const f=smooth(.164,.79,u+.196*abs(sideway))
      const lip=smooth(.73,.987,sideway)
      const ao=(.49+.51*smooth(.056,.582,u))*(.9+.095*sideway+.017*cos(37*fold))
      return [point,(.87+.085*lip)*ao,mix(.181,.746,f)*ao,mix(.004,.563,f*f)*ao,2]
    })
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('paint',new T.Float32BufferAttribute(color,4))
  geo.setIndex(ids);geo.computeVertexNormals()
  return geo
}

const accessoriesVertex=`
  attribute vec4 paint;
  uniform float flower;
  varying vec3 pWorld,nWorld;
  varying vec4 dye;
  void main(){
    vec3 pos=position;
    if(paint.w>1.5)pos+=vec3(-22.,8.,-32.)*max(0.,flower-1.)+vec3(6.,19.,5.)*smoothstep(1.5,2.,flower);
    pWorld=(modelMatrix*vec4(pos,1.)).xyz;
    nWorld=normalize(mat3(modelMatrix)*normal);
    dye=paint;
    gl_Position=projectionMatrix*viewMatrix*vec4(pWorld,1.);
  }
`
const accessoriesFragment=`
  uniform vec3 sun;
  uniform float cover,flower,pale;
  uniform vec4 realms;
  varying vec3 pWorld,nWorld;
  varying vec4 dye;
  float sat(float x){return clamp(x,0.,1.);}
  void main(){
    vec3 v=normalize(cameraPosition-pWorld);
    vec3 n=normalize(nWorld)*(gl_FrontFacing?1.:-1.);
    float rim=pow(1.-sat(dot(n,v)),2.97);
    float g=sat(dot(n,sun)*.5+.5);
    float light=cover*g*g;
    vec3 lit=vec3(.45,.483,.54)+sat(n.y*.54+.5)*vec3(.37,.282,.218)+light*vec3(.83,.582,.32);
    vec3 color=dye.rgb*lit;
    if(flower<.5&&dye.w>1.5)discard;
    if(dye.w<.5){
      color*=mix(vec3(.87,.82,.78),vec3(.713,.748,.851),pale);
      color+=rim*vec3(.857,.319,.089)*(.11+light);
    }else if(dye.w<1.5){
      float spot=pow(sat(dot(n,normalize(v+vec3(.45,.88,.26)))),38.);
      color+=vec3(1.71,1.42,.83)*(spot+pow(sat(dot(n,normalize(v+sun))),21.));
      color*=.72+.31*cos(n.y*8.64);
    }else{
      color=color*(.891-.21*light)+dye.rgb*(abs(dot(n,sun))*.071+.091*rim);
    }
    color=mix(color,color*vec3(.176,.347,.618)+rim*vec3(.041,.087,.187),realms.w);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`
const vertexShader=`
  attribute vec3 fiber,silk;
  varying vec3 thread;
  uniform vec3 inertia;
  attribute vec4 lockInfo;
  uniform vec3 trail;
  uniform vec4 shoulders;
  uniform float clockTime;
  varying vec3 pWorld,nWorld,tWorld;
  varying vec4 dye;
  void main(){
    float f=lockInfo.z;
    thread=silk;
    float phase=clockTime*5.7-5.9*f+.005*position.x+silk.z*.053;
    float ribbon=step(.5,lockInfo.w);
    vec3 shift=trail+(1.+1.46*ribbon)*vec3(19.*sin(phase),14.*cos(phase*.87),10.*cos(phase));
    float twist=sin(phase+7.*silk.y+silk.z);
    shift+=inertia*(.49+f*.81)+vec3(9.*twist,6.*twist,8.*sin(phase+.51*silk.z));
    vec3 p=position+f*shift;
    vec3 direction=fiber+shift*f*.0029;
    vec3 N=normal;
    if(lockInfo.w<-.5){
      float flex=1.-smoothstep(-81.,86.,position.y);
      p.z-=f*max(0.,trail.z)*.9;
      vec3 q=shoulders.xyz;
      p+=2.*flex*cross(q,cross(q,p)+shoulders.w*p);
      N+=2.*flex*cross(q,cross(q,N)+shoulders.w*N);
      direction+=2.*flex*cross(q,cross(q,direction)+shoulders.w*direction);
    }
    pWorld=(modelMatrix*vec4(p,1.)).xyz;
    nWorld=normalize(mat3(modelMatrix)*N);
    tWorld=normalize(mat3(modelMatrix)*direction);
    dye=lockInfo;
    gl_Position=projectionMatrix*viewMatrix*vec4(pWorld,1.);
  }
`
const fragmentShader=`
  uniform vec3 sun;
  uniform vec4 rideLight;
  uniform float cover,ember;
  uniform vec3 tint;
  varying vec3 thread;
  uniform vec4 realms;
  varying vec3 pWorld,nWorld,tWorld;
  varying vec4 dye;
  float sat(float x){return clamp(x,0.,1.);}
  void main(){
    vec3 v=normalize(cameraPosition-pWorld);
    vec3 n=normalize(nWorld)*(gl_FrontFacing?1.:-1.);
    vec3 h=normalize(sun+v);
    vec3 t=normalize(tWorld);
    float aa=smoothstep(.24,.99,length(fwidth(n)));
    float rim=mix(pow(1.-sat(dot(n,v)),3.1),.122,aa*.76);
    float lambert=sat(.53+.47*dot(n,sun));
    float sunward=lambert*lambert*cover;
    float night=realms.w;
    float up=sat(.52+.48*n.y);
    float uv=dye.y*50.27;
    float stria=(.1*cos(uv*.239)+.143*sin(uv)+.076*cos(uv*1.743))*(1.-smoothstep(.82,3.36,fwidth(uv)));
    float fiber=1.+stria+.055*cos(uv*.161);
    float a=dot(normalize(t+.167*n),h);
    float b=dot(normalize(t-.144*n),normalize(v+vec3(.12,.92,.11)));
    float glint=exp(-38.*a*a)*.75+.341*exp(-9.*a*a);
    float fill=exp(-57.*b*b)*up*up;
    float shine=pow(sat(dot(n,h)),33.);
    vec3 color;
    if(dye.w>.5){
      vec3 cloth=dye.w>1.5?vec3(.951,.041,.018):vec3(1.03,.123,.011);
      vec3 gilt=vec3(.99,.621,.189);
      float gold=step(2.5,dye.w)*(1.-step(3.5,dye.w));
      if(dye.w>3.5){
        float selvedge=1.-smoothstep(.039,.119,abs(abs(thread.x)-.83));
        float hem=1.-smoothstep(.007,.022,abs(thread.y-.907));
        gold=max(selvedge,hem);
        cloth=vec3(.795,.042,.022)*(.76+.24*max(0.,1.-thread.x*thread.x));
      }
      cloth=mix(cloth,gilt,gold);
      color=cloth*dye.x*(vec3(.49,.56,.67)*(.57+.5*up)+sunward*vec3(.66,.486,.29));
      color+=vec3(.77,.514,.246)*(.113*fill+shine*sunward*(.29+gold*.71)+rim*.15);
    }else{
      color=vec3(.013,.004,.003)*(.64+.76*up)*dye.x;
      color+=vec3(.007,.009,.014)*up*up;
      color+=vec3(.034,.021,.024)*fill;
      color+=vec3(.785,.286,.094)*sunward*(.055*dye.x+glint*.135+shine*.219*(1.-.72*aa));
      color*=fiber;
      color+=rim*vec3(.424,.148,.042)*sunward*(1.-.61*aa);
      color+=rim*vec3(.016,.021,.033)*(.42+.58*cover);
    }
    if(dye.w<.5){
      color*=tint;
      vec3 sky=vec3(.031,.034,.061)*exp(-48.*b*b)*up*up;
      float coarse=sin(dye.y*13.4+.84*cos(dye.y*23.15));
      float fine=cos(dye.y*59.6+.69*coarse);
      color+=sky*fiber*dye.x;
      color*=1.+.091*coarse*(1.-smoothstep(.63,3.4,fwidth(dye.y)*13.4))+
        .153*fine*(1.-smoothstep(.63,3.4,fwidth(dye.y)*59.6));
    }
    color=mix(color,color*vec3(.114,.268,.588)+rim*vec3(.023,.082,.172),night);
    color+=rim*(rideLight.w*vec3(.112,.257,.301)+ember*vec3(.71,.31,.103));
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`

export class Tresses {
  private readonly curls:T.Mesh
  private readonly meshes=[shape(0),shape(1),shape(2)]
  private readonly flower={value:1}
  private readonly pale={value:0}
  private readonly tint=v3()
  private readonly shoulders=new T.Quaternion()
  private readonly inertia=v3()
  private readonly trail=v3()
  private readonly cover={value:1}
  private readonly wind=v3()
  private readonly q=new T.Quaternion()
  constructor(private g:T.Group,sky:TideSky){
    const uniforms={...sky.uniforms,cover:this.cover,flower:this.flower,pale:this.pale,tint:{value:this.tint},shoulders:{value:this.shoulders},inertia:{value:this.inertia},trail:{value:this.trail}}
    const curls=this.curls=new T.Mesh(this.meshes[look.hair],new T.ShaderMaterial({vertexShader,fragmentShader,side:T.DoubleSide,uniforms}))
    curls.frustumCulled=false
    g.add(curls,new T.Mesh(details(),new T.ShaderMaterial({
      vertexShader:accessoriesVertex,fragmentShader:accessoriesFragment,side:T.DoubleSide,uniforms
    })))
  }
  pose(a:SurfState,torso:T.Quaternion){
    this.curls.geometry=this.meshes[look.hair]
    this.flower.value=look.flower*(look.hair===1?2:look.hair===2?1.47:1)
    this.pale.value=look.face
    if(look.tone===0)this.tint.set(1,1,1)
    else if(look.tone===1)this.tint.set(.233,.305,.479)
    else this.tint.set(.19,.33,.72)
    const head=this.g.parent!
    this.shoulders.copy(head.quaternion).invert().multiply(torso)
    this.q.copy(head.parent!.quaternion).multiply(head.quaternion)
    if(a.freestyle)this.q.premultiply(head.parent!.parent!.quaternion)
    this.q.invert()
    const w=this.wind.set(-sin(a.yaw),0,cos(a.yaw)).applyQuaternion(this.q)
    const speed=clamp(abs(a.speed)*.065+.18*a.pace)+.277*a.wind
    const bank=a.bankRide?a.coil:0
    this.trail.set(-a.lean*71+100*w.x*speed+13*sin(a.time*3.3)-23*sin(bank),
      -63*cos(bank)+51*w.y+46*speed+10*a.kick+39*a.trick-36*a.impact+7*sin(3.7*a.time)+a.pace*26*cos(2*a.stride-1.27),
      speed*(128*w.z-58)+34*a.power)
    if(look.hair===1){
      this.trail.z+=speed*65+18*a.drive
      this.trail.x+=Math.sin(a.time*2.69)*speed*22
      this.trail.y+=speed*23
    }
    if(look.hair===2){
      // In a tuck the current lifts the ends, leaving both shoulder blades free.
      this.trail.x+=w.x*speed*55+26*speed*sin(a.time*2.93)+27*a.steer
      this.trail.y+=17+speed*(89+14*Math.cos(a.time*4.12))+11*a.drive
      this.trail.z+=speed*89
    }
    if(a.freestyle){
      this.trail.x+=a.air*(44*Math.tanh(a.corkRate*.141)-26*Math.tanh(a.yawRate*.139))
      this.trail.y+=a.air*(56*(1-cos(a.cork)*cos(a.flip))-.97*a.flipRate)
    }
    const step=a.stride
    this.inertia.set(33*a.pace*sin(step-.78)+32*(a.steer-a.lean)+17*sin(a.time*1.24),
      -32*a.pace*cos(step*2-1.76)+14*a.drive*cos(a.driveCycle-1.07)-37*a.impact,
      a.pace*(16*cos(step*2-.77)+24)+17*a.kick)
    this.cover.value=1-.83*a.curl
  }
}
