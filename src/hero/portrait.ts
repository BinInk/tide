import { look } from './look'
import * as T from 'three'
import { smooth } from '../core/math'
import type { SurfState } from '../levels/wave'
import type { TideSky } from '../tide/sky'
import { group } from '../world/graphics'
import { faceMesh, sculptVertex, sculptFragment } from './sculpt'
import { Tresses } from './tresses'

export class Portrait {
  private readonly features=new T.Vector4()
  private readonly model:T.Group
  private readonly attention=new T.Vector4()
  private readonly mood=new T.Vector4()
  private readonly gaze=new T.Vector2()
  private readonly barrel={value:0}
  private readonly hair:Tresses
  constructor(parent:T.Group,sky:TideSky){
    const g=this.model=group(parent)
    g.scale.setScalar(.001)
    // Both characters share one continuous skin and moving eyelid
    // topology. Their facial proportions change with the bind shape.
    const material=new T.ShaderMaterial({
      vertexShader:sculptVertex,fragmentShader:sculptFragment,side:T.DoubleSide,
      uniforms:{...sky.uniforms,attention:{value:this.attention},features:{value:this.features},
        mood:{value:this.mood},gaze:{value:this.gaze},barrel:this.barrel}
    })
    g.add(new T.Mesh(faceMesh(),material))
    this.hair=new Tresses(g,sky)
  }
  pose(a:SurfState,torso:T.Quaternion){
    this.features.set(look.face,(look.cheek-50)*.00165,1-(look.eyes-50)*.0025,look.hair===1?1:.49)
    this.model.scale.setScalar(look.face?.000901:.000916)
    const t=a.time,rest=a.land*(1-a.pace)*(1-a.air)
    // Saccades have a fast acquisition and a held fixation. Use simulation
    // time so scrubbing a replay produces the same gaze and eyelid motion.
    const u=(t+.14*Math.sin(2.06*t))%8.31
    const dart=smooth(.79,.9,u)-smooth(1.39,1.51,u)
    const aside=smooth(4.5,4.603,u)-smooth(5.46,5.58,u)
    const pout=rest*smooth(6.11,6.59,u)*smooth(7.55,7.03,u)
    const blink=(p:number)=>smooth(-.094,-.007,p)*smooth(.141,.023,p)
    const shut=Math.max(blink(u-1.51),blink(u-5.54),.86*blink(u-5.859))
    const squint=.045+.165*a.curl+.149*a.impact+.084*Math.abs(a.lean)+.064*rest*aside
    this.attention.set(rest,pout,dart-aside,.5+.5*Math.sin(t*1.58))
    const worry=(a.outcome?.05:a.threat)*.81
    const smile=.556+.164*a.kick+.141*a.celebrate+.283*a.air+.072*Math.sin(a.time*2.61)-.131*a.curl-.491*worry+.251*Math.max(a.outcome,0)+.112*a.lookBack
    const breath=.356*worry+.187*a.pace+.732*smooth(.18,.919,a.air)+.248*smooth(.57,.9,a.power)*(.5+.48*Math.cos(a.time*2.38))+.41*Math.max(a.outcome,0)+.17*a.lookBack
    const grin=.77*smile+rest*(.135*Math.sin(2.06*t)+.163*aside)-.63*pout
    this.mood.set(squint+(1-squint)*shut,grin+(look.face?.068:.137),
      breath*(look.face?.918:1.04)+rest*(look.face?.32:.429)*smooth(.42,.667,grin),
      .26*Math.sin(t*1.936)+.71*a.air+.512*worry+.33*dart+.41*aside)
    this.gaze.set(3.02*a.steer+.74*a.lean+2.8*dart-2.16*aside+.172*Math.sin(t*6.4)-1.16*a.trick,
      .17-.93*dart+.77*aside-.72*a.curl-1.45*a.air+1.2*a.trick)
    this.barrel.value=a.curl
    this.hair.pose(a,torso)
  }
}
