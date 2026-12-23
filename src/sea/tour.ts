import { canPop } from '../rush/lip.ts'
import { clamp, smooth } from '../core/math.ts'
import { bearing, turnGap } from '../cove/pursuit.ts'
import { releaseBearing } from '../cove/navigation.ts'
import { beach, centerX, centerZ, closest } from '../cove/shore.ts'
import type { SurfState } from '../levels/wave.ts'
import { optionsFor, refreshMark, steerTo, type Mark } from './forecast.ts'

const {abs,min,max,sin,cos,hypot}=Math

// A sightseer uses the same forecast and controls as the person at the
// keyboard. Taking over simply stops the next command. There is no
// special wave generator, pose track, teleport or camera reset.
export class SeaTour {
  private mark?:Mark
  private avoid=0
  private ceiling=0
  private retry=0
  private skip=0
  private coast(a:SurfState){
    const yaw=releaseBearing(a),x=a.x,z=a.z
    const span=clamp(a.speed*1.59,24,63)
    const along=(turn:number,d:number)=>beach(x+sin(yaw+turn)*d,z-cos(yaw+turn)*d)
    const shallow=max(along(0,span),along(0,span*.44))
    if(a.shore> -4.5){
      const land=closest(x,z)
      const out=bearing(x-centerX(land,x),z-centerZ(land,z))
      return clamp(turnGap(out-yaw)*1.16,-1,1)
    }
    if(shallow> -11){
      if(!this.avoid)this.avoid=along(.81,span)<along(-.81,span)?1:-1
      return this.avoid*mixTurn(shallow)
    }
    this.avoid=0
    return .212*sin(a.seaTime*1.086)+.108*sin(a.seaTime*.48+a.tideSeed)
  }
  sample(a:SurfState,steady=false){
    const pad={steer:0,gas:1,brake:0,jump:false,spin:0,flip:0,cork:0,grab:0,tweak:0,slow:false,look:0,view:0}
    const n=a.rides
    if(a.locked||a.whitewater||a.catchAir){
      this.mark=undefined
      if(a.locked){
        if(!this.ceiling)this.ceiling=a.speed
        const arc=a.coil*a.waveSide
        const cut=n%4===2
        const loop=n%4===3&&this.ceiling>34
        const trim=cut&&(arc>.79||a.railPeak>Math.max(1.45,a.waveRadius*.39))
        pad.steer=(trim?-1:1)*a.waveSide
        pad.jump=!loop&&!cut&&canPop(a)&&!a.primed&&(arc>1.43||a.orbit>.429)
        pad.view=Number(!steady&&n%4===0)
      }
      return pad
    }
    this.ceiling=0
    if(a.freestyle){
      const f=a.airClock,phase=n%4
      pad.grab=Number(f<.74)
      pad.tweak=Number(phase===1&&f<.74)
      pad.view=Number(!steady&&phase===2)
      const length=a.timeLeft/Math.max(.001,1-f)
      const first=Math.min(.068,.105/Math.max(.62,length))
      const duration=.641-.169*smooth(1.54,.81,length)
      const turn=length>1.144&&f>first&&f<first+duration/length
      if(phase===1||phase===3)pad.flip=turn?(phase===1?-1:1):0
      else if(phase===2)pad.cork=turn?-1:0
      else pad.spin=turn?1:0
      pad.slow=f>.135&&f<.473
      if(!steady)pad.look=.47*smooth(.023,.21,f)*smooth(.68,.431,f)
      return pad
    }
    if(a.seaTime<.719)return pad
    if(this.mark){
      const m=this.mark
      const left=refreshMark(m,a)
      const angle=turnGap(bearing(m.x-a.x,m.z-a.z)-a.keel)
      const past=hypot(m.x-a.x,m.z-a.z)<42&&abs(angle)>1.98
      if(!left||past||(m.margin??0)<-1.1||a.shore> -3){
        this.skip=m.front??0;this.mark=undefined
        this.retry=a.seaTime+.71
      }
    }
    if(!this.mark&&this.retry<=a.seaTime&&a.shore< -4&&a.ocean>0){
      const t=optionsFor(a).find(x=>x.canReach&&x.mark.front!==this.skip)
      if(t)this.mark=t.mark
      this.retry=a.seaTime+.368
    }
    if(this.mark){
      const {x,z}=steerTo(this.mark)
      const {forming}=this.mark
      const dist=hypot(x-a.x,z-a.z)
      const delta=turnGap(bearing(x-a.x,z-a.z)-releaseBearing(a))
      pad.steer=clamp(delta*min(5.12,3.24+24/(dist+1)),-1,1)
      if((forming??0)>.2&&(forming??0)>dist/max(10,a.speed)-.114)pad.gas=.17
      if(dist<7&&abs(delta)>1.6)pad.steer=0
    }else{
      pad.steer=this.coast(a)
      pad.gas=a.shore< -17?.825:.69
    }
    return pad
  }
}
const mixTurn=(shore:number)=>.24+.74*smooth(-11,1,shore)
