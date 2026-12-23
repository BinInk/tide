// A recorded route through one seeded set. Only regular player commands
// are issued after launch. The same route drives the stills and the film.
export const rushSeed=243
export const rushSeconds=24.32
export function ride(t,a){
  const ramp=x=>{const f=Math.min(1,Math.max(0,x));return f*f*(3-2*f)}
  const ease=(left,right,width=.24)=>ramp((t-left)/width)*ramp((right-t)/width)
  // Commit to the two walls by hand. Between them, jump the unbroken
  // kicker and carve through a pair of drifting feathers.
  const after=a.laps===1&&a.rides===1
  let steer=0
  if(a.locked)steer=a.waveSide
  else if(after&&a.celebrate>.928)steer=-a.waveSide*.517
  else if(a.laps&&a.feather>.002&&!a.featherHit&&!a.freestyle&&a.waveAlong< -33){
    const error=Math.atan2(a.featherX-a.x,a.z-a.featherZ)-a.keel-.087*a.turn
    steer=Math.min(.46,Math.max(-.46,error*3.83))
  }
  const jump=after&&!a.primed&&!a.freestyle&&!a.touchdown&&a.celebrate>0&&a.waveAlong>a.waveSpan+1.4
  const look=.229*ease(6.3,7.77,.51)
  const view=t>=11.9&&t<14.41?2:t>=.94&&t<2.405||t>=15.07&&t<18.93?1:0
  return {gas:1,steer,jump,slow:false,look,view,brake:0,rear:t>21.44,spin:0,grab:0}
}

// A second, short ride in real time. Two lens changes before the
// pickup put the camera in the rider's frame all the way over the lip.
export const headSeed=657
export const headSeconds=11
export function firstPerson(t,a){
  const view=t<.24?0:t<.42?1:2
  const steer=a.locked?a.waveSide:a.laps&&a.celebrate>.927?-.52:0
  return {gas:1,steer,jump:Math.round(t*60)===382,slow:false,look:0,view,brake:0,rear:false}
}
