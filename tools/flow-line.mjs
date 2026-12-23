// Held keyboard inputs sampled at 60 Hz, starting from a fresh free surf.
// W stays down. The camera and time scale stay on their defaults.
export const flowSeed=287
export const flowSeconds=18.35
export function flowRide(t){
  const f=Math.round(t*60)
  const held=(a,b)=>Number(f>=a&&f<b)
  // Right wall, steer back towards the new opening, left loop, right wall and a final spin.
  const turn=held(203,253)+held(385,413)-held(497,638)+held(650,684)-held(722,756)+held(824,882)-held(888,931)
  const jump=held(248,249)+held(876,877)
  const flip=-held(261,300)
  const cork=-held(892,934)
  const grab=held(248,343)+held(876,959)
  const tweak=held(253,343)
  return {gas:1,brake:Number(flip<0),steer:Math.max(-1,Math.min(1,turn+cork)),spin:turn,flip,cork,grab,tweak,jump:!!jump,slow:false,look:0,view:0,rear:false}
}
