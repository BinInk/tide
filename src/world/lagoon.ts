import * as T from 'three'
import { openSight } from '../cove/atmosphere'
import { fleet, mooring, type Boat } from '../cove/boats'
import { sampleSea, fromOffshore } from '../cove/water'
import { v3 } from './graphics'
import { Birds } from './wildlife'
import type { SurfState } from '../levels/wave'
import { outrigger } from '../tide/outrigger'
import { duskGLSL, type TideSky } from '../tide/sky'

const {sin,cos}=Math
const sailVertex=`
  uniform float clockTime;
  varying vec3 nWorld,wp,pigment;
  varying float leaf;
  void main(){
    vec3 p=position;
    float t=clockTime;
    float fabric=smoothstep(.742,4.73,p.y);
    p.x+=fabric*(.064*sin(t*2.4+p.y*1.19-p.z)+.029*sin(t*7.-p.z*4.9));
    leaf=smoothstep(.75,1.31,p.y);
    wp=(modelMatrix*vec4(p,1.)).xyz;
    nWorld=mat3(modelMatrix)*normal;
    pigment=color;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const sailFragment=`
  ${duskGLSL}
  ${openSight}
  uniform vec4 contact;
  varying vec3 nWorld,wp,pigment;
  varying float leaf;
  void main(){
    vec3 n=normalize(nWorld)*(gl_FrontFacing?1.:-1.);
    vec3 delta=wp-cameraPosition;
    float dist=length(delta);
    vec3 v=delta/dist;
    float night=nightAt(wp);
    vec3 dir=mix(sun,moon,night);
    float lit=dot(n,dir);
    float up=sat(.57+.43*n.y);
    float sunward=sat(dot(dir,v));
    float scatter=pow(sunward,8.);
    float light=sat(.21+.76*lit)+leaf*max(0.,-lit)*.37;
    if(dist<10.)openView(wp,contact.xyz);
    light+=leaf*.23*scatter;
    float backlight=leaf*.191;
    float hazeSmooth=smoothstep(68.,143.,dist);
    vec3 ambient=mix(vec3(.13,.22,.335),vec3(.361,.314,.414),up);
    vec3 color=pigment*(ambient+light*vec3(2.19,1.27,.567));
    color+=vec3(1.,.47,.141)*scatter*backlight;
    color=mix(color,color*vec3(.033,.123,.242)+pigment*vec3(.056,.126,.258)*up,night);
    color*=mix(.43,1.,smoothstep(-.158,.433,wp.y));
    vec3 mist=twilightAt(normalize(vec3(v.x,.022,v.z)),night);
    float haze=1.-exp(-dist*(.00336+.00231*scatter));
    color=mix(color,mist,haze*.847);
    color=mix(color,twilightAt(normalize(vec3(v.x,max(.003,v.y),v.z)),night),hazeSmooth);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`

export class Lagoon {
  private boats:{g:T.Group,b:Boat}[]=[]
  private birds:Birds
  private readonly reflection=new T.WebGLRenderTarget(1,1,{depthBuffer:true})
  private readonly camera=new T.PerspectiveCamera()
  private readonly look=v3()
  private readonly color=new T.Color()
  private readonly project=new T.Matrix4()
  private readonly craft=Array.from({length:3},()=>new T.Vector4())
  readonly uniforms={
    horizonMirror:{value:this.reflection.texture},mirrorClip:{value:this.project},
    outriggers:{value:this.craft}
  }
  constructor(private scene:T.Scene,sky:TideSky) {
    const sail=new T.ShaderMaterial({
      vertexColors:true,side:T.DoubleSide,vertexShader:sailVertex,
      fragmentShader:sailFragment,uniforms:sky.uniforms
    })
    this.birds=new Birds(scene,4,true)
    for(const b of fleet){
      const g=outrigger(scene,sail,b.tint)
      this.boats.push({g,b})
    }
    this.camera.layers.set(1)
  }
  animate(a:SurfState){
    const t=a.time
    let i=0
    for(const {g,b} of this.boats){
      const {x,z,yaw}=mooring(b,t,a.x,a.s)
      g.visible=Math.hypot(x-a.x,z-a.z)<157
      if(!g.visible)continue
      const h=(u:number,v:number)=>sampleSea(fromOffshore(x+cos(yaw)*u+sin(yaw)*v),-z+sin(yaw)*u-cos(yaw)*v,a).y
      const fore=h(0,-2.13),aft=h(0,2.13),left=h(-1.14,0),right=h(1.14,0)
      const y=(fore+aft+left+right+2*h(0,0))/6+.037
      const bank=.095*cos(t*1.355+b.s)-.089+Math.atan((right-left)/2.28)*.557
      const rock=.036*sin(t*1.7+b.s)+Math.atan((fore-aft)/4.26)*.807
      g.position.set(x,y,z)
      g.rotation.set(rock,yaw,bank,'YXZ')
      if(i<3)this.craft[i++].set(x,z,sin(yaw),cos(yaw))
    }
    for(;i<3;i++)this.craft[i].set(1e7,1e7,1,0)
    this.birds.fly(t,-15+12.4*cos(t*.31),3.5+1.78*sin(.64*t),-a.s-25-15*sin(.25*t),-.48*sin(t*.31),.74)
  }
  // Only the nearby islands and craft are reflected here. The distant sky can
  // instead be sampled directly along each reflected water normal.
  mirror(r:T.WebGLRenderer,eye:T.PerspectiveCamera){
    const w=Math.max(2,Math.min(1056,Math.floor(r.domElement.width*.41)))
    this.reflection.setSize(w,Math.max(2,Math.round(w/eye.aspect)))
    const c=this.camera
    c.projectionMatrix.copy(eye.projectionMatrix)
    c.position.copy(eye.position);c.position.y*=-1
    c.up.set(0,1,0).applyQuaternion(eye.quaternion)
    c.up.y*=-1
    this.look.set(0,0,-1).applyQuaternion(eye.quaternion)
    this.look.y*=-1
    c.lookAt(this.look.add(c.position))
    c.updateMatrixWorld()
    this.project.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)
    const initial=r.getRenderTarget(),alpha=r.getClearAlpha()
    r.getClearColor(this.color)
    r.setRenderTarget(this.reflection)
    r.setClearColor(0,0)
    r.render(this.scene,c)
    r.setClearColor(this.color,alpha)
    r.setRenderTarget(initial)
  }
  dispose(){this.reflection.dispose()}
}
