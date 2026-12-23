// A continuous free surf. All three launches use normal controls, with
// the same slow-motion and glance inputs available on the keyboard.
export const airSeed=127
export const airSeconds=27.6

export function line(t,a){
  const ramp=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
  const arc=(x,l,r,b)=>ramp((x-l)/b)*ramp((r-x)/b)
  const n=a.pops,u=a.airClock
  const jump=a.locked&&!a.primed&&a.coil*a.waveSide>1.53
  const steer=a.locked?a.waveSide:0
  let flip=0,cork=0,spin=0,grab=0,tweak=0,slow=false,look=0
  if(a.freestyle){
    if(n===1){
      flip=u>.079&&u<.431?-1:0
      grab=Number(u<.677);tweak=grab
      slow=u>.105&&u<.412
      look=.283*arc(u,.054,.63,.191)
    }else if(n===2){
      cork=u>.03&&u<.41?-1:0
      spin=u>.171&&u<.55?-1:0
      grab=Number(u<.819)
      slow=u>.19&&u<.351
      look=.84*ramp((u-.028)/.144)*ramp((.71-u)/.222)
    }else{
      flip=u>.023&&u<.735?1:0
      grab=Number(u<.81)
      slow=u>.188&&u<.437
      look=.49*arc(u,.009,.763,.211)
    }
  }
  const view=t>18.28&&t<22.31?2:t>.86&&t<2.91||n===1&&!a.freestyle&&!a.celebrate||n===2&&a.freestyle?1:0
  return {gas:1,brake:0,steer,jump,spin,flip,cork,grab,tweak,slow,look,view,rear:false}
}

// Follow one crest in world space from the line-up through the whitewater.
export const reefSeed=657
export const reefSeconds=9.6
export function observe(t,a){
  const jump=!!a.locked&&a.coil*a.waveSide>1.52&&!a.primed
  const grab=Number(a.freestyle&&a.airClock<.78)
  const flip=Number(a.freestyle&&a.airClock<.365)
  return {gas:1,brake:0,steer:a.locked?a.waveSide:0,jump,grab,flip,slow:false,look:0,view:0,rear:false}
}
