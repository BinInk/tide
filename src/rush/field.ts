import { clamp, smooth } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'

const {sin,cos,abs}=Math
// Every value that can affect the pixels belongs to the sampled state.
// A rewind never calls the generator or consumes a second pickup.
export const rushState={
  ocean:0,seaTime:0,front:0,opposed:0,backwash:0,washed:0,sweepX:0,sweepZ:0,window:0,approaching:0,whitewater:0,hollow:0,
  tideSeed:0,reefBand:0,rush:0,boostLeft:0,primed:0,kick:0,wind:0,slipstream:0,glideBonus:0,
  giftId:0,spent0:0,spent1:0,spent2:0,spent3:0,spent4:0,spent5:0,spent6:0,spent7:0,
  spent8:0,spent9:0,spent10:0,spent11:0,spent12:0,spent13:0,spent14:0,spent15:0,
  feather:0,featherU:0,featherS:0,featherX:0,featherZ:0,featherY:0,featherYaw:0,
  featherHit:0,picked:0,links:0,
  foamAge:9,foamX:0,foamZ:0,foamYaw:0,foamWidth:0,foamSpan:1,foamFall:1,foamSpeed:0,
  waveAge:0,waveTravel:0,waveDrift:0,waveVX:0,waveVZ:0,
  waveX:0,waveZ:0,waveYaw:0,waveSpan:1,waveRadius:1,wavePhase:0,waveSide:1,
  swellUp:0,waveDoor:0,waveBreak:0,waveAlong:-999,waveAcross:0,
  locked:0,orbit:0,coil:0,thread:0,camRide:0,bankRide:0,catchAir:0,
  railHeight:0,railSpeed:0,railPeak:0,railTime:0,stall:0,loose:0,lipAir:0,lipRise:0,lipSide:0,missedPop:0,
  rides:0,exitKind:0,carves:0,pops:0,highMark:0,wakeArc:0,wakeDrift:0,wakeBend:0,
  laps:0,celebrate:0,
  glideLift:0,glideWeight:0,freestyle:0,airClock:0,timeLeft:0,flip:0,cork:0,tweak:0,yawRate:0,flipRate:0,corkRate:0,
  alignment:0,approach:0,waterPitch:0,waterBank:0,
  skid:0,waterX:0,waterZ:0,waterHeading:0,waterSpeed:0,
  touchdown:0,quality:0,rebound:0,streak:0,bestStreak:0,chainTime:0,
  turns:0,somersaults:0,rolls:0,gripped:0,airTotal:0,airBest:0
}
// Renew a short patch of the existing reef before a breaker rises.
// The chart must stay invertible on either side of the old overhang.
export const chartX=(u:number)=>u-5.1*smooth(-.33,20.76,u)
export function chartU(x:number){
  if(x<-.33)return x
  if(x>=15.66)return x+5.1
  let u=x+2
  for(let i=0;i<4;i++){
    const k=clamp((u+.33)/21.09)
    u+=(x-chartX(u))/(1-30.6*k*(1-k)/21.09)
  }
  return u
}
export const waveAlong=(a:SurfState,x:number,z:number)=>(x-a.waveX)*sin(a.waveYaw)-(z-a.waveZ)*cos(a.waveYaw)
export const waveAcross=(a:SurfState,x:number,z:number)=>(x-a.waveX)*cos(a.waveYaw)+(z-a.waveZ)*sin(a.waveYaw)
export function pocket(a:SurfState,x:number,z:number){
  if(!a.swellUp)return 0
  const d=waveAlong(a,x,z)
  return a.swellUp*smooth(-57,-18,d)*smooth(a.waveSpan+42,a.waveSpan+15,d)*
    smooth(33,11,abs(waveAcross(a,x,z)))
}
export const floorLevel=(x:number,z:number,t:number)=>.043*sin(x*.66-z*.44-2.4*t)+.061*sin(.32*z-.16*x+1.57*t)+.019
// A following crest lifts the exit of each peeling wave. Its position
// belongs to that wave even if the rider lets it pass by.
export function kicker(a:SurfState,x:number,z:number,t:number){
  const along=waveAlong(a,x,z)-a.waveSpan
  if(along<.36||along>25)return 0
  const cross=waveAcross(a,x,z)
  const size=.208*a.waveRadius+.183*sin(t*1.64+a.wavePhase+.064*cross)
  return size*smooth(.36,9.47,along)*smooth(25,9.47,along)*smooth(18,5,abs(cross))
}
export function radius(a:SurfState,d:number,t=a.time){
  return a.waveRadius+.21*sin(d*.146+a.wavePhase-t*.62)+.104*sin(d*.287+t*.53)
}
// The lip breathes in two spatial harmonics. Its deformation goes to
// zero at the common waterline. Arc always increases with the curl.
export function bend(a:SurfState,d:number,arc:number,t=a.time){
  const amount=.5-.5*cos(arc)
  return amount*(.674*sin(arc*1.42+.127*d+a.wavePhase-.841*t)
    +.423*cos(2.97*arc-.093*d+.816*t)+.174*sin(5.74*arc+.311*d-.595*t))
}
// Independent longer sets travel across the offshore chop. Two incommensurate
// envelopes leave quiet stretches between the stronger crests.
export function longSwell(x:number,s:number,t:number,seed:number){
  if(!seed)return 0
  const a=.053*x-.076*s+.91*t+seed
  const b=.064*x+.045*s-.73*t+.42*seed
  const q=cos(a+.52*sin(b))
  const gain=smooth(-.29,.92,sin(.181*a+.354*b)+.52*cos(.27*a-.51*b))
  // Crossing swells sometimes reinforce a narrow running peak. The
  // phase and its envelope travel independently, even with no giant set.
  const w=Math.max(0,q),w4=w*w*w*w
  const storm=smooth(-.4,.89,cos(.791*b-.37*a+.16*t))
  const lip=(w4*w4*w4-.073)*gain*(.61+1.078*storm)
  return (.32+gain*1.21)*(q+.265*q*q-.13)+.34*sin(b)+lip
}
export const surgeGLSL=`
  uniform vec4 rollBase,rollSize;
  uniform float tideSeed;
  float chartX(float u){return u-5.1*smoothstep(-.33,20.76,u);}
  vec2 breakLocal(vec2 xz){
    vec2 p=xz-rollBase.xy;
    return vec2(dot(p,vec2(-rollBase.w,rollBase.z)),dot(p,rollBase.zw));
  }
  float pocketAt(vec2 xz){
    vec2 c=breakLocal(xz);
    return rollSize.w*smoothstep(-57.,-18.,c.y)*(1.-smoothstep(15.,42.,c.y-rollSize.x))*(1.-smoothstep(11.,33.,abs(c.x)));
  }
  float tideFloor(vec2 xz,float t){
    vec2 off=breakLocal(xz);
    float d=off.y-rollSize.x;
    float y=.043*sin(xz.x*.66-xz.y*.44-2.4*t)+.061*sin(.32*xz.y-.16*xz.x+1.57*t)+.019;
    if(d>.36&&d<25.){
      float lip=.208*rollSize.y+.183*sin(t*1.64+rollSize.z+.064*off.x);
      y+=lip*smoothstep(.36,9.47,d)*(1.-smoothstep(9.47,25.,d))*(1.-smoothstep(5.,18.,abs(off.x)));
    }
    return y;
  }
  float bendWave(float d,float a,float t){
    return (.5-.5*cos(a))*(.674*sin(a*1.42+.127*d+rollSize.z-.841*t)
      +.423*cos(2.97*a-.093*d+.816*t)+.174*sin(5.74*a+.311*d-.595*t));
  }
  float rollRadius(float d,float t){
    return rollSize.y+.21*sin(d*.146+rollSize.z-t*.62)+.104*sin(d*.287+t*.53);
  }
  float longSwell(vec2 xz,float t){
    float a=.053*xz.x+.076*xz.y+.91*t+tideSeed;
    float b=.064*xz.x-.045*xz.y-.73*t+.42*tideSeed;
    float q=cos(a+.52*sin(b));
    float gain=smoothstep(-.29,.92,sin(.181*a+.354*b)+.52*cos(.27*a-.51*b));
    float w=max(0.,q),w4=w*w*w*w;
    float storm=smoothstep(-.4,.89,cos(.791*b-.37*a+.16*t));
    float lip=(w4*w4*w4-.073)*gain*(.61+1.078*storm);
    return (.32+gain*1.21)*(q+.265*q*q-.13)+.34*sin(b)+lip;
  }
`
