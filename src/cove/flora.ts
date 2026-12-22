import * as T from 'three'
import { rng, smooth, TAU } from '../core/math'
import { col, v3 } from '../world/graphics'
import { maritime } from './atmosphere'

const {cos,sin,pow,max,PI}=Math
type Vec=T.Vector3
type Pigment=T.Color

// A continuous rib or rachis and separate, cupped leaflets keep the
// silhouette porous near the sky. No view-facing cards or cutout sprites.
class Leaves {
  private p:number[]=[]
  private tint:number[]=[]
  private uvw:number[]=[]
  private indices:number[]=[]
  pin(point:Vec,color:Pigment,value:number,u:number,v:number,wind:number,kind:number){
    const id=this.p.length/3
    point.toArray(this.p,this.p.length)
    this.tint.push(color.r*value,color.g*value,color.b*value)
    this.uvw.push(u,v,wind,kind)
    return id
  }
  quad(a:number,b:number,c:number,d:number){this.indices.push(a,b,c,c,d,a)}
  tri(a:number,b:number,c:number){this.indices.push(a,b,c)}
  cylinder(sections:number,radial:number,sample:(u:number)=>Vec,width:(u:number)=>number,color:Pigment,kind=1){
    const tan=v3(),wide=v3(0,0,-1),front=v3(),pt=v3()
    for(let i=0;i<=sections;i++){
      const u=i/sections
      const o=sample(u),r=width(u)
      tan.copy(sample(u+.0001)).sub(sample(u-.0001)).normalize()
      if(Math.abs(tan.dot(wide))>.997)wide.set(1,0,0)
      front.crossVectors(tan,wide).normalize()
      wide.crossVectors(front,tan).normalize()
      for(let j=0;j<=radial;j++){
        const t=j/radial,a=t*TAU
        const k=1+.041*sin(5*a+3.11*u)+.033*sin(7*a+5.61*u)
        pt.copy(o).addScaledVector(wide,r*k*cos(a)).addScaledVector(front,r*k*sin(a))
        const shade=kind===1?(.36+.64*smooth(0,.167,u))*(1-.33*smooth(.843,1,u)):.893+.107*cos(a)
        const m=this.pin(pt,color,shade,t,u,kind===1?u*u*.319:.11,kind)
        if(j>0&&i>0)this.quad(m-radial-2,m-radial-1,m,m-1)
      }
    }
  }
  finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('pigment',new T.Float32BufferAttribute(this.tint,3))
    g.setAttribute('leaf',new T.Float32BufferAttribute(this.uvw,4))
    g.setIndex(this.indices);g.computeVertexNormals()
    return g
  }
}
const fanColors=[0x2e6036,0x4b732e,0x356834,0x235843,0x6d8636,0x406834,0x85953d].map(col)
const barkColor=col(0xb98e63)
const axis=(a:number)=>v3(cos(a),0,sin(a))
export function coconut(style:number,far=false){
  const random=rng(887+style*987)
  const kit=new Leaves()
  const lean=[.097,.246,.433,.33,.576][style]
  const arch=[.021,.102,.129,-.047,.081][style]
  const curve=(u:number)=>v3(10*(lean*u-arch*sin(PI*u)),10*u-.25,.391*sin(1.7*PI*u)*u)
  const radius=(u:number)=>(.226-.114*u+.19*(1-smooth(0,.126,u))+.063*smooth(.929,.99,u))*
    (1+.037*sin(u*101.19)+.028*sin(146.*u))
  kit.cylinder(far?13:67,far?8:16,curve,radius,barkColor)
  // Advance the same seed for both crowns, even for omitted details.
  for(let i=0;i<11;i++){
    const d=axis(TAU*i/11),spread=.274+.267*random()
    if(!far)kit.cylinder(6,6,u=>curve(.082-u*.067).addScaledVector(d,spread*u**2),u=>.092-.035*u,barkColor,5)
  }
  const pivot=curve(1)
  const count=19+style%3
  for(let j=0;j<count;j++){
    const f=j/(count-1)
    const angle=j*2.39996+random()*.21
    const radius=3.87+1.116*random()
    const incline=1.08-1.29*f+.139*random()
    const pitch=.72-.29*f+.069*random()
    const droop=.84+.17*random()
    const bend=(random()-.5)*.71
    const span=.84+.36*sin(f*PI)-.397*(1-f)**3
    const dir=axis(angle),width=axis(angle+PI*.5)
    const origin=pivot.clone().add(v3(0,.197-.39*f,0))
    const point=(u:number)=>{
      const p=origin.clone().addScaledVector(dir,(span*u-.146*u*u*f)*radius).addScaledVector(width,bend*u*u)
      p.y+=radius*u*(incline-pitch*u)+.117*sin(PI*u)
      return p
    }
    const color=fanColors[Math.floor(random()*fanColors.length)].clone()
    if(f>.78)color.lerp(col(0x948643),(f-.78)*2.75)
    const power=(.946-.31*f)*(.86+.219*random())
    const n=far?10:22
    for(let i=0;i<=n;i++){
      const u=i/n,p=point(u)
      const w=width.clone().multiplyScalar(.065*(1-u)+.006)
      const base=.31+.72*smooth(.004,.43,u)
      const k=kit.pin(p.clone().sub(w),color,power*base*1.35,0,u,.32+u*u,2)
      kit.pin(p.add(w),color,power*base*1.83,1,u,.32+u*u,2)
      if(i>0)kit.quad(k-2,k-1,k+1,k)
    }
    for(const side of [-1,1]){
      const fronds=36
      for(let i=0;i<fronds;i++){
        const u=(.126+.851*i/fronds)+.014*random()
        const distance=(.244+.531*pow(max(.0,sin(u*PI)),.51))*(.894+.174*random())*(1-.221*f)
        const turn=.127+.793*u+.169*random()
        const slope=(.288+random()*.637)*droop
        const shade=(.707+.391*random())*power
        if(far&&i%3!==1)continue
        const start=point(u)
        const half=(.072-.026*u)*(far?2.57:1)
        const axis=dir.clone()
        axis.y=(incline-2*pitch*u)/span
        axis.normalize()
        const steps=far?1:3
        for(let k=0;k<=steps;k++){
          const t=k/steps
          const mid=start.clone().addScaledVector(width,distance*side*t*cos(turn*.791))
            .addScaledVector(dir,t*turn*distance)
          mid.y+=distance*(.088*sin(PI*t)-slope*t*t-.088*t)+.21*distance*axis.y*turn*t
          const r=half*(1-.948*t*t)
          const w=.318+u*u*.817+t*t*.448
          const tone=shade*(.597+.416*t+.313*u)
          const a=kit.pin(mid.clone().addScaledVector(axis,-r),color,tone*.83,0,t,w,2)
          kit.pin(mid.addScaledVector(axis,r),color,tone*1.18,1,t,w,2)
          if(k>0)kit.quad(a-2,a-1,a+1,a)
        }
      }
    }
  }
  for(let j=0;j<13;j++){
    const d=axis(j*2.4)
    const root=pivot.clone().addScaledVector(d,.132+.211*random())
    root.y-=.209+.43*random()
    kit.cylinder(7,far?5:9,u=>v3(root.x+.107*u*d.x,root.y+u*.35,root.z+d.z*u*.107),
      u=>.148*Math.sqrt(max(.002,4*u*(1-u))),col(j%3?0x8b8b2a:0x93652f),5)
  }
  return kit.finish()
}

const blossoms=[0xff6842,0xffba44,0xf95875,0xfff7d8,0xebbfff]
export function understory(style:number){
  const kit=new Leaves(),random=rng(364+style*397)
  const flower=style===1||style===3
  const broad=style===0||style===3
  const n=flower?12:broad?17:24
  for(let j=0;j<n;j++){
    const f=j/n,a=j*2.3968+.236*random()
    const tall=(broad?1.184:.819)*(.803+.38*random())
    const width=tall*(broad?.169:.057)*(.82+.47*random())
    const spread=.316+f*.726
    const top=1.32-f*(broad?1.36:.883)
    const dir=axis(a),across=axis(a+PI*.5)
    const tint=fanColors[Math.floor(random()*fanColors.length)].clone()
    tint.lerp(col(broad?0x0f5641:0x628331),.659)
    const origin=dir.clone().multiplyScalar(.108*f)
    origin.y=-.05
    const rows=broad?9:5
    const bend=(random()-.5)*.165
    for(let i=0;i<=rows;i++){
      const u=i/rows
      const p=origin.clone().addScaledVector(dir,spread*u*tall).addScaledVector(across,bend*u*u)
      p.y+=tall*(top*u+.26*sin(PI*u))
      const w=width*(broad?pow(max(.001,sin(PI*u)),.718):1.-.993*u)
      const shade=.207+u*.894
      const left=p.clone().addScaledVector(across,-w)
      const right=p.clone().addScaledVector(across,w)
      left.y-=w*(.11+.423*random())
      right.y-=w*(.13+.354*random())
      const k=kit.pin(left,tint,shade*.74,-1,u,u*.537,3)
      kit.pin(p,tint,shade*1.19,0,u,u*.537,3)
      kit.pin(right,tint,shade*.896,1,u,u*.537,3)
      if(i>0){
        kit.quad(k-3,k-2,k+1,k)
        kit.quad(k-2,k-1,k+2,k+1)
      }
    }
  }
  if(flower){
    const color=col(blossoms[style===1?0:3])
    for(let j=0;j<7;j++){
      const a=j*2.4,dir=axis(a)
      const o=dir.clone().multiplyScalar(.22+.376*random());o.y=.527+.696*random()
      kit.cylinder(3,4,u=>o.clone().multiplyScalar(u),()=>.009,fanColors[0],5)
      const tilt=.517+.702*random()
      const width=axis(a+PI*.5)
      const v=v3(cos(a)*cos(tilt),sin(tilt),sin(a)*cos(tilt))
      for(let i=0;i<5;i++){
        const b=i*TAU/5+.172*j
        const u=width.clone().multiplyScalar(cos(b)).addScaledVector(v,sin(b))
        const side=width.clone().multiplyScalar(-sin(b)).addScaledVector(v,cos(b))
        const p=o.clone().addScaledVector(u,.071)
        const k=kit.pin(o,col(0xff9121),.97,0,0,.39,4)
        kit.pin(p.clone().addScaledVector(side,-.046),color,.856,-1,.51,.416,4)
        kit.pin(p.clone().addScaledVector(side,.041),color,1.13,1,.61,.416,4)
        kit.pin(p.clone().addScaledVector(u,.038).addScaledVector(side,.009),color,.96,0,1,.434,4)
        kit.quad(k,k+1,k+3,k+2)
      }
    }
  }
  return kit.finish()
}
export function tussock(){
  const m=new Leaves(),r=rng(874)
  for(let i=0;i<23;i++){
    const d=axis(r()*TAU)
    const p=d.clone().multiplyScalar(.23*r())
    p.y=-.047
    const s=.011+r()*.026
    const h=.076+.414*r()**2
    const a=m.pin(p,fanColors[0],.23,-1,0,0,3)
    m.pin(v3(p.x+d.z*s,p.y,p.z-d.x*s),fanColors[1],.49,1,0,0,3)
    const tip=p.clone().addScaledVector(d,.042+h*r())
    tip.y+=h
    m.pin(tip,fanColors[3+i%4],1.36,0,1,.361,3)
    m.tri(a,a+1,a+2)
  }
  return m.finish()
}

export const palmStart=49,palmEnd=61
const vertex=`
  uniform float clockTime;
  #ifdef PALM
    uniform vec4 coveContact;
    varying float reach;
  #endif
  attribute vec3 pigment;
  attribute vec4 leaf;
  varying vec3 wp,n,paint;
  varying vec3 detail;
  void main(){
    mat4 model=modelMatrix*instanceMatrix;
    #ifdef PALM
      reach=distance(model[3].xz,coveContact.xz);
    #endif
    wp=(model*vec4(position,1.)).xyz;
    float gust=sin(clockTime*1.19+wp.x*.366+wp.z*.181)+.53*sin(clockTime*2.64+wp.z*.633);
    float flutter=sin(3.317*wp.x+2.63*wp.z+clockTime*6.29);
    wp+=leaf.z*vec3(.165*gust,.033*flutter+.035*gust,.078*gust);
    n=normalize(mat3(model)*normal);
    detail=leaf.xyw;
    paint=pigment*instanceColor;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const fragment=`
  ${maritime}
  uniform sampler2D bark,barkNormal;
  #ifdef PALM
    varying float reach;
  #endif
  varying vec3 wp,n,paint,detail;
  void main(){
    #ifdef PALM
      // Both meshes occupy the same screen pixels in the transition band.
      float coverage=smoothstep(${palmStart}.,${palmEnd}.,reach);
      float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      #if PALM == 1
        if(dither<coverage)discard;
      #else
        if(dither>=coverage)discard;
      #endif
    #endif
    clearSight(wp);
    vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
    vec3 v=normalize(cameraPosition-wp);
    float night=nightAt(wp);
    vec3 l=normalize(mix(sun,moon,night));
    vec3 key=normalize(vec3(l.x,.541,l.z));
    vec3 base=paint;
    bool stem=detail.z<1.5,flower=detail.z>3.5&&detail.z<4.5;
    if(stem){
      vec2 uv=detail.xy*vec2(1.23,3.73);
      vec3 skin=texture2D(bark,uv).rgb;
      vec3 d=texture2D(barkNormal,uv).rgb*2.-1.;
      vec3 side=normalize(cross(normal,vec3(.0,1.,.0)));
      normal=normalize(normal+(side*d.x+vec3(.0,d.y,.0))*.719);
      base*=skin*3.11+.289;
      base*=.857+.146*sin(182.*detail.y+.61*detail.x);
    }else if(detail.z>2.5&&detail.z<3.5){
      float x=abs(detail.x);
      float line=sin(106.*detail.y-21.*x);
      base*=.784+.081*line+.367*exp(-26.*x);
      base+=vec3(.091,.073,.009)*smoothstep(.74,1.,detail.y);
    }
    float shade=shadeTree(wp,normal);
    float light=1.-.83*shade;
    float lambert=dot(normal,key);
    float scattered=pow(sat(dot(-v,l)),4.);
    float gloss=pow(sat(dot(normal,normalize(key+v))),23.);
    float skin=stem?0.:1.;
    float trans=skin*(.27+.673*scattered)*sat(-lambert);
    vec3 ambient=mix(vec3(.249,.292,.409),vec3(.581,.627,.806),.52+.48*normal.y);
    vec3 color=base*ambient*(1.-.22*shade);
    color+=base*vec3(1.933,1.36,.573)*light*sat(.196+.86*lambert);
    color+=base*vec3(2.57,1.82,.316)*light*trans;
    color+=vec3(1.22,.814,.381)*(gloss*.21+.032*scattered)*light*skin;
    float rim=pow(1.-sat(dot(normal,v)),3.);
    color+=vec3(.19,.138,.063)*rim*light*(.1+scattered);
    if(flower)color+=base*vec3(.813,.37,.18);
    vec3 dusk=color*vec3(.031,.127,.261)+base*vec3(.057,.184,.317);
    dusk+=rim*vec3(.027,.073,.146)*light+gloss*vec3(.037,.141,.246)*light;
    if(flower)dusk+=vec3(.143,.223,.356)*base;
    color=mix(color,dusk,night);
    // Grove silhouettes facing the light retain a cool lavender umbra.
    float silhouette=smoothstep(14.,48.,distance(cameraPosition,wp))*smoothstep(.43,.95,dot(l,-v));
    color*=mix(vec3(1.),mix(vec3(.396,.34,.47),vec3(.613,.296,.426),night),silhouette);
    gl_FragColor=vec4(coastLight(color,wp,night),1.);
    #include <colorspace_fragment>
  }
`
export const foliage=(uniforms:Record<string,T.IUniform>,tier=0)=>new T.ShaderMaterial({
  uniforms,defines:tier?{PALM:tier}:{},vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide
})
