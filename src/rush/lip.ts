import { clamp, mix, smooth, TAU } from '../core/math.ts'
import type { SetWave } from '../sea/sets.ts'
import { bend, radius } from './field.ts'
import type { SurfState } from '../levels/wave.ts'

const {sin,cos,max,min}=Math

// Angle of the free edge, measured from the trough, in the plane
// perpendicular to the peel. The exposed shoulder pitches out to sea
// before the falling lip closes over the trough. This is a boundary,
// never a prescribed path for the surfer. It also exists with no rider.
export function lipEdge(span:number,phase:number,d:number,t:number){
  const p=d/span
  const a=sin(.158*d-.927*t+phase)
  const b=sin(.291*d-1.416*t+.56*phase)
  const curl=smooth(.411+.031*sin(phase),.834+.028*cos(phase),p)
  const shoulder=1.824+.101*a+.047*b+.145*smooth(.0,.52,p)
  const spill=TAU-.067+.043*a+.021*b
  const hook=.271*sin(.092*d-1.618*t+phase)+.103*b
  const form=mix(shoulder,spill,curl)+4*curl*(1-curl)*hook
  return mix(1.63,form,smooth(-14,1,d)*smooth(13,0,d-span))
}
export const lipAt=(a:SurfState,d=a.waveAlong)=>lipEdge(a.waveSpan,a.wavePhase,d,a.time)

export const lipGLSL=`
  float lipEdge(float d,float t){
    float p=d/rollSize.x;
    float a=sin(.158*d-.927*t+rollSize.z);
    float b=sin(.291*d-1.416*t+.56*rollSize.z);
    float curl=smoothstep(.411+.031*sin(rollSize.z),.834+.028*cos(rollSize.z),p);
    float shoulder=1.824+.101*a+.047*b+.145*smoothstep(.0,.52,p);
    float spill=6.283185307-.067+.043*a+.021*b;
    float hook=.271*sin(.092*d-1.618*t+rollSize.z)+.103*b;
    float form=mix(shoulder,spill,curl)+4.*curl*(1.-curl)*hook;
    return mix(1.63,form,smoothstep(-14.,1.,d)*(1.-smoothstep(0.,13.,d-rollSize.x)));
  }
`

// A takeoff needs an open face in front of the rail. At the far end
// the rider is under the falling curtain, not on a launch ramp.
export function canPop(a:SurfState){
  if(!a.locked||a.stall||a.brake>.45||a.railSpeed< -2.8||a.speed<10.6)return false
  const theta=a.coil*a.waveSide
  return a.waveAlong>0&&a.waveAlong<a.waveSpan&&theta>.38&&theta<2.42&&lipAt(a)<2.7
}

export const flightGravity=21.7

// Check a ballistic arc against the exposed rim. Low launches must
// clear its outside edge before the tube closes. A high release can
// skim over the top instead, preserving much more forward momentum.
function clearance(a:SurfState,speed:number,lift:number,angle:number,w?:SetWave){
  const along=speed*cos(angle)-a.waveTravel
  const drift=a.waveVX*cos(a.waveYaw)+a.waveVZ*sin(a.waveYaw)
  const out=speed*sin(angle)+a.waveSide*drift
  let room=4
  for(let i=4;i<=37;i++){
    const t=i*.04,d=a.waveAlong+t*along
    const decel=w ? .285*w.cross*t*t/w.breaks : 0
    const v=(a.waveAcross+decel)*a.waveSide-out*t
    if(d>a.waveSpan||v< -a.waveRadius-3)break
    const r=radius(a,d,a.time+t)+(w?w.radiusAt(w.age+t)-a.waveRadius:0)
    const cap=min(.75*TAU,lipEdge(a.waveSpan,a.wavePhase,d,a.time+t))
    const x=(r+bend(a,d,cap,a.time+t))*sin(cap)
    if(x-v>2.5)continue
    const top=min(cap,Math.PI+Math.asin(clamp(-v/r,0,1)))
    const y=r-cos(top)*(r+bend(a,d,top,a.time+t))
    const height=a.railHeight+t*(lift-.5*flightGravity*t)
    room=min(room,max(x-v,height-y))
  }
  return room
}

// Launch velocities in the peel frame, from the board and the leg drive.
// A higher or faster takeoff carries more of the rider's uphill velocity.
// Leave across the exposed side, away from the back of the crest.
export function pushOff(a:SurfState,w?:SetWave){
  const high=clamp(a.railHeight/max(1,a.waveRadius*1.25))
  const speed=a.speed
  const power=smooth(9,32,speed)
  const tangent=max(0,a.railSpeed)*sin(a.coil*a.waveSide)
  const lift=3.54+2.68*power+high*(2.27+7.82*power)+min(5.4,.353*tangent)
  // Carry the speed down the line. Only the component that clears the
  // peeling face goes across the swell. A large automatic cutback here
  // would reverse the rider's view of the next wave in a single step.
  const carry=speed*(.979-.097*high)
  const out=min(.666*carry,3.2+.147*speed+high*(.166*speed+3.16))
  const start=Math.asin(out/carry)
  let angle=start,pace=carry,rise=lift
  const target=1.62
  let room=clearance(a,pace,rise,angle,w)
  if(room<target){
    // Divert a little speed to the side or up the face. Once airborne
    // the course is fixed and the wave evolves on its own clock.
    for(let i=1;i<=9;i++){
      const f=i/9
      const next=mix(start,.784,f)
      const v=carry*(1-.132*f*high)
      const h=lift+3.15*power*high*f
      const gap=clearance(a,v,h,next,w)
      if(gap>room){angle=next;pace=v;rise=h;room=gap}
      if(room>=target)break
    }
  }
  const yaw=a.keel-a.waveSide*angle
  return {lift:rise,yaw,speed:pace}
}
