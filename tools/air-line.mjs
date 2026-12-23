// Use real input times for each trick. A higher, longer launch should
// leave more time to spot the landing, not hold a turn for longer.
export const airSeed=12
export const airSeconds=21.2

export function line(t,a){
  const jump=!!a.locked&&!a.primed&&a.coil*a.waveSide>1.53
  const steer=a.locked?a.waveSide:0
  const n=a.pops,f=a.airClock
  const elapsed=f*a.timeLeft/Math.max(.00001,1-f)
  const air=a.freestyle&&n<=3
  let flip=0,cork=0,spin=0
  const grab=Number(air&&f<.825)
  const tweak=Number(grab&&n===1&&f<.75)
  const slow=!!(air&&f>.21&&f<.342)
  if(air){
    if(n===1&&elapsed>.127&&elapsed<.769)flip=-1
    if(n===2){
      if(elapsed>.061&&elapsed<.776)spin=-1
      if(elapsed>.147&&elapsed<.852)cork=-1
    }
    if(n===3&&elapsed>.046&&elapsed<1.381)flip=1
  }
  return {gas:1,brake:0,steer,jump,spin,flip,cork,grab,tweak,slow,view:0,look:0,rear:false}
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
