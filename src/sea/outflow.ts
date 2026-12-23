import { smooth } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'
import { field, localX, localZ } from './sets.ts'

const {abs,max,min,cos,sin}=Math

// Resolve a displacement in the moving frame of the crest. There is no
// reversing the peel by holding the throttle through the first splash.
// A head-on approach loses upstream travel and runs out across the open
// face. A transverse approach can still cross the back of the swell.
export function deflect(a:SurfState,dx:number,dz:number,dt:number){
  if(a.ocean<=0||a.reefBand<.5||a.whitewater||a.land||abs(a.speed)<.07)return
  const sign=Math.sign(a.speed)
  const x=sign*sin(a.keel),z=-sign*cos(a.keel)
  for(const w of field(a.ocean,a.seaTime)){
    if(w.amplitude<.52||w.breakage>.78)continue
    const against=-(x*w.dx+z*w.dz)
    const under=a.hollow===w.id
    if(against<=(under?0:.353))continue
    const rx=localX(a.x-w.x)
    if(abs(rx)>113)continue
    const rz=localZ(a.z-w.z)
    if(abs(rz)>113)continue
    const d=rx*w.dx+rz*w.dz,u=d-w.span
    if(d< -11||u>11.27)continue
    const v=(rz*w.dx-rx*w.dz)*w.side
    // The current is strongest at the curl. A rail actually struck
    // by the bore stays in the outgoing foam fan, which spreads wider.
    // A completed ride stays on the lower sheet for a short distance.
    // That choice of height never disables current if the board backs in.
    const fan=a.washed===w.id||under
    const outer=fan?27.6:w.radius+7.1
    if(abs(v)>outer)continue
    const loss=-47+(w.span+42)*w.breakage*(1.48-.48*w.breakage)
    const fed=smooth(-11,4,d)*smooth(11.27,7.21,u)*smooth(outer,fan?13.68:w.radius+.8,abs(v))
    // A high enough jump can clear the crest. A low hop into the
    // falling sheet still encounters the same downstream force.
    const cap=w.radius*w.amplitude*2
    const water=a.height<.04?1:smooth(cap+.84,cap-.81,a.y)
    const opposition=under?smooth(0,.283,against):smooth(.353,.802,against)
    const force=fed*opposition*smooth(.52,.941,a.reefBand*w.amplitude)*
      smooth(loss-15,loss+14,d)*water*smooth(.07,.91,abs(a.speed))
    if(force<=0)continue
    const approach=dx*w.dx+dz*w.dz
    const denied=max(0,dt*w.along-approach)*force
    // Move along the spilling water even after the initial impulse
    // has decayed. Leave the steering axis and the camera heading alone.
    const pressure=denied*.981+dt*force*3.68
    const side=w.side*(fan?-1:2*smooth(-.23*w.radius,.63*w.radius,v)-1)
    const cross=side*min(dt*24,pressure)
    return {dx:dx+w.dx*denied-w.dz*cross,dz:dz+w.dz*denied+w.dx*cross}
  }
}
