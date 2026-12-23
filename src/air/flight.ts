import { clamp, damp, mix, smooth, TAU } from '../core/math.ts'
import type { Controls } from '../core/game.ts'
import type { SurfState } from '../levels/wave.ts'
import { Dolly } from '../tide/framing.ts'
import { chartX } from '../rush/field.ts'
import { approachError, cleanContact } from './attitude.ts'

const {abs,round,max,min,hypot}=Math
const full=(angle:number)=>round(angle/TAU)*TAU
const drag=12.8

class Axis {
  angle=0
  rate=0
  private target=0
  private atBrake=0
  private speed=0
  rest=0
  laps=0
  push(stick:number,limit:number,dt:number){
    const v=this.rate
    const estimate=this.angle+v/drag
    const gap=full(estimate)-estimate
    // Extending the arms brakes the rotation. Within the last fifth of
    // a turn the legs can finish bringing the deck under the rider.
    if(abs(stick)>.048)this.rate=damp(v,stick*limit,16.1,dt)
    else if(abs(gap)<1.29){
      const k=15.4
      const e=full(estimate)-this.angle
      this.rate=(v+(k*e-v)*k*dt)*Math.exp(-k*dt)
    }else this.rate=damp(v,0,drag,dt)
    this.angle+=(v+this.rate)*.5*dt
    this.rest=this.angle+this.rate/drag
  }
  brake(){
    this.atBrake=this.angle
    this.speed=this.rate
    this.target=full(this.rest)
    this.laps=round(this.rest/TAU)||0
  }
  // Keep value and velocity continuous while opening out for impact.
  // This recovery is visual only. The score keeps the player's actual
  // approach, including any unspent angular velocity, even on a wipeout.
  settle(left:number,span:number){
    const x=clamp(1-left/span),t=1-x
    this.angle=mix(this.atBrake,this.target,x*x*(3-2*x))+this.speed*span*x*t*t
    this.rate=(this.target-this.atBrake)*6*x*t/span+this.speed*t*(1-3*x)
  }
}

export function moveName(a:SurfState){
  const list=[]
  if(a.somersaults)list.push((a.somersaults<0?'前翻':'后翻')+(abs(a.somersaults)>1?' × '+abs(a.somersaults):''))
  if(a.rolls)list.push((a.rolls<0?'右侧翻':'左侧翻')+(abs(a.rolls)>1?' × '+abs(a.rolls):''))
  if(a.turns)list.push('转体 '+(abs(a.turns)*360)+'°')
  if(a.gripped)list.push(a.gripped===2?'探身抓板':'抓板')
  return list.join(' · ')||'踏浪腾空'
}

// One flight lives entirely in simulation time. Replaying a moment, a
// slow-motion frame or a still never advances the angular integrators.
export class Flight {
  hitWash=false
  private readonly yaw=new Axis()
  private readonly pitch=new Axis()
  private readonly roll=new Axis()
  private readonly hand=new Dolly()
  private readonly extension=new Dolly()
  private readonly recovery:number
  private remaining=0
  private load=0
  private slip=0
  private grip=0
  private degree=0
  private extended=0
  private closed=false
  private readonly launchY:number
  private readonly launchDrift:number
  private readonly pop:number
  private readonly vault:boolean
  constructor(a:SurfState,readonly duration:number,readonly height:number,readonly gliding=false){
    this.vault=!!a.catchAir
    this.launchY=a.ground
    this.launchDrift=a.x-chartX(a.u)
    this.recovery=min(.266,.213*duration)
    this.pop=a.waterPitch
    a.turns=a.somersaults=a.rolls=a.gripped=0
    a.skid=a.quality=a.touchdown=a.approach=a.airClock=0
    a.timeLeft=duration
    a.freestyle=1
  }
  step(a:SurfState,dt:number,input:Controls,t:number){
    const f=a.airClock=clamp(t/this.duration)
    const left=a.timeLeft=max(0,this.duration-t)
    const {yaw,pitch,roll}=this
    // Give the centre of mass a ballistic arc in world space. Blend out
    // the launch plane on descent so a moving shoulder can meet the rail.
    const under=smooth(.0,.214,f)*smooth(.995,.48,f)
    const span=this.height*4*f*(1-f)
    const shore=smooth(.06,.84,a.land)
    const shift=this.gliding?0:clamp(this.launchY-a.ground,-.49*span,min(2.23,.82*span))*under*(1-shore)
    // The chart moves below the board. Carry the original horizontal
    // momentum through the apex before meeting the incoming face.
    if(!a.ocean&&!a.land&&a.shore< -6&&a.speed>4){
      const line=chartX(a.u)+this.launchDrift
      const weight=smooth(-6,-15,a.shore)*smooth(4,12,a.speed)*smooth(-16,-6,a.u)*smooth(43,9,a.u)*under
      a.x+=weight*2.73*Math.tanh((line-a.x)/2.73)
    }
    a.height=span+shift
    a.elevate+=shift
    // A shorter hop needs a faster tuck. A handle held through takeoff
    // pulls the feet towards the chest and increases angular speed.
    const release=smooth(.037,min(.306,.27*this.duration),left)
    const reach=smooth(.029,.161,t)*release*(1-shore)
    const hold=clamp(input.grab||0)
    const tweak=clamp(input.tweak||0)
    a.grab=smooth(0,.987,this.hand.step(max(hold,tweak),dt,35))*reach
    a.trick*=1-.56*a.grab
    a.tweak=a.grab*smooth(0,.977,this.extension.step(tweak,dt,28))
    if(a.grab>.84)this.grip+=dt
    if(a.tweak>.81)this.extended+=dt
    if(this.grip>.06)a.gripped=this.extended>.061?2:1
    const spin=clamp(input.spin??input.steer,-1,1)
    const flip=clamp(input.flip||0,-1,1)
    const cork=clamp(input.cork||0,-1,1)
    if(!this.closed){
      const power=1.206+.347*a.grab+.472*smooth(1.47,.81,this.duration)
      const strength=TAU*power*smooth(.006,.112,t)/max(1,hypot(spin,flip,cork)*.802)
      yaw.push(-spin,strength*1.054,dt)
      pitch.push(-flip,strength,dt)
      roll.push(-cork,strength*1.047,dt)
      this.degree=max(this.degree,abs(yaw.angle),abs(pitch.angle),abs(roll.angle))
      this.load=hypot(yaw.rate,pitch.rate,roll.rate)
      if(left<=this.recovery||shore>.28){
        this.closed=true
        this.remaining=max(dt,left)
        yaw.brake();pitch.brake();roll.brake()
        const error=approachError(a,yaw.rest,pitch.rest,roll.rest)
        const drift=roll.rest-full(roll.rest)+.81*(yaw.rest-full(yaw.rest))-.57*(pitch.rest-full(pitch.rest))
        const edge=drift+.133*(yaw.rate+roll.rate-.67*pitch.rate)
        this.slip=Math.sign(edge||1)*max(smooth(.5,1.94,error),smooth(4.8,9.3,this.load))
        a.turns=yaw.laps;a.somersaults=pitch.laps;a.rolls=roll.laps
      }
    }else{
      a.skid=this.slip*smooth(this.remaining,.016,left)*(1-shore)
      yaw.settle(left,this.remaining)
      pitch.settle(left,this.remaining)
      roll.settle(left,this.remaining)
    }
    a.spin=yaw.angle;a.flip=pitch.angle;a.cork=roll.angle
    a.yawRate=yaw.rate;a.flipRate=pitch.rate;a.corkRate=roll.rate
    a.approach=approachError(a,yaw.rest,pitch.rest,roll.rest)
    const angle=1-smooth(.119,.981,a.approach)
    const control=1-smooth(.94,8.24,this.load)
    a.alignment=angle*(.35+.65*control)
  }
  land(a:SurfState,prev:SurfState){
    const count=abs(a.somersaults)+abs(a.turns)+abs(a.rolls)
    const held=a.gripped>0
    const trick=count>0||held
    const crest=this.vault||this.pop>.178||this.height>2.24
    const speed=a.speed>6.6&&a.land<.09
    const deliberate=this.degree>.37||held
    const perfect=cleanContact(a,this.load)
    const steady=a.alignment>.43&&a.approach<.727&&this.load<6.83
    const strong=!this.hitWash&&perfect&&speed&&(trick||crest&&this.degree>.24)
    const coast=this.hitWash||this.gliding&&!deliberate
    a.quality=coast?1:!steady&&deliberate?-1:strong?3:steady&&speed?2:1
    a.touchdown=a.land<.36?1:0
    a.waterX=a.x;a.waterZ=a.z;a.waterHeading=a.keel;a.waterSpeed=a.speed
    if(strong){
      a.streak++
      a.bestStreak=max(a.bestStreak,a.streak)
      a.chainTime=a.ocean?17.8:10.8
    }else if(!coast&&(a.quality<2||deliberate&&!perfect))a.streak=a.chainTime=0
    if(a.quality>1&&trick){
      a.airTotal++
      a.airBest=max(a.airBest,count)
    }
    // Unwrap only complete turns, in both adjacent samples. Otherwise
    // the last fractional render frame would spin backwards a whole turn.
    prev.spin-=full(a.spin);prev.flip-=full(a.flip);prev.cork-=full(a.cork)
    // The camera arc is zero at both ends. Keep its phase from wrapping
    // through the peak during the last interpolated frame.
    prev.airClock=0
    a.freestyle=a.spin=a.flip=a.cork=a.tweak=0
    a.airClock=a.timeLeft=a.yawRate=a.flipRate=a.corkRate=0
    return moveName(a)
  }
}
