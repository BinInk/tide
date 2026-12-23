import { clamp, Compression, damp, mix, smooth, TAU } from '../core/math.ts'
import { stats, type Controls, type Effects } from '../core/game.ts'
import { rushState } from '../rush/field.ts'
import { catalog } from '../core/catalog.ts'

const {sin,cos,abs,max,min,atan2}=Math
// u measures arc length. The parameterization continues past vertical, so a
// barrel can form over the board without a height-field singularity.
export const LIP=10.7
// Oblique wave trains cross the reef. The crest translates across the
// face, then pitches forward as the travelling peak reaches each section.
// Keep the guided passage at the same phase on the long period.
export function swell(s:number,t:number,band=0){
  const small=.67*sin(.047*s-.51*t)+.46*sin(.031*s+.34*t+.73)
  return band?small+band*(1.89*sin(.072*s-.893*t+.42*sin(.023*s+.21*t))+
    .612*sin(.114*s-1.419*t+.634)):small
}
export function waveRadius(s:number,t:number,band=0){
  const r=3.16+.215*sin(s*.083-t*.64+.4)+.16*sin(s*.035+.57*t)
  return band?r+band*(.352*cos(.072*s-.893*t)+.167*sin(.123*s-1.04*t)):r
}
export function curl(s:number,t:number,band=0){
  const shelf=1-smooth(1285,1324,s)+smooth(1347,1421,s)
  const slow=.037*s-.057*t-.58
  const old=shelf*smooth(-.53,.77,sin(slow)+.23*cos(.089*s-.37*t+.92))
  if(!band)return old
  const peel=.06*s-.618*t-.48+.44*sin(.021*s-.122*t)
  const rolling=smooth(-.49,.74,sin(peel)+.287*cos(.107*s-1.26*t+.94))
  const passage=smooth(.41,.97,sin(slow))
  return mix(old,rolling,band*(1-.983*passage))
}
export function chop(u:number,s:number,t:number) {
  const open=smooth(-.4,-6,u)
  return (.058*sin(.77*u+.35*s+1.84*t)+.037*cos(1.54*u-.53*s+.92*t)+.017*sin(3*u+.91*s+3.15*t))*(.48+.81*open)
    +open*(.154*cos(u*.44+t*1.58-s*.13)+.18*sin(u*.267+t*1.23+s*.152))
}
export function wave(u:number,s:number,t:number,tideOffset=0,opening=0,band=0) {
  const r=waveRadius(s,t,band)
  const offset=swell(s,t,band)-1.13
  if (u<=0) return {x:offset+u,y:chop(u,s,t)}
  const angle=min(u,3.3)/3.16
  const x=r*sin(angle),y=r*(1-cos(angle))
  if (u<=3.3) return {x:offset+x,y:y+chop(u,s,t)}
  const k=curl(s,t-tideOffset,band)*(1-opening)
  const v=(u-3.3)/(LIP-3.3)
  const swellY=.41*sin(.17*s-.75*t)+.26*sin(.48*s+t*1.61)
  const lean=.37*cos(.193*s-.86*t)+.17*sin(.817*s-t*2.05)
  const ripple=.067*sin(1.19*s+4.3*t)+.025*sin(3.54*s-5.77*t)
  // Two joined cubic segments share the first derivative at the crown.
  // The upper section turns over independently and falls faster than the
  // shoulder rises. The forward face remains rideable during the fold.
  const cx=mix(x+2,.81+lean*.94,k),cy=mix(y+1.93,4.87+.77*(r-3.16),k)+swellY*.76
  const vx=2.47-6.13*k,vy=1.38-.979*k
  let px,py
  if(v<=.5){
    px=hermite(x,cx,3.7*r/3.16*cos(angle),vx,2*v)
    py=hermite(y,cy,3.7*r/3.16*sin(angle),vy,2*v)
  }else{
    const endX=mix(x+5.07,-3.37+lean*1.07,k)+lean*.29
    const endY=mix(y+2.64,3.36+.5*(r-3.16),k)+swellY*.81
    if(v<=1){
      px=hermite(cx,endX,vx,3.6-6.42*k,2*v-1)
      py=hermite(cy,endY,vy,.33-4.64*k,2*v-1)
    }else{
      const q=u-LIP
      const bx=endX+1.63-.84*k,by=endY+.08+2.38*k
      if(q<2.5){
        px=hermite(endX,bx,(3.6-6.42*k)*.51,1.74,q*.4)
        py=hermite(endY,by,(.33-4.64*k)*.51,1.06*k-.19,q*.4)
      }else{
        const d=q-2.5
        px=bx+d
        py=(by*Math.exp(-d*d*.0048)+k*2.02*d/(d+3))*(1-smooth(12,39,d))
      }
    }
  }
  return {x:offset+px+ripple*min(v*v,1),y:py+chop(u,s,t)+min(v*v,1)*ripple}
}
function hermite(a:number,b:number,m:number,n:number,t:number){
  return a+t*(m+t*((3-2*t)*(b-a)+(t-2)*m+(t-1)*n))
}
// Mirror of wave() for the fine ocean mesh. Camera, physics, spray and surface
// are driven by the same simulation time and world-space distance.
export const waveField=`
  uniform float tideOffset,reefBand;
  uniform vec2 channel;
  float ease(float a,float b,float x){float u=clamp((x-a)/(b-a),0.,1.);return u*u*(3.-2.*u);}
  float swell(float s,float t){
    float small=.67*sin(.047*s-.51*t)+.46*sin(.031*s+.34*t+.73);
    if(reefBand>0.)small+=reefBand*(1.89*sin(.072*s-.893*t+.42*sin(.023*s+.21*t))+.612*sin(.114*s-1.419*t+.634));
    return small;
  }
  float backwash(float s,float t){
    float r=3.16+.215*sin(s*.083-t*.64+.4)+.16*sin(s*.035+.57*t);
    if(reefBand>0.)r+=reefBand*(.352*cos(.072*s-.893*t)+.167*sin(.123*s-1.04*t));
    return r;
  }
  float barrel(float s,float t){
    t-=tideOffset;
    float slow=.037*s-.057*t-.58;
    float old=(1.-ease(1285.,1324.,s)+ease(1347.,1421.,s))*ease(-.53,.77,sin(slow)+.23*cos(.089*s-.37*t+.92));
    if(reefBand>0.){
      float peel=.06*s-.618*t-.48+.44*sin(.021*s-.122*t);
      float rolling=ease(-.49,.74,sin(peel)+.287*cos(.107*s-1.26*t+.94));
      old=mix(old,rolling,reefBand*(1.-.983*ease(.41,.97,sin(slow))));
    }
    return old*(1.-channel.y*(1.-ease(12.,48.,abs(s-channel.x))));
  }
  float rise(float u,float s,float t){
    float width=ease(-.4,-6.,u);
    return (.058*sin(.77*u+.35*s+1.84*t)+.037*cos(1.54*u-.53*s+.92*t)+.017*sin(3.*u+.91*s+3.15*t))*(.48+.81*width)
      +width*(.154*cos(u*.44+t*1.58-s*.13)+.18*sin(u*.267+t*1.23+s*.152));
  }
  vec2 curve(vec2 a,vec2 b,vec2 m,vec2 n,float t){
    return a+t*(m+t*((3.-2.*t)*(b-a)+(t-2.)*m+(t-1.)*n));
  }
  vec3 water(float u,float s,float t,float k){
    float r=backwash(s,t);
    float offset=swell(s,t)-1.13;
    float ripple=rise(u,s,t);
    if(u<=0.)return vec3(offset+u,ripple,-s);
    float angle=min(u,3.3)/3.16;
    vec2 face=vec2(r*sin(angle),r*(1.-cos(angle)));
    if(u<=3.3)return vec3(offset+face.x,face.y+ripple,-s);
    float v=(u-3.3)/7.4;
    float sy=.41*sin(.17*s-.75*t)+.26*sin(.48*s+t*1.61);
    float lean=.37*cos(.193*s-.86*t)+.17*sin(.817*s-t*2.05);
    float toss=.067*sin(1.19*s+4.3*t)+.025*sin(3.54*s-5.77*t);
    vec2 crown=mix(face+vec2(2.,1.93),vec2(.81+lean*.94,4.87+.77*(r-3.16)),k)+vec2(0.,sy*.76);
    vec2 tangent=vec2(2.47-6.13*k,1.38-.979*k);
    vec2 tip=mix(face+vec2(5.07,2.64),vec2(-3.37+lean*1.07,3.36+.5*(r-3.16)),k)+vec2(lean*.29,sy*.81);
    vec2 plunge=vec2(3.6-6.42*k,.33-4.64*k);
    vec2 p;
    if(v<=.5) p=curve(face,crown,3.7*r/3.16*vec2(cos(angle),sin(angle)),tangent,2.*v);
    else if(v<=1.) p=curve(crown,tip,tangent,plunge,2.*v-1.);
    else {
      // The back of the breaker has volume and a round leading edge.
      // Continue the same sheet rather than leaving a razor-thin cutout.
      float q=u-10.7;
      vec2 brow=tip+vec2(1.63-.84*k,.08+2.38*k);
      if(q<2.5)p=curve(tip,brow,plunge*.51,vec2(1.74,1.06*k-.19),q*.4);
      else{
        float d=q-2.5;
        p=vec2(brow.x+d,brow.y*exp(-d*d*.0048)+k*2.02*d/(d+3.));
        p.y*=1.-smoothstep(12.,39.,d);
      }
    }
    p+=min(v*v,1.)*toss;
    return vec3(p.x+offset,p.y+ripple,-s);
  }
`

const encounterState={
  spirit:0,hunt:0,duration:0,beastX:0,beastY:0,beastZ:0,beastYaw:0,beastTilt:0,beastSpeed:0,
  beastRoll:0,beastTail:0,mist:0,flight:0,threat:0,beastDistance:0,charge:0,
  island:0,baseX:0,baseZ:0,destinationX:0,destinationZ:0,collection:0,pulse:0,
  escape:0,evaded:0,outcome:0,resolve:0
}
export const encounterKeys=Object.keys(encounterState) as (keyof typeof encounterState)[]
function surfState(){
  return {time:0,tideOffset:0,u:1.64,s:0,x:0,y:0,z:0,speed:5,power:0,drive:0,brake:0,steer:0,turn:0,lean:0,
    pitch:0,roll:0,yaw:0,air:0,height:0,impact:0,curl:0,spin:0,trick:0,barrel:0,grab:0,gather:0,
    camX:0,camY:0,camVX:0,camVY:0,camHead:0,camHeadV:0,camTurn:0,camLean:0,open:0,ground:0,
    thrust:0,driveCycle:0,lateral:0,attack:0,elevate:0,current:0,
    free:0,scatter:0,handoff:0,pass:0,shoulder:0,land:0,shore:-100,pace:0,stride:0,leadLeg:1,landSlope:0,landCross:0,distance:0,
    keel:0,heading:0,reverse:0,reverseTime:0,rearSpeed:0,camYaw:0,camYawVelocity:0,camZ:0,camVZ:0,bankAngle:0,
    lookBack:0,...rushState,...encounterState}
}
export type SurfState=ReturnType<typeof surfState>
export class SurfSim {
  readonly state=surfState()
  readonly prev=surfState()
  readonly value=surfState()
  readonly stats=stats()
  private readonly compression=new Compression(.132)
  private takeoff=0
  private jumpTime=0
  private duration=0
  private lastPump=0
  private combo=0
  private maxLift=0
  private releaseX=0
  private flip=0
  private impulse=0
  private lock=0
  private freeTime=0
  private startTime=0
  constructor(private fx:Effects){this.place(0)}
  place(s:number) {
    Object.assign(this.stats,stats())
    this.takeoff=this.jumpTime=this.flip=this.maxLift=this.startTime=this.releaseX=0
    const st=this.state
    Object.assign(st,surfState())
    const {x,y}=wave(st.u,s,0)
    st.x=x;st.y=y;st.ground=y;st.z=-s;st.s=s;st.roll=st.u/3.16
    st.curl=curl(s,0);st.speed=s===0?6.1:12.8
    st.camX=x;st.camY=y;st.camHead=y
    this.compression.hit(0)
    this.duration=0;this.freeTime=0;this.impulse=0;this.lock=0;this.lastPump=0;this.combo=0
    Object.assign(this.prev,st);Object.assign(this.value,st)
  }
  // The whole flight, including a jump that has only begun to wind up,
  // is transferred when a viewer takes control of a running tour.
  departure(){
    const {duration,jumpTime,maxLift,releaseX,flip,takeoff,lock,impulse,compression}=this
    return {duration,jumpTime,maxLift,releaseX,flip,takeoff,lock,impulse,compression}
  }
  launch(){
    this.startTime=this.state.time
    Object.assign(this.stats,stats())
    this.state.barrel=this.prev.barrel=0
  }
  advance(dt:number,input:Controls,moored=false) {
    const a=this.state,p=this.prev,info=this.stats
    Object.assign(p,a)
    const t=a.time+=dt
    // In the opening shot the swell and wind keep moving. Hold the
    // travel of the big breakers at the reef so a long stay in the menu
    // cannot push the last passage beyond the end of the ride.
    if(moored)a.tideOffset=max(0,t-.75)
    const elapsed=t-this.startTime
    this.lock-=dt
    this.freeTime=abs(input.steer)>.07?0:this.freeTime+dt
    a.drive=damp(a.drive,input.gas,7.5,dt)
    a.brake=damp(a.brake,input.brake,8,dt)
    a.steer=damp(a.steer,input.steer,12,dt)
    a.impact=this.compression.step(dt)
    const push=(a.steer>0?1-smooth(2.18,3.24,a.u):smooth(-4.86,-3.01,a.u))
    const glide=1.28+1.32*sin(t*1.094+.32*sin(t*.51))+.39*sin(t*1.8-.62)
    const balance=clamp((glide-a.u)*.236,-.318,.314)*smooth(.64,1.99,this.freeTime)
    const want=moored?(.024*sin(t*.97)+.018*cos(t*.51)+(1.61-a.u)*.171):a.steer*push*.629+balance
    a.turn=damp(a.turn,want,this.duration>0?3.4:6.2,dt)
    a.driveCycle+=dt*(3.251+a.speed*.119)
    a.thrust=damp(a.thrust,clamp(this.impulse*.273),5,dt)
    const zone=smooth(-4.7,.52,a.u)
    const target=8.7+4*zone+5.25*a.drive-6.35*a.brake+this.impulse-.126*a.lateral+.27*sin(a.driveCycle)*a.drive
    a.speed=damp(a.speed,target,1.21,dt)
    this.impulse=damp(this.impulse,0,1.03,dt)
    const lift=clamp(a.u/3.08)
    a.power=clamp(a.speed/19)
    // Brake across the face using the distance left, keeping velocity
    // continuous at the rail limits, even at the end of a fast pump.
    const drift=a.speed*.87*sin(a.turn)
    const room=drift>0?3.14-a.u:4.69+a.u
    const sideV=drift*room/Math.hypot(room,drift*.162,.0001)
    const delta=sideV-a.lateral
    a.lateral=sideV
    a.attack=damp(a.attack,clamp(delta/(dt*52),-1,1),6.6,dt)
    // The title is a live ride against a current. Launch eases that
    // current out without teleporting the athlete or cutting the camera.
    a.current=moored?1:damp(a.current,0,4.7,dt)
    a.s+=dt*(1-a.current)*Math.sqrt(max(0,a.speed*a.speed-sideV*sideV))
    a.u=clamp(a.u+dt*sideV,-4.69,3.14)
    a.curl=curl(a.s,t-a.tideOffset)
    const pos=wave(a.u,a.s,t,a.tideOffset)
    a.ground=pos.y
    // Press through the rail before the board clears the wave. The
    // movement starts on the input tick. Do not repeat on keydown.
    if(input.jump&&this.duration<=0&&this.lock<=0&&this.takeoff<=0)this.takeoff=.14
    const release=this.takeoff>0&&this.takeoff<=dt+1e-7
    this.takeoff=release?0:max(0,this.takeoff-dt)
    a.gather=this.takeoff>0?.823*smooth(.143,.071,this.takeoff)*smooth(0,.071,this.takeoff):0
    if(release){
      // Anticipate the lip at the apex and on descent. A compressed
      // wall redirects the launch out toward the lagoon and limits
      // vertical travel, while an open shoulder permits a full aerial.
      const span=.58+.24*lift+.13*a.power
      const advance=Math.max(a.speed,10)*span
      const apex=curl(a.s+advance*.54,t-a.tideOffset+span*.54)
      const down=curl(a.s+advance*.82,t-a.tideOffset+span*.82)
      const closing=smooth(.094,.682,max(a.curl,apex,down))
      this.maxLift=(.65+.51*a.power+1.42*lift)*mix(1,.64-.418*lift,closing)
      this.releaseX=smooth(.47,2.95,a.u)*(.481+.581*closing)
      this.duration=span*mix(1,.667,closing)
      this.jumpTime=0
      this.flip=closing<.75&&(lift>.65||abs(a.steer)>.68)?(a.steer<0?1:-1):0
      this.fx.trigger('jump',.54+lift*.46)
    }
    if(this.duration>0) {
      this.jumpTime+=dt
      const f=clamp(this.jumpTime/this.duration)
      a.height=f*(1-f)*4*this.maxLift
      a.spin=this.flip*TAU*smooth(.015,.97,f)
      a.air=Math.sin(f*Math.PI)
      a.trick=a.air*Math.cos(f*Math.PI)
      a.grab=this.flip?smooth(.434,.966,a.air):0
      if(f>=1) {
        this.duration=0;this.lock=.28
        a.height=0;a.air=0;a.spin=0;p.spin=0
        this.compression.hit(1)
        this.fx.trigger('landing',.97)
        info.extra+=this.jumpTime
        info.move=this.flip?'抓板转体 360°':'出浪腾跃'
        info.detail='腾空 '+this.jumpTime.toFixed(2)+' 秒'
        info.shownUntil=elapsed+1.6
        this.impulse+=1.5
      }
    }
    a.elevate=this.maxLift*a.air*a.air*(1.932-.932*a.air)
    const driftOut=this.releaseX*a.air*smooth(-1.93,1.42,a.u)
    a.x=pos.x-driftOut;a.y=pos.y+a.height;a.z=-a.s
    const shoulder=wave(a.u+.06,a.s,t,a.tideOffset),ahead=wave(a.u,a.s+.18,t,a.tideOffset)
    const tilt=atan2(shoulder.y-pos.y,shoulder.x-pos.x)
    const along=atan2(ahead.y-pos.y,.18)
    a.roll=damp(a.roll,tilt,15,dt)
    a.pitch=damp(a.pitch,along,9,dt)
    const heading=atan2(ahead.x-pos.x,.18)+Math.asin(clamp(sideV/a.speed,-.88,.88))
    a.yaw=damp(a.yaw,heading,11.8,dt)
    a.lean=damp(a.lean,.74*a.turn+.276*a.steer+.141*a.attack,6.8,dt)
    const side=a.u>2.31?1:a.u<.34?-1:0
    if(side&&side!==this.lastPump&&this.freeTime<.62) {
      if (this.lastPump!==0) {
        this.combo++
        this.impulse=clamp(this.impulse+3.4,0,4)
        this.fx.trigger('turn',.94)
        if(info.shownUntil<elapsed) {
          info.move=side===1?'切上浪壁':'浪底转向'
          info.detail='连续切浪 × '+this.combo;info.shownUntil=elapsed+1.22
        }
      }
      this.lastPump=side
    }
    const tube=a.curl>.76&&a.u>-1.67
    if(tube) {
      if(!a.barrel)this.fx.trigger('barrel',.69)
      a.barrel+=dt;info.feature+=dt
      if(!a.air&&(info.move==='浪管穿行'||elapsed>=info.shownUntil)) {
        info.move='浪管穿行'
        info.detail=a.barrel.toFixed(1)+' 秒';info.shownUntil=elapsed+.84
      }
    }else a.barrel=0
    // Separate spring mounts absorb impact and hold the horizon during
    // a turn. Fixed-step integration keeps them coherent at any frame rate.
    a.camVX+=(306.25*(pos.x-.67*driftOut-a.camX)-35*a.camVX)*dt
    a.camVY+=(166.41*(pos.y-a.camY)-25.8*a.camVY)*dt
    a.camX+=a.camVX*dt
    a.camY+=a.camVY*dt
    a.camHeadV+=(342.25*(pos.y-a.camHead)-37*a.camHeadV)*dt
    a.camHead+=dt*a.camHeadV
    a.camTurn=damp(a.camTurn,a.yaw,3.5,dt)
    a.camLean=damp(a.camLean,a.lean,4.6,dt)
    a.open=damp(a.open,zone,5,dt)
    info.distance=min(a.s,catalog.surf.length);info.complete=a.s>=catalog.surf.length
    info.section=a.s<235?'珊瑚外礁':a.s<587?'翡翠浪墙':a.s<875?'海角回旋':a.s<1130?'蓝色浪管':'泻湖长浪'
    info.time=elapsed;info.speed=a.speed*3.6;info.power=a.power
    info.best=max(info.best,info.speed)
  }
}
