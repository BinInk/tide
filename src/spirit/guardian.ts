import * as T from 'three'
import type { SurfState } from '../levels/wave'
import type { TideSky } from '../tide/sky'
import { group } from '../world/graphics'
import { mix } from '../core/math'
import { Filament } from './filament'
import { Breath } from './breath'
import { guardian } from './form'
import { spiritFragment, spiritVertex } from './skin'

export class Guardian {
  readonly root:T.Group
  readonly glide=new T.Vector4()
  readonly billow=new T.Vector4()
  readonly breath:Breath
  private readonly light:Filament
  constructor(scene:T.Scene,private sky:TideSky,foam:T.Texture){
    const root=this.root=group(scene)
    const uniforms={...sky.uniforms,glide:{value:this.glide},billow:{value:this.billow}}
    const mesh=new T.Mesh(guardian(),new T.ShaderMaterial({
      uniforms,transparent:true,side:T.DoubleSide,forceSinglePass:true,
      vertexShader:spiritVertex,fragmentShader:spiritFragment
    }))
    // Fix the closest surface before blending the translucent skin.
    // Interleaving depth writes and alpha blending let fragments from
    // overlapping fins accumulate in different orders on tiled GPUs.
    const shell=new T.Mesh(mesh.geometry,new T.ShaderMaterial({
      uniforms,transparent:true,side:T.DoubleSide,forceSinglePass:true,
      vertexShader:spiritVertex,fragmentShader:'void main(){gl_FragColor=vec4(0.);}',
      colorWrite:false,depthWrite:true,blending:T.NoBlending
    }))
    shell.renderOrder=1
    shell.frustumCulled=false
    root.add(shell)
    mesh.material.depthWrite=false
    mesh.renderOrder=2
    mesh.frustumCulled=false
    // The water sampler expects a premultiplied silhouette. Resolve the
    // closest skin surface once instead of stacking transparent backfaces
    // in the low-resolution mirror.
    const image=new T.Mesh(mesh.geometry,new T.ShaderMaterial({
      uniforms,defines:{SPIRIT_MIRROR:1},side:T.DoubleSide,blending:T.NoBlending,
      vertexShader:spiritVertex,fragmentShader:spiritFragment
    }))
    image.frustumCulled=false
    image.layers.set(1)
    root.add(image)
    this.light=new Filament(scene)
    this.breath=new Breath(root,{...uniforms,foamMap:{value:foam}})
    root.add(mesh)
    root.visible=false
  }
  show(a:SurfState){
    this.light.show(a)
    this.root.visible=a.spirit>.001
    const {nose,beastWake}=this.sky.uniforms
    nose.value.set(a.beastX,a.beastY,a.beastZ,a.spirit*(1-a.mist))
    if(!this.root.visible)return
    this.breath.show(a)
    beastWake.value.set(Math.sin(a.beastYaw),-Math.cos(a.beastYaw),a.flight,a.charge)
    this.root.position.set(a.beastX,a.beastY,a.beastZ)
    this.root.rotation.set(a.beastTilt,-a.beastYaw,a.beastRoll,'YXZ')
    this.root.scale.setScalar(mix(1,.522,a.mist))
    this.glide.set(a.time,a.flight,a.beastTail,a.charge)
    this.billow.set(a.mist,a.spirit,a.threat,a.resolve)
  }
}
