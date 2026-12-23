import { offshore } from './direction-line.mjs'
// Only the initial weather seed and the same inputs as a player. Neither
// take changes the world, timeline, board position or any individual crest.
export const seaSeed=1991
export const seaSeconds=64.2
export const lateSeconds=16.8
export function openRide(t,a){
  // Recorded stick changes at 60 Hz. X is the lateral input, Y the
  // throttle. A released key leaves the board on its current bearing.
  const keys=[
    // Next opening, left wall.
    [734,-1,0.2],[788,-0.866,0.2],[794,-0.371,0.2],[800,-0.184,0.2],[806,-0.091,0.2],[812,-0.046,0.2],
    [818,0,0.2],[842,0.042,0.2],[848,0.046,0.2],[854,0.049,0.2],[860,0.052,0.2],[866,0.054,0.2],
    [884,0.055,0.2],[890,0.053,0.2],[896,0.052,0.2],[902,0.033,0.2],[908,0,0.2],[926,0.029,0.2],
    [932,0,0.2],[944,0.026,0.2],[950,0,0.2],[962,0.027,0.2],[968,0,0.2],[980,0.028,0.2],
    [986,0,0.2],[998,0.031,0.2],[1004,0,0.2],[1010,0.027,0.2],[1016,0,0.2],[1028,0.031,0.2],
    [1034,0,0.2],[1040,0.029,0.2],[1046,0,0.2],[1052,0.029,0.2],[1058,0,0.2],[1064,0.029,0.2],
    [1070,0,0.2],[1076,0.029,0.2],[1082,0,0.2],[1088,0.031,0.2],[1094,0,0.2],[1100,0.032,0.2],
    [1106,0,0.2],[1112,0.034,0.2],[1118,0.026,0.2],[1124,0,0.2],[1130,0.032,0.2],[1136,0.027],
    [1142,0],[1148,0.032],[1154,0],[1160,0.031],[1166,0],[1190,-0.031],
    [1196,-0.028],[1202,-0.091],[1208,-0.172],[1214,-0.199],[1220,-0.227],[1226,-0.313],
    [1232,0],
    // Next opening, right wall.
    [1426,1],[1542,-1],[1584,-0.776],[1590,-0.314],[1596,-0.155],[1602,-0.09],
    [1608,-0.06],[1614,-0.045],[1620,-0.038],[1626,-0.035],[1632,-0.034],[1650,-0.033],
    [1656,-0.032],[1662,-0.03],[1668,-0.027],[1674,0],[1680,-0.031],[1686,0],
    [1692,-0.03],[1698,0],[1704,-0.027],[1710,0],[1800,-0.026],[1806,0],
    [1890,0.036],[1896,0.086],[1902,0.085],[1908,0.072],[1914,0.057],[1920,0.046],
    [1926,0.036],[1932,0.029],[1938,0],[1944,0.031],[1950,0],[1956,-0.067],
    [1962,-0.245],[1968,-0.666],[1974,-1],[2016,-0.729],[2022,-0.594],[2028,-0.625],
    [2034,-0.952],[2036,0],
    // Next opening, right wall.
    [2234,-1],[2306,-0.736],[2312,-0.304],[2318,-0.149],[2324,-0.081],[2330,-0.046],
    [2336,-0.027],[2342,0],[2402,-0.028],[2408,0],[2414,-0.031],[2420,0],
    [2426,-0.037],[2432,-0.032],[2444,-0.04],[2450,-0.058],[2456,-0.084],[2462,-0.114],
    [2468,-0.149],[2474,-0.186],[2480,-0.225],[2486,-0.266],[2492,-0.373],[2498,-0.484],
    [2504,-0.55],[2510,-0.581],[2516,-0.589],[2522,-0.577],[2528,-0.553],[2534,-0.521],
    [2540,-0.485],[2546,-0.449],[2552,-0.415],[2558,-0.395],[2564,-0.39],[2570,-0.387],
    [2576,-0.378],[2582,-0.362],[2588,-0.34],[2594,-0.313],[2600,-0.285],[2606,-0.257],
    [2612,-0.229],[2618,-0.204],[2624,-0.181],[2630,-0.161],[2636,-0.143],[2642,-0.129],
    [2648,-0.118],[2654,-0.112],[2660,-0.117],[2666,0],
    // Cross the beach and return to the sea.
    [2890,1],[2929,0],[3727,0],
  ]
  const n=a.pops,u=a.airClock
  const jump=!!a.locked&&!a.primed&&a.coil*a.waveSide>1.53
  const f=Math.round(60*t)
  let steer=t>=.34&&t<1.014?1:0,gas=1
  for(const [frame,x,y=1] of keys){
    if(frame>f)break
    steer=x;gas=y
  }
  if(a.locked)steer=a.waveSide
  const elapsed=u*a.timeLeft/Math.max(.00001,1-u)
  const held=(start,end)=>Number(elapsed>start&&elapsed<end)
  let flip=0,cork=0,spin=0
  const grab=Number(a.freestyle&&u<.82)
  const tweak=Number(grab&&(n===1||n===4))
  if(a.freestyle){
    if(n===1)flip=-held(.118,.769)
    if(n===2){
      cork=-held(.067,.775)
      spin=-held(.145,.854)
    }
    if(n===3)flip=held(.041,1.376)
    if(n===4)spin=held(.09,.714)
  }
  return {gas,brake:0,steer,jump,flip,cork,spin,grab,tweak,slow:false,look:0,view:0,rear:false}
}
export function tooLate(t){
  const steer=t>=.34&&t<1.014?1:0
  const gas=Number(t<2.42||t>=10.52)
  const brake=0
  return {gas,brake,steer,jump:false,slow:false,look:0,view:0,rear:false}
}

// A second free sail across the shoulder. No jump press. The loss of
// support launches the board, then all rotation comes from the stick.
export const crestSeed=545
export const crestSeconds=10.78
export function rideCrest(t,a){
  const u=a.airClock
  const steer=offshore(t)
  const spin=Number(a.freestyle&&u>.024&&u<.596)
  const grab=Number(a.freestyle&&u<.78)
  const slow=!!a.freestyle&&u>.132&&u<.635
  const look=0
  return {gas:1,steer,brake:0,jump:false,flip:0,cork:0,spin,grab,tweak:grab,slow,look,view:0,rear:false}
}
