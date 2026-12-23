import * as T from 'three'
import { rng } from '../core/math'
import type { SurfState } from '../levels/wave'
import { duskGLSL, type TideSky } from '../tide/sky'
import type { Node } from '../world/graphics'
import { surfFrame } from './mount'

// Little suspended drops in the salt mist. Wrap a stable, world-aligned
// cloud around the camera. Streak length and direction come from relative
// velocity projected into the image, including through a full inversion.
const vertexShader=`
  uniform vec3 velocity;
  uniform vec2 gust;
  uniform float clockTime,shutter;
  attribute vec4 drift;
  varying vec4 fleck;
  varying vec3 p;
  void main(){
    vec3 wind=clockTime*vec3(.38+.29*drift.w,-.47*drift.w,.091);
    vec3 d=mod(drift.xyz*16.+wind-cameraPosition+8.,16.)-8.;
    vec3 eye=mat3(viewMatrix)*d;
    if(eye.z>-.48||dot(d,d)>62.){gl_Position=vec4(3.,3.,3.,1.);return;}
    vec2 offset=eye.xy/eye.z;
    vec3 speed=mat3(viewMatrix)*velocity;
    vec2 v=speed.xy-offset*speed.z;
    float h=length(v);
    vec2 dir=v/max(h,.001);
    p=d+cameraPosition;
    float width=(.0035+.029*pow(drift.w,6.))*mix(.47,1.,smoothstep(.55,2.1,-eye.z));
    float shutterTime=shutter*(.0028+.0063*drift.y);
    float reach=width+min(.216,shutterTime*h);
    float light=1.-smoothstep(3.89,7.81,length(d));
    light*=smoothstep(.56,1.32,-eye.z);
    vec2 edge=offset*vec2(projectionMatrix[0].x,projectionMatrix[1].y);
    float cover=smoothstep(.446,1.016,length(edge));
    light*=cover*(.36*gust.x+.79*gust.y)*(.26+.74*drift.w);
    fleck=vec4(position.xy,light,drift.y);
    eye.xy+=dir*(position.x*reach)+vec2(-dir.y,dir.x)*(position.y*width);
    gl_Position=projectionMatrix*vec4(eye,1.);
  }
`
const fragmentShader=`
  ${duskGLSL}
  uniform vec2 gust;
  varying vec4 fleck;
  varying vec3 p;
  void main(){
    float h=dot(fleck.xy,fleck.xy);
    if(h>=1.)discard;
    float n=nightAt(p);
    vec3 glint=mix(vec3(1.32,1.621,1.931),vec3(.083,.759,1.619),n);
    glint=mix(glint,vec3(2.36,1.428,.52),gust.y*smoothstep(.39,.64,fleck.w));
    gl_FragColor=vec4(glint,(1.-smoothstep(0.,1.,h))*fleck.z);
    #include <colorspace_fragment>
  }
`
export class Spindrift{
  private readonly mesh
  private readonly velocity=new T.Vector3()
  private readonly energy=new T.Vector2()
  private readonly frame=new T.Quaternion()
  private readonly shutter={value:1}
  constructor(parent:Node,sky:TideSky){
    const r=rng(18383),g=new T.InstancedBufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    g.setIndex([0,1,2,0,2,3])
    g.instanceCount=1471
    g.setAttribute('drift',new T.InstancedBufferAttribute(Float32Array.from({length:g.instanceCount*4},r),4))
    const uniforms={...sky.uniforms,velocity:{value:this.velocity},gust:{value:this.energy},shutter:this.shutter}
    this.mesh=new T.Mesh(g,new T.ShaderMaterial({
      uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false
    }))
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=10
    parent.add(this.mesh)
  }
  show(a:SurfState,freeze:boolean,focus:number){
    this.mesh.visible=a.wind+a.kick>.004
    if(!this.mesh.visible)return
    this.shutter.value=freeze?0:1-focus*.953
    this.energy.set(a.wind,a.kick).multiplyScalar(freeze?.39:1-.51*focus)
    const c=Math.cos(a.pitch)
    this.velocity.set(c*Math.sin(a.yaw),Math.sin(a.pitch),-c*Math.cos(a.yaw))
    surfFrame(a,this.frame)
    this.velocity.applyQuaternion(this.frame).multiplyScalar(a.speed)
  }
}
