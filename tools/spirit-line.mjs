// One uncut run, using only the same axes and buttons as the player.
// This driver is used by the camera tests and the optional film exporter.
export function adventure(t,a,previous=t-1/60){
  const {sin,cos,atan2,min,max}=Math
  const clamp=(x,n=-1,m=1)=>min(m,max(n,x))
  function smooth(lo,hi,x=t){
    const p=clamp((x-lo)/(hi-lo),0,1)
    return p*p*(3-2*p)
  }
  const pan=(lo,hi,d)=>smooth(lo,lo+d)*smooth(hi,hi-d)
  const action=(at)=>previous<at-1e-6&&t>=at-1e-6
  const go=(angle,top=1,gain=2.7)=>{
    const gap=angle-a.keel-.093*a.turn-.14*a.steer
    return clamp(atan2(sin(gap),cos(gap))*gain,-top,top)
  }
  const toward=(x,z)=>atan2(x-a.x,a.z-z)
  let steer=0
  if(t>1.27&&a.hunt&&!a.outcome){
    steer=go(toward(a.destinationX,a.destinationZ),a.land>.5?.826:.98)
  }else if(t>2&&t<28.9){
    steer=go(-.753+.126*smooth(24.6,27.73),.63)
  }else if(t>=28.9&&t<37.1){
    steer=go(toward(-6.5,-224),.875)
  }else if(t>=37.1){
    const rail=1.21-3.19*pan(44.78,46.61,.82)+2.88*pan(46.57,48.76,.59)-5.53*smooth(49.55,51.85)
    const face=atan2(rail-a.u,10.28)
    steer=go(clamp(face,-1.18,1.17),.964,3.4)
  }
  const jump=[11.44,17.52,29.56,47.29].some(action)
  const look=-.437*pan(10.6,13.94,.7)-.397*pan(16.68,19.13,.63)+.492*pan(29.6,31.21,.71)-.34*pan(24.6,27.43,.93)-.642*pan(47.18,49.32,.81)
  const slow=t>=1.44&&t<2.15||t>=17.57&&t<18.484||t>=29.69&&t<31.32||t>=47.38&&t<49.19
  const view=t>34.14&&t<37.85?2:t>4.03&&t<5.72||t>41.84&&t<44.97?1:0
  const rear=t>2.43&&t<6.58
  const spin=a.freestyle&&a.airClock<.51?1:0
  const grab=Number(a.freestyle&&a.airClock<.79)
  return {gas:1,brake:0,steer,view,slow,look,rear,jump,spin,grab}
}
