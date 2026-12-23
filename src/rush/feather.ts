import * as T from 'three'
import { gifts, type Gift } from '../sea/gold'
import { chartU } from './field'
import { sampleSea } from '../cove/water'
import { rng, TAU } from '../core/math'
import type { SurfState } from '../levels/wave'
import type { Node } from '../world/graphics'
import { duskGLSL, type TideSky } from '../tide/sky'

// Two little flying-fish fins hold an amber drop between them. All six
// vanes have a convex upper surface, a keel, and a fine trailing edge.
function jewel(){
  const p:number[]=[],tag:number[]=[],ids:number[]=[]
  for(const side of [-1,1])for(let i=0;i<3;i++){
    const start=p.length/3
    for(let j=0;j<=22;j++){
      const t=j/22
      const reach=.141+.037*i+t*(1.04-.17*i)
      const y=.113-.15*i+.19*t+.118*t*t+.123*Math.sin(Math.PI*t)+(.263-.146*i)*t**4
      const chord=(.058+.040*Math.sin(t**.65*Math.PI))*(1-t**3)*(1-i*.068)
      for(let k=0;k<=8;k++){
        const a=k/8*TAU
        const v=Math.cos(a)
        p.push(side*(reach-.06*v*t),y+chord*v,.098-.173*t+.349*t*t+.57*chord*Math.sin(a)-i*.061)
        tag.push(t,v,i,side)
        if(k<8&&j<22){
          const l=start+j*9+k
          ids.push(l,l+1,l+9,l+9,l+1,l+10)
        }
      }
    }
  }
  const start=p.length/3
  for(const [y,r] of [[-.51,0],[-.059,.219],[.059,.212],[.394,0]]){
    for(let k=0;k<8;k++){
      const a=TAU*k/8+Math.PI/8
      p.push(Math.cos(a)*r,y,Math.sin(a)*r*.89+.129)
      tag.push(y,0,3,0)
    }
  }
  for(let i=0;i<3;i++)for(let k=0;k<8;k++){
    const l=start+i*8+k,m=start+i*8+(k+1)%8
    ids.push(l,m,l+8,m,m+8,l+8)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('fin',new T.Float32BufferAttribute(tag,4))
  g.setIndex(ids)
  g.computeVertexNormals()
  return g
}
const startGLSL=`
  uniform vec3 dropAt;
  uniform vec4 flight;
  uniform float clockTime;
  vec3 place(vec3 p){
    p.xz=mat2(flight.x,flight.y,-flight.y,flight.x)*p.xz;
    return dropAt+p;
  }
`
const finVertex=`
  ${startGLSL}
  attribute vec4 fin;
  varying vec4 vane;
  varying vec3 norm,point;
  void main(){
    vec3 p=position;
    float spin=sin(clockTime*2.84)*.14;
    if(fin.z<2.5){
      p.y+=fin.x*fin.x*(.171*sin(clockTime*4.56-.79*fin.x-.35*fin.z)+.74*flight.w);
      p.x+=fin.w*flight.w*.731;
    }else spin=clockTime*1.24;
    mat2 rotate=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
    p.xz=rotate*p.xz;
    vec3 n=normal;
    n.xz=rotate*n.xz;
    norm=place(n)-dropAt;
    // Break the vane into glints before the lens would pass through
    // its solid core, including a miss or a first-person approach.
    float depth=-(viewMatrix*vec4(dropAt,1.)).z;
    float nearLens=smoothstep(.61,5.39,depth);
    point=place(p*flight.z*nearLens);
    vane=fin;
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
  }
`
const finFragment=`
  ${duskGLSL}
  varying vec4 vane;
  varying vec3 norm,point;
  uniform vec4 flight;
  void main(){
    bool stone=vane.z>2.5;
    vec3 V=normalize(cameraPosition-point);
    vec3 N=stone?normalize(cross(dFdx(point),dFdy(point))):normalize(norm);
    if(dot(N,V)<0.)N=-N;
    vec3 R=reflect(-V,N);
    float n=nightAt(point);
    float t=vane.x;
    float slit=1.-smoothstep(.044,.152,abs(vane.y-.22));
    float crest=pow(1.-sat(dot(N,V)),2.);
    float glint=pow(sat(dot(mix(sun,moon,n),R)),14.);
    float bright=smoothstep(.24,.68,.441+.46*R.y+.21*sin(R.x*12.));
    float flicker=pow(sat(.53+.47*sin(clockTime*3.621-t*5.17-vane.z*.843)),9.);
    vec3 gold=vec3(1.392,.323,.023);
    vec3 silver=vec3(3.14,2.026,.792);
    float line=stone?1.-smoothstep(.013,.132,abs(t)):slit+.257*t;
    float vein=min(1.,.27*bright+.774*line+.293*flicker+.56*crest+.638*glint);
    vec3 col=mix(gold*(.467+.77*bright),silver,vein);
    col+=stone?vec3(1.2,.437,.089)*(.59+.66*flicker):vec3(.117,.022,.0);
    col*=mix(1.,.697,n);
    float clear=smoothstep(.92,5.46,-(viewMatrix*vec4(point,1.)).z);
    float alpha=flight.z*flight.z*clear;
    if(alpha<.003)discard;
    gl_FragColor=vec4(col,alpha);
    #include <colorspace_fragment>
  }
`

function sparks(){
  const g=new T.InstancedBufferGeometry()
  const r=rng(7101)
  const n=264
  g.instanceCount=n
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  g.setAttribute('flake',new T.InstancedBufferAttribute(Float32Array.from({length:n*4},r),4))
  g.setIndex([0,1,2,0,2,3])
  return g
}
const grainVertex=`
  ${startGLSL}
  attribute vec4 flake;
  varying vec4 fleck;
  varying vec3 location;
  void main(){
    float q=flight.w,t=clockTime;
    float f=fract(flake.y+t*(.346+.66*flake.x));
    float side=step(.5,flake.y)*2.-1.;
    float v=6.28319*flake.w+2.3*t;
    vec3 p;
    float alpha=flight.z;
    float size;
    float corona=0.;
    if(gl_InstanceID==0){
      p=vec3(0.,0.,.019);
      size=1.92+.12*sin(t*4.28);
      corona=1.;
      alpha*=.239;
    }else if(gl_InstanceID<84){
      float h=2.61*f-1.19;
      float radius=1.4*(1.-.49*h*h)*(.36+.68*flake.z);
      p=vec3(sin(v)*radius,h,cos(v)*radius);
      size=.036+.143*pow(flake.z,4.);
      alpha*=sin(3.14159*f)*(.73+.47*sin(7.*t+v));
    }else if(gl_InstanceID<174){
      // Two thin helices ripple up from the tip of the scattered light.
      float u=fract(flake.x+.18*t);
      float a=3.84*u-.26;
      float r=.72+.69*u+flake.z*.081;
      p=vec3(side*r*sin(a),-1.11+1.87*u+.10*sin(2.32*t+u*9.)+.057*flake.w,r*cos(a));
      size=.011+.039*flake.z;
      alpha*=.67*sin(3.14159*u);
    }else{
      float f=1.-pow(1.-q,2.);
      float a=flake.x*6.28319;
      float r=.22+f*(1.46+4.18*flake.z);
      p=vec3(r*cos(a),r*sin(a)*.64-q*q*1.74,(-6.37+flake.w*10.1)*f);
      size=(.044+.189*flake.y*flake.y)*(.43+f);
      alpha=(1.-smoothstep(.1,1.,q))*smoothstep(.0,.036,q)*(.48+.43*flake.z);
    }
    location=place(p);
    vec4 eye=viewMatrix*vec4(location,1.);
    float clear=smoothstep(.49,mix(2.34,5.41,corona),-eye.z);
    alpha*=clear;
    size*=mix(.21,1.,clear);
    eye.xy+=size*position.xy;
    fleck=vec4(position.xy,alpha,corona);
    if(alpha<.001){gl_Position=vec4(3.,3.,3.,1.);return;}
    gl_Position=projectionMatrix*eye;
  }
`
const grainFragment=`
  ${duskGLSL}
  varying vec4 fleck;
  varying vec3 location;
  void main(){
    vec2 q=abs(fleck.xy);
    float d=dot(q,q);
    if(d>1.)discard;
    float glow=sq(1.-sqrt(d))*exp(-3.5*d);
    float spokes=max(0.,1.-sqrt(q.x)-sqrt(q.y));
    float light=glow*(.208+1.22*fleck.w)+sq(spokes)*8.*(1.-fleck.w);
    vec3 col=mix(vec3(2.22,.781,.096),vec3(4.36,3.16,.991),spokes);
    gl_FragColor=vec4(col*(1.-.43*nightAt(location)),light*fleck.z);
    #include <colorspace_fragment>
  }
`

class Feather{
  private readonly pin
  private readonly gold
  private readonly at=new T.Vector3()
  private readonly phase=new T.Vector4()
  constructor(parent:Node,sky:TideSky,body:T.BufferGeometry,mist:T.InstancedBufferGeometry){
    const uniforms={...sky.uniforms,flight:{value:this.phase},dropAt:{value:this.at}}
    this.pin=new T.Mesh(body,new T.ShaderMaterial({
      uniforms,vertexShader:finVertex,fragmentShader:finFragment,side:T.DoubleSide,transparent:true,forceSinglePass:true
    }))
    this.gold=new T.Mesh(mist,new T.ShaderMaterial({
      uniforms,vertexShader:grainVertex,fragmentShader:grainFragment,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending
    }))
    this.pin.frustumCulled=this.gold.frustumCulled=false
    this.pin.renderOrder=4
    this.gold.renderOrder=8
    parent.add(this.pin,this.gold)
  }
  hide(){this.pin.visible=this.gold.visible=false}
  small(a:SurfState,p:Gift){
    this.pin.visible=this.gold.visible=true
    const y=sampleSea(chartU(p.x),-p.z,a).y
    this.at.set(p.x,y+1.144+.091*Math.sin(a.time*3.14),p.z)
    this.phase.set(Math.cos(p.yaw),Math.sin(p.yaw),p.fade,0)
  }
  show(a:SurfState){
    this.pin.visible=a.feather>.002
    this.gold.visible=this.pin.visible||a.featherHit>.001
    if(!this.gold.visible)return
    this.at.set(a.featherX,a.featherY+1.144+.091*Math.sin(a.time*3.14),a.featherZ)
    this.phase.set(Math.cos(a.featherYaw),Math.sin(a.featherYaw),a.feather,a.featherHit?1-a.featherHit:0)
  }
}

export class WindFeather{
  private readonly spray:Feather[]
  constructor(parent:Node,sky:TideSky){
    const body=jewel(),mist=sparks()
    this.spray=Array.from({length:7},()=>new Feather(parent,sky,body,mist))
  }
  show(a:SurfState){
    this.spray[0].show(a)
    let i=1
    if(a.ocean>0)for(const p of gifts(a)){
      if(p.id===a.giftId)continue
      this.spray[i++].small(a,p)
      if(i===this.spray.length)break
    }
    for(;i<this.spray.length;i++)this.spray[i].hide()
  }
}
