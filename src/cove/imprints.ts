import * as T from 'three'
import { v3 } from '../world/graphics'
import type { SurfState } from '../levels/wave'
import { ankle } from '../hero/stride'
import type { Still } from '../tide/history'

const count=32
export class Footprints {
  private readonly scene=new T.Scene()
  private readonly camera=new T.Camera()
  private readonly target=new T.WebGLRenderTarget(768,768,{depthBuffer:false})
  private readonly spot=new T.Vector2()
  private readonly t={value:0}
  private readonly tiles=new Float32Array(count*4)
  private readonly steps=new T.InstancedBufferAttribute(this.tiles,4)
  private readonly color=new T.Color()
  private readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  private readonly joint=v3()
  private next=0
  private plant=0
  private last=-1
  private landing=false
  readonly uniforms={footChart:{value:this.target.texture},stepCenter:{value:this.spot}}
  constructor(){
    const g=new T.InstancedBufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
    g.setIndex([0,1,2,1,3,2])
    g.setAttribute('mark',this.steps);g.instanceCount=count
    const mat=new T.ShaderMaterial({
      depthTest:false,depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.MaxEquation,
      uniforms:{stepCenter:{value:this.spot},t:this.t},
      vertexShader:`
        attribute vec4 mark;
        uniform vec2 stepCenter;
        uniform float t;
        varying vec2 sole;
        varying float wet;
        void main(){
          float a=mark.z;
          vec2 xy=position.xy*vec2(.106,.181);
          sole=xy*vec2(sign(mark.w),1.);
          float age=t-abs(mark.w);
          wet=step(.01,abs(mark.w))*(1.-smoothstep(4.,9.4,age));
          vec2 p=mark.xy+mat2(cos(a),sin(a),-sin(a),cos(a))*xy;
          gl_Position=vec4((p-stepCenter)/5.47,0.,1.);
        }
      `,
      fragmentShader:`
        varying vec2 sole;
        varying float wet;
        float oval(vec2 center,vec2 size){
          return length((sole-center)/size);
        }
        void main(){
          float d=oval(vec2(.006,.082),vec2(.041,.066));
          d=min(d,oval(vec2(.013,.011),vec2(.029,.076)));
          d=min(d,oval(vec2(.0,-.055),vec2(.052,.061)));
          for(int i=0;i<5;i++){
            float x=float(i);
            d=min(d,oval(vec2(-.041+.021*x,-.134+.00193*x*x),vec2(.014,.023)*(1.-.101*x)));
          }
          float hollow=1.-smoothstep(.459,1.21,d);
          float rim=exp(-13.*(d-1.176)*(d-1.176));
          gl_FragColor=wet*vec4(hollow,rim,0.,1.);
        }
      `
    })
    this.mesh=new T.Mesh(g,mat)
    this.mesh.frustumCulled=false;this.scene.add(this.mesh)
  }
  step(a:SurfState){
    if(a.time<this.last||this.last===-1){
      this.tiles.fill(0);this.next=this.plant=0;this.landing=false
    }
    this.last=a.time
    const step=Math.floor(a.stride/Math.PI)
    const go=a.land>.64&&a.air<.18
    if(go&&((step!==this.plant&&a.pace>.29)||!this.landing)){
      const dir=a.speed<0?-1:1
      const side=step%2===0?-dir:dir
      ankle(a,side,this.joint)
      const x=this.joint.x,z=this.joint.z-.064
      const u=Math.sin(a.yaw),v=Math.cos(a.yaw)
      this.steps.setXYZW(this.next++%count,a.x+v*x-u*z,a.z+u*x+v*z,a.yaw+side*.107,side*a.time)
    }
    this.plant=step;this.landing=go
  }
  remember(frame:Still){frame.feet.set(this.tiles)}
  restore(frame:Still){this.tiles.set(frame.feet)}
  draw(r:T.WebGLRenderer,a:SurfState){
    if(!a.free||a.shore<-14)return
    this.t.value=a.time
    this.spot.set(Math.round(a.x),Math.round(a.z))
    this.steps.needsUpdate=true
    const before=r.getRenderTarget(),alpha=r.getClearAlpha()
    r.getClearColor(this.color)
    r.setClearColor(0,0);r.setRenderTarget(this.target)
    r.render(this.scene,this.camera)
    r.setRenderTarget(before);r.setClearColor(this.color,alpha)
  }
  dispose(){this.mesh.geometry.dispose();this.mesh.material.dispose();this.target.dispose()}
}

