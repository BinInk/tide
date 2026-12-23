import * as T from 'three'
import { clamp, mix, smooth, rng, TAU } from '../core/math'
import { canopyShade } from '../cove/canopy'
import { directLight } from '../tide/shade'

// Head space is in millimetres, with -Z facing forward. Each cross-section
// gives height, breadth, the midline profile and the back of the skull.
const contour=[
  [43,.25,-87,-86],[45,11,-97,-71],[50,23,-105,-46],
  [57,35.9,-109,-33],[66,46,-111,-14],[78,57.7,-109,7],
  [93,71.2,-108,37],[112,83.8,-109,67],[130,91.7,-111,84],
  [146,96,-113,96],[161,97,-114,102],[174,97,-115,105],
  [187,96,-117,107],[204,97,-120,108],[224,99,-122,109],
  [246,97,-119,106],[270,89,-109,98],[291,73,-92,80],
  [307,51,-66,55],[317,29,-41,31],[321,.2,-8,-7]
]
const {sin,cos,exp,abs,pow,sqrt,max,min}=Math
const sq=(x:number)=>x*x
const bell=(x:number)=>exp(-x*x)
function dimensions(y:number){
  let j=0
  while(j<contour.length-2&&y>contour[j+1][0])j++
  const a=contour[max(0,j-1)],b=contour[j],c=contour[j+1],d=contour[min(contour.length-1,j+2)]
  const h=c[0]-b[0],t=clamp((y-b[0])/h)
  function spline(k:number){
    const l=(c[k]-a[k])/(c[0]-a[0]),r=(d[k]-b[k])/(d[0]-b[0])
    return mix(b[k],c[k],t*t*(3-2*t))+t*(1-t)*h*((1-t)*l-t*r)
  }
  return [spline(1),spline(2),spline(3)]
}
function relief(x:number,y:number){
  const g=(cx:number,cy:number,w:number,h:number)=>exp(-sq((x-cx)/w)-sq((y-cy)/h))
  // The contours of the upper lids continue into a shallow brow ridge.
  const temple=2.38*g(85,184,14,31)
  const orbit=6.53*g(44,171,33,21)+1.12*g(21,173,12,18)-4.8*g(44,198,39,12)
  const cheek=-8.9*g(53,142,33,22)-4.6*g(65,120,29,32)-3.48*g(28,135,30,24)
  const root=-4.82*g(0,173,13,26)-7.42*g(0,148,10.1,20)-5.61*g(0,139,12,16)
  const tip=-12.61*g(0,130,11.86,9.03)-4.19*g(0,126,8.86,6.98)
  const nostril=-7.94*g(11.4,124.6,5.79,5.31)+2.86*g(8.8,122.4,3.68,1.89)
    -3.93*g(0,121.6,4.94,4.01)+.93*g(16.52,124.32,2.52,4.94)
  const mouth=-7.57*g(0,100,32,20)-1.24*g(5.1,112,3.28,8.73)+.42*g(0,111,3.87,6.7)
    +2.16*g(34,102,6.6,6.38)+1.31*g(0,82.4,17,4.61)-2.37*g(0,66,21,12)
  return temple+orbit+cheek+root+tip+nostril+mouth
}
function surface(x:number,y:number,section=dimensions(y),back=false){
  const [r,a,b]=section,c=sqrt(max(0,1-sq(x/r)))
  const m=(a+b)*.5
  if(back)return m+(b-m)*c
  return m-(b-m)*pow(c,.792+.208*smooth(206,301,y))+smooth(.06,.66,c)*relief(abs(x),y)
}

type Pt=[number,number,number]
const enum Area{Skin,Cornea,Upper,Lower,Lash,Brow,LipTop,LipBase,Parting}
type Point=(u:number,v:number,closed:boolean)=>Pt
export function faceMesh(){
  const pos:number[]=[],shift:number[]=[],chart:number[]=[],tri:number[]=[]
  const random=rng(4312)
  // The open and closed surfaces share topology. Lid rims and lashes
  // follow the same arc, including on the contact frame of a blink.
  function patch(nx:number,ny:number,area:Area,orient:number,fn:Point,animated=false){
    const start=pos.length/3
    for(let i=0;i<=ny;i++)for(let j=0;j<=nx;j++){
      const u=j/nx,v=i/ny
      const p=fn(u,v,false)
      const end=animated?fn(u,v,true):p
      pos.push(...p)
      shift.push(end[0]-p[0],end[1]-p[1],end[2]-p[2])
      chart.push(u,v,area)
      if(i<ny&&j<nx){
        const a=start+i*(nx+1)+j,b=a+1,c=a+nx+1,d=c+1
        if(orient>0)tri.push(a,c,b,b,c,d)
        else tri.push(a,b,c,b,d,c)
      }
    }
  }
  // Concentrate the tessellation across the face and around the nostrils.
  const rows=[43,45,47,49,51,53,55,57,59,61]
  for(let i=63;i<215;i+=i>=82&&i<141?.71:1.55)rows.push(i)
  for(let i=215;i<319;i+=3)rows.push(i)
  rows.push(320,321)
  const sections=rows.map(dimensions)
  patch(244,rows.length-1,Area.Skin,1,(u,v)=>{
    const row=Math.round(v*(rows.length-1)),y=rows[row],profile=sections[row]
    const t=(u-.5)*TAU
    const a=t-.516*sin(t)
    const x=profile[0]*sin(a)
    return [x,y,surface(x,y,profile,cos(a)<0)]
  })
  for(const side of [-1,1]){
    function margin(t:number,up:boolean,shut:boolean){
      const s=max(0,4*t*(1-t)),line=164.02+4.86*t+.68*s
      const lower=line-10.23*pow(s,.744)-.73*s*t
      const upper=line+13.78*pow(s,.819)*(.92+.19*t)
      return shut?lower+4.02*s:up?upper:lower
    }
    function eyeDepth(t:number,y:number){
      const x=16.5+t*54.1,s=4*t*(1-t)
      return surface(x,y)-1.27-s*(11.16-.0124*sq(y-169.3))
    }
    patch(58,21,Area.Cornea,side,(u,v,closed)=>{
      const y=mix(margin(u,false,closed),margin(u,true,closed),v)
      return [side*(16.5+54.1*u),y,eyeDepth(u,y)]
    },true)
    for(const upper of [false,true]){
      const dir=upper?1:-1
      patch(68,25,upper?Area.Upper:Area.Lower,side*dir,(u,v,closed)=>{
        const s=4*u*(1-u),x=16.5+54.1*u
        const y0=margin(u,upper,closed)
        const y=y0+dir*((upper?16.2:11.36)*v*(.3+.7*s)-.14)
        const x1=x+v*(u-.5)*10
        const fold=upper?1.57*bell((v-.31)/.163)-.91*bell((v-.52)/.091):1.14*bell((v-.31)/.246)
        const depth=surface(x1,y)
        const lift=(depth-eyeDepth(u,y0)+.84)*(1-smooth(0,1,v))+(fold*.57-.79*v)*s
        return [side*x1,y,depth-lift+smooth(.91,1,v)*.17]
      },true)
      // A softly curved lash margin with individually tapered outer lashes.
      function rim(t:number,h:number,closed:boolean):Pt{
        const s=4*t*(1-t),y=margin(t,upper,closed)
        const width=upper?.66+3.62*t+1.48*s:.34+.57*t
        return [side*(16.5+t*54.1),y+dir*(h*width-.29),eyeDepth(t,y)-(upper?1.41:1.76)-.71*sin(h*2.4)]
      }
      patch(72,4,Area.Lash,side*dir,rim,true)
      if(upper){
        patch(12,5,Area.Lash,side,(u,v,closed)=>{
          const pt=rim(1,.05+v*.95,closed)
          const r=u*(2-u)
          pt[0]+=side*r*7.45
          pt[1]+=r*(2.3+u*4.66-v*3.92)*(closed?.45:1)-v*(closed?3.11:0)*r
          pt[2]+=(4.4*r-2.51*u)
          return pt
        },true)
      }
      const count=upper?32:8
      for(let i=0;i<count;i++){
        const t=.093+.886*(i+random()*.67)/count
        const length=(upper?1.12+4.56*t:.46+.57*t)*(.82+.35*random())
        const width=(upper?1.07:.52)*(.81+random()*.58)
        const sweep=.94*t-.24+random()*.3
        patch(1,5,Area.Lash,side*dir,(u,v,closed)=>{
          const p=rim(t,.64,closed)
          p[0]+=side*(length*v*sweep+width*(u-.5)*(1-v))
          p[1]+=dir*length*v*(.31+.54*v)*(closed?.19:1)
          p[2]-=length*v*(1.09-.28*v)
          return p
        },true)
      }
    }
    const arch=(t:number)=>197.7+9.26*sin(t*2.674)-4.87*t*t
    for(let i=0;i<57;i++){
      const t=(i+random())/57,base=14.17+54*t,flow=3.2+random()*6.33
      const y0=(random()-.55)*6.27*pow(1-t,.43)
      patch(1,6,Area.Brow,side,(u,v)=>{
        const x=base+flow*(.48+.52*t)*v
        const y=arch((x-14.17)/54)+y0+v*(2.6-3.4*t)+1.11*sin(v*Math.PI)+(u-.5)*(1-v)*.89
        return [side*x,y,surface(x,y)-.29]
      })
    }
  }
  const lip=(u:number,top:boolean,opened:boolean)=>{
    const x=abs(u*2-1),bow=1-x*x
    return 97.21+4.07*pow(x,2.13)+.48*bell(x/.32)-.31*bell((x-.57)/.21)
      +(top?.61:-.61)*bow-(opened?(top?-1.66:9.73)*bow:0)
  }
  patch(84,5,Area.Parting,1,(u,v,open)=>{
    const x=(2*u-1)*33.9,y=mix(lip(u,false,open),lip(u,true,open),v)
    return [x,y,surface(x,y)-3.74*(1-sq(x/33.9))-.28]
  },true)
  for(const top of [true,false]){
    patch(84,19,top?Area.LipTop:Area.LipBase,top?1:-1,(u,v,open)=>{
      const x=(2*u-1)*34,bow=1-sq(x/34)
      const width=top?(6.76+1.93*bell((abs(x)-8)/6.52)-.64*bell(x/4.2)):9.89
      const y=lip(u,top,open)+(top?1:-1)*v*width*pow(bow,.691)
      const depth=(top?3.79:3.6)*(1-v)+sin(v*Math.PI)*(top?3.03:3.51)
      return [x,y,surface(x,y)-.18-depth*bow]
    },true)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('delta',new T.Float32BufferAttribute(shift,3))
  geo.setAttribute('zone',new T.Float32BufferAttribute(chart,3))
  geo.setIndex(tri);geo.computeVertexNormals()
  return geo
}

export const sculptVertex=`
  attribute vec3 zone,delta;
  varying vec3 uvw,local,wp,wn;
  uniform vec4 mood,features,attention;
  varying vec3 sight;
  float sq(float f){return f*f;}
  void main(){
    float blink=clamp(mood.x,0.,1.);
    vec3 p=position+delta*(zone.z<5.5?blink:clamp(mood.z,0.,1.));
    local=p;
    uvw=zone;
    float x=abs(p.x);
    float front=smoothstep(45.,95.,-p.z);
    float cheek=exp(-sq((x-42.)/38.)-sq((p.y-136.)/23.));
    float corner=exp(-sq((x-34.)/15.)-sq((p.y-101.)/15.));
    float eye=smoothstep(127.,152.,p.y)*(1.-smoothstep(193.,218.,p.y))
      *smoothstep(2.,15.,x)*(1.-smoothstep(72.,89.,x));
    float size=front*eye*(1.-features.z);
    p.xy+=size*vec2(p.x-sign(p.x)*42.,p.y-170.);
    p.z-=size*6.4;
    p.x*=1.+(features.y-.014)*(1.-smoothstep(102.,162.,p.y));
    float lip=front*exp(-sq(x/39.)-sq((p.y-97.)/17.));
    p.x-=lip*p.x*(.032+.381*attention.y);
    p.z-=lip*(.61+4.37*attention.y);
    p.y-=front*(1.9*exp(-sq((p.y-103.)/38.))+.32*lip);
    p.y+=lip*attention.y*(.21*(p.y-94.)-1.47);
    p.y+=front*corner*sign(p.x)*(1.06+1.11*attention.z);
    p.y+=eye*front*(.85*attention.z*sign(p.x)+.66*mood.y);
    p.y+=2.6*(1.-smoothstep(44.,86.,p.y));
    p.x+=front*sign(p.x)*mood.y*corner*3.55;
    p.y+=front*((mood.y-.24)*(8.12*corner+3.89*cheek)-mood.z*7.34*(1.-smoothstep(54.,89.,p.y)));
    p.z-=front*cheek*mood.y*1.39;
    p.y+=mood.w*front*exp(-sq((p.y-203.)/10.5))*(4.3-.086*x);
    // Coral has a rounder jaw, a shorter, wider nose, slightly wider
    // set eyes and a broad smile. Lids, lashes and lips follow the skin.
    float coral=1.-features.x;
    if(coral>.5){
      float plane=front*coral;
      float lower=1.-smoothstep(121.,166.,local.y);
      p.x*=1.+coral*(.023+.086*exp(-sq((local.y-84.)/32.)));
      p.x+=plane*sign(p.x)*(eye*1.83+1.74*exp(-sq((x-14.)/12.)-sq((local.y-124.)/9.)));
      p.y+=plane*eye*(1.86+.172*(local.y-169.)-.062*(x-44.));
      p.y-=plane*exp(-sq(x/25.)-sq((local.y-127.)/14.))*2.21;
      p.z+=plane*exp(-sq(x/18.)-sq((local.y-130.)/21.))*2.15;
      p.y+=plane*corner*(.9+1.63*mood.y);
      p.x+=plane*p.x*exp(-sq((local.y-99.)/14.))*exp(-sq(x/49.))*.136;
      p.y-=plane*lower*exp(-sq(x/27.))*exp(-sq((local.y-89.)/15.))*1.764;
      p.z-=cheek*plane*1.67;
    }
    // Convert the portrait camera to the local frame of both eyes.
    // At riding distance attention returns to the travel direction.
    vec3 at=(modelMatrix*vec4(0.,169.,-104.,1.)).xyz;
    vec3 direction=normalize(cameraPosition-at);
    sight=direction*mat3(normalize(modelMatrix[0].xyz),normalize(modelMatrix[1].xyz),normalize(modelMatrix[2].xyz));
    wp=(modelMatrix*vec4(p,1.)).xyz;
    wn=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`

export const sculptFragment=`
  ${directLight}
  ${canopyShade}
  varying vec3 uvw,local,wp,wn;
  uniform vec4 mood,features,realms,rideLight,attention;
  varying vec3 sight;
  uniform float barrel,ember;
  uniform vec3 sun,moon;
  uniform vec2 gaze;
  float sat(float f){return clamp(f,0.,1.);}
  float sq(float f){return f*f;}
  float oval(vec2 p,float x,float y,float rx,float ry){
    vec2 d=(p-vec2(x,y))/vec2(rx,ry);
    return exp(-dot(d,d));
  }
  float disk(vec2 d,float r){
    float f=length(d)-r,a=clamp(fwidth(f)*.62,.18,2.);
    return 1.-smoothstep(-a,a,f);
  }
  float noise2(vec2 v){
    vec3 p=fract(v.xyx*vec3(.1031,.103,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  vec3 glass(vec3 v,vec3 n,float light,float night){
    float side=sign(local.x);
    float track=attention.x*smoothstep(.24,.94,-sight.z);
    vec2 aim=clamp(sight.xy*vec2(16.8,12.4),vec2(-6.,-3.),vec2(6.,3.))*track;
    aim+=gaze*vec2(1.25,.93);
    // Each eye sees the canopy in its upper half and warm sand below.
    // The pupil tracks the target under a separate convex corneal highlight.
    vec2 p=local.xy-vec2((41.94-1.31*track)*side,169.07)-aim;
    p.x*=1.015;
    // The apparent iris sits just behind the convex, glossy cornea.
    // Its rim compresses slightly on the far side when she looks round.
    p.xy+=aim*min(.148,.00064*dot(p,p));
    p.y-=.61;
    p.y*=mix(1.124,1.,features.x);
    float radius=length(p),t=atan(p.y,p.x*side);
    float vein=.48*sin(t*45.+.53*radius)+.19*cos(t*97.-.89*radius)+.42*sin(t*23.);
    float glow=sat(.337-.041*p.y)*(.933+.141*vein);
    vec3 iris=mix(vec3(.026,.009,.014),mix(vec3(.372,.131,.026),vec3(.27,.072,.021),features.x),glow);
    iris+=vec3(.118,.061,.013)*exp(-sq((radius-10.84)*.69))*(.63+.37*vein);
    float rays=sin(t*71.-radius*.26+.29*sin(t*27.));
    iris*=1.+.156*rays*(1.-smoothstep(.44,1.62,fwidth(p.x)));
    iris=mix(iris,vec3(.012,.004,.01),smoothstep(11.87,14.68,radius));
    iris=mix(iris,vec3(.0032,.0017,.0061),disk(p,9.32+night*1.08));
    vec2 edge=min(uvw.xy,1.-uvw.xy);
    float corner=1.-smoothstep(.0,.216,edge.x);
    vec3 white=mix(vec3(.632,.569,.548),vec3(.435,.195,.162),corner);
    white*=.62+.38*smoothstep(.0,.23,edge.y);
    white*=1.-.214*smoothstep(.19,.49,abs(uvw.x-.5));
    vec3 result=mix(white,iris,disk(p,14.61));
    float shadow=.28+.72*smoothstep(.03,.527,1.-uvw.y);
    result*=shadow*(.74+.22*light);
    float sky=oval(p,1.,5.9,11.4,4.31);
    result+=vec3(.029,.036,.056)*sky;
    float arc=p.y-.026*p.x*p.x-.356*p.x;
    float curved=exp(-sq((arc-2.67)/2.36))*disk(p,14.);
    result+=vec3(.02,.041,.061)*curved*(.67+.28*sin(.624*p.x));
    result+=vec3(.207,.103,.036)*oval(p,1.1,-10.52,6.52,1.32);
    vec2 star=p-vec2(3.88,5.6)-vec2(dot(n,v)*1.91,.53)-sight.xy*4.+aim*.62;
    float shine=disk(star,1.98)+.62*disk(star-vec2(-4.81,-1.31),1.084)
      +.33*disk(star+vec2(13.26,13.24),1.22);
    shine*=.846+.154*sat(dot(n,v))+.17*side*sight.x;
    shine+=.108*oval(star,1.,.21,3.81,2.73);
    shine+=.214*oval(star,-.13,-11.,1.04,.71);
    result*=mix(vec3(1.),vec3(.32,.49,.82),night);
    result+=vec3(1.61,1.79,2.11)*shine*smoothstep(.01,.096,edge.y);
    return result;
  }
  void main(){
    vec3 n=wn*inversesqrt(max(.000001,dot(wn,wn))),v=normalize(cameraPosition-wp);
    float night=realms.w;
    vec3 keyDir=normalize(mix(sun,moon,night));
    float key=sat(dot(n,keyDir)*.5+.5),up=sat(.47+.53*n.y);
    float rim=pow(1.-sat(dot(n,v)),3.34);
    float shadow=max(shadeAt(wp,n,1.33),shadeTree(wp,n));
    float light=(1.-.58*barrel)*(1.-.74*shadow);
    float area=uvw.z;
    float x=abs(local.x),y=local.y,front=smoothstep(32.,79.,-local.z);
    vec2 p=vec2(x,y);
    float u=uvw.x,b=uvw.y;
    float sinU=max(0.,4.*u*(1.-u));
    vec3 albedo=mix(vec3(.473,.161,.081),vec3(.571,.246,.162),features.x);
    float spec=.034,gloss=86.;
    float mask=front*clamp(features.w,0.,1.);
    float occ=1.-mask*(.31*smoothstep(177.,229.,y)+.23*smoothstep(61.,96.,x));
    // A graduated shadow follows the hair mass instead of a flat dark cap.
    float hairline=222.+17.*cos(.036*local.x+1.09)-.31*x;
    occ*=1.-front*(.213*smoothstep(197.,257.,y)+.26*smoothstep(-9.,18.,y-hairline));
    occ*=1.-front*.09*oval(p,89.,145.,12.,64.);
    occ*=.608+.392*smoothstep(45.,82.,y+4.);
    occ*=1.-.081*front*oval(p,62.,94.,21.,51.);
    float temples=smoothstep(70.,97.,x)*(1.-smoothstep(19.,69.,local.z));
    float occluded=oval(local.zy,-24.,154.,23.,34.)+.61*oval(local.zy,-42.,193.,37.,27.);
    occ*=1.-.551*temples*occluded;
    // Soft-edged contact under the swept fringe and cheek wisps.
    float fringe=smoothstep(32.,85.,x)*smoothstep(119.,218.,y);
    float shade=front*fringe*(.764+.236*sin(.139*x+y*.083));
    occ*=1.-shade*.26;
    albedo*=1.-vec3(.03,.22,.237)*temples*occluded;
    float sparkle=0.;
    if(front>0.){
      float red=oval(p,58.,139.,31.,16.)+.31*oval(p,38.,141.,28.,12.)+.49*oval(p,6.,129.,18.,11.);
      albedo*=1.+front*vec3(.082,-.251,-.127)*red;
      float center=oval(p,0.,153.,23.,57.)+.48*oval(p,0.,69.,31.,14.);
      albedo+=vec3(.051,.028,.019)*center;
      albedo*=1.-vec3(.096,.181,.156)*oval(p,16.,145.,8.3,21.);
      albedo*=1.-vec3(.163,.312,.261)*oval(p,10.,123.,19.,5.7);
      albedo*=1.-vec3(.629,.921,.823)*oval(p,8.53,122.61+.28*(x-9.),4.53,2.25);
      albedo*=1.-.26*oval(p,1.,118.5,14.,2.47);
      albedo+=vec3(.169,.114,.096)*(oval(p,2.,132.,5.1,2.7)+.42*oval(p,2.,149.,4.,12.));
      albedo*=1.-.137*oval(p,1.,85.3,18.3,4.12);
      albedo*=1.-.313*oval(p,33.1,101.82,4.46,2.86);
      albedo*=1.-vec3(.043,.122,.1)*oval(p,27.,102.,17.,5.37);
      albedo+=vec3(.051,.028,.024)*oval(p,39.2,98.1,5.21,4.1)*mood.y;
      albedo*=1.-.086*oval(p,4.,111.,2.88,4.68);
      albedo*=1.-.142*oval(p,16.22-.031*sq(y-125.2),125.8,1.51,5.7);
      // A scatter of freckles, individually sized and softened at distance.
      vec2 grain=local.xy/6.33;
      vec2 cell=floor(grain);
      float seed=noise2(cell);
      vec2 dotUV=fract(grain)-.22-.53*vec2(noise2(cell+49.),noise2(cell.yx-1.));
      float trace=oval(p,55.,141.,23.,8.)+.44*oval(p,14.,141.,21.,5.);
      float spots=mix(1.43,1.,features.x)*disk(dotUV*6.33,.19+seed*.83)*smoothstep(.31,.73,seed)*trace*(1.-smoothstep(.27,.74,length(fwidth(grain))));
      albedo*=1.-spots*vec3(.37,.49,.53);
      float blush=oval(p,43.,179.,35.,20.)+.27*oval(p,39.,155.,27.,11.);
      albedo*=1.-vec3(.192,.381,.328)*blush;
      float f=sat((x-14.17)/54.);
      float arch=197.7+9.26*sin(f*2.674)-4.87*f*f;
      float width=pow(max(.0,4.*f*(1.-f)),.516)*(mix(7.63,6.2,features.x)-3.86*f);
      float brow=smoothstep(13.,19.,x)*(1.-smoothstep(64.,71.,x))*(1.-smoothstep(max(0.,width-1.9),width+.52,abs(y-arch)));
      albedo=mix(albedo,vec3(.031,.009,.012),brow*.97);
      if(area>1.5&&area<3.5){
        if(area<2.5){
          albedo*=1.-vec3(.35,.513,.43)*sinU*exp(-sq((b-.29)*16.));
          albedo*=1.-.49*exp(-sq(b*5.7));
          albedo+=vec3(.068,.034,.032)*sinU*exp(-sq((b-.165)*19.));
        }else{
          albedo*=1.-vec3(.238,.427,.342)*sinU*exp(-sq(b*6.76));
          albedo*=1.-.082*sinU*exp(-sq((b-.53)*9.31));
          sparkle+=.138*sinU*exp(-sq((b-.064)*27.));
        }
      }
    }
    if(area>3.5&&area<5.5){
      albedo=area<4.5?vec3(.015,.004,.006):vec3(.049,.017,.015);
      spec=.004;
      rim*=.1;
    }
    if(area>5.5&&area<7.5){
      float ridges=.041*sin(87.*u+cos(23.*u+1.73*b))+.015*cos(191.*u-1.71*b);
      vec3 lip=area<6.5?vec3(.343,.044,.043):vec3(.622,.113,.092);
      lip*=mix(vec3(.794,.681,.511),vec3(1.),features.x);
      lip*=.71+.31*smoothstep(0.,.33,b)+ridges;
      lip*=.83+.17*sqrt(sinU);
      albedo=mix(albedo,lip,(1.-smoothstep(.5,1.02,b))*smoothstep(0.,.26,sinU));
      spec=.114;gloss=106.;
      if(area>6.5)sparkle+=.14*exp(-sq((b-.472)*10.5))*oval(p,4.,92.,15.,3.9);
    }
    if(area>7.5){
      float line=.443+.107*abs(2.*u-1.)+.015*cos(29.*u);
      float teeth=smoothstep(line,line+.11,b)*smoothstep(.092,.322,mood.z)*smoothstep(.17,.63,sinU);
      vec3 inside=mix(vec3(.125,.016,.018),vec3(.035,.004,.009),smoothstep(.09,.42,b));
      vec3 enamel=vec3(.911,.768,.654)*(.72+.28*sinU)*(1.-.39*smoothstep(.72,1.,b));
      albedo=mix(inside,enamel,teeth);
      spec=.0;
    }
    float grain=noise2(floor(local.xy*2.));
    albedo*=1.+.022*(grain-.5);
    if(area>3.5&&area<4.5&&local.y<163.){
      albedo=mix(albedo,vec3(.264,.091,.067),.83);
    }
    float neck=smoothstep(-69.,-13.,local.z)*(1.-smoothstep(79.,143.,y));
    rim*=1.-neck;
    occ*=1.-.211*neck;
    float lightWrap=pow(sat(.55+.45*dot(n,keyDir)),2.31);
    vec3 fill=mix(vec3(.288,.294,.363),vec3(.737,.723,.845),up);
    vec3 warm=light*vec3(1.04,.674,.424)*lightWrap;
    vec3 lit=albedo*(fill*(1.-.28*barrel)+warm)*occ;
    lit+=albedo*vec3(.132,.053,.031)*sat(-dot(n,keyDir))*.8;
    vec3 h=normalize(keyDir+v);
    lit+=vec3(.028,.014,.015)*front*oval(p,36.,127.,59.,38.)*(1.-night);
    float flesh=1.-smoothstep(3.,4.,area);
    float warmEdge=pow(sat(1.-dot(n,v)),1.81)*sat(.33+.84*dot(n,keyDir));
    lit+=flesh*warmEdge*light*vec3(.121,.038,.016)*occ;
    // A soft reflection of the sky runs across the cheekbone as the
    // head turns. The lower planes pick up blue light from the water.
    vec3 canopy=normalize(v+normalize(vec3(.23,.71,-.5)));
    float silk=pow(sat(dot(canopy,n)),25.)*flesh*occ;
    lit+=vec3(.039,.032,.041)*silk;
    lit+=vec3(.016,.043,.053)*sat(-n.y)*(.71+.29*barrel)*flesh*occ;
    lit+=spec*light*vec3(1.,.753,.627)*pow(sat(dot(n,h)),gloss);
    lit+=rim*(vec3(.71,.338,.123)*key*key*light+vec3(.043,.031,.047));
    vec3 moonlit=albedo*vec3(.168,.316,.587)*(.523+.916*up)*occ+rim*vec3(.094,.25,.44);
    lit=mix(lit,moonlit,night)+vec3(1.,.76,.633)*sparkle*(1.-night*.64);
    lit+=rideLight.w*rim*vec3(.131,.266,.371)+ember*(.08+.24*rim)*vec3(.88,.261,.028);
    if(area>.5&&area<1.5)lit=glass(v,n,light,night);
    gl_FragColor=vec4(lit,1.);
    #include <colorspace_fragment>
  }
`
