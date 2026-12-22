import * as T from 'three'
import { v3 } from '../world/graphics'
import type { SurfState } from '../levels/wave'
import { smooth } from '../core/math'

const size=2048
export const canopyShade=`
  uniform highp sampler2DShadow canopyDepth;
  uniform mat4 canopyClip;
  uniform float canopyPower;
  float shadeTree(vec3 p,vec3 n){
    if(canopyPower<.001)return 0.;
    vec3 q=(canopyClip*vec4(p+n*.026,1.)).xyz*.5+.5;
    float dist=max(abs(q.x-.5),abs(q.y-.5));
    if(dist>.5||q.z<.01||q.z>.99)return 0.;
    q.z-=.000195;
    vec3 a=vec3(.000651,.00026,0.);
    vec3 b=vec3(-a.y,a.x,0.);
    float light=2.*texture(canopyDepth,q)+texture(canopyDepth,q+a)+texture(canopyDepth,q-a)
      +texture(canopyDepth,q+b)+texture(canopyDepth,q-b);
    return canopyPower*(1.-smoothstep(.35,.5,dist))*(1.-light/6.);
  }
`

// A second, wider light frustum captures the trees and stone arches. It is
// quantised in light space so low grazing sunlight stays stable on the sand.
export class Canopy {
  private primed=false
  private readonly depth=new T.DepthTexture(size,size,T.UnsignedIntType)
  private readonly mat=new T.Matrix4()
  private readonly weight={value:0}
  private readonly target:T.WebGLRenderTarget
  private readonly view=new T.OrthographicCamera(-26,26,26,-26,.8,145)
  private readonly dir=v3()
  private readonly right=v3()
  private readonly up=v3()
  private readonly targetPoint=v3()
  private readonly occluder=new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false})
  readonly uniforms={canopyDepth:{value:this.depth},canopyClip:{value:this.mat},canopyPower:this.weight}
  constructor(){
    this.depth.compareFunction=T.LessEqualCompare
    this.depth.magFilter=this.depth.minFilter=T.LinearFilter
    this.target=new T.WebGLRenderTarget(size,size,{depthTexture:this.depth,depthBuffer:true})
    this.view.layers.set(2)
  }
  draw(r:T.WebGLRenderer,scene:T.Scene,a:SurfState,sun:T.Vector3,quality:string){
    const amount=this.weight.value=a.free?smooth(-39,-14,a.shore)*(quality==='low'?.59:1):0
    if(amount<=.001&&this.primed)return
    this.primed=true
    const c=this.view,step=52/size
    const d=this.dir.copy(sun)
    d.y=Math.max(d.y,.541)
    d.normalize()
    const right=this.right.set(d.z,0,-d.x).normalize()
    const up=this.up.crossVectors(d,right)
    const p=this.targetPoint.set(a.x,a.ground,a.z)
    const u=p.dot(right),v=p.dot(up)
    p.addScaledVector(right,Math.round(u/step)*step-u).addScaledVector(up,Math.round(v/step)*step-v)
    c.position.copy(p).addScaledVector(d,72)
    c.lookAt(p);c.updateMatrixWorld()
    this.mat.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)
    const initial=r.getRenderTarget(),original=scene.overrideMaterial
    r.setRenderTarget(this.target)
    scene.overrideMaterial=this.occluder
    r.render(scene,c)
    scene.overrideMaterial=original
    r.setRenderTarget(initial)
  }
  dispose(){this.target.dispose();this.occluder.dispose()}
}
