// Each chapter is a fresh play from the same spawn. No position, velocity,
// clock or wave overrides. The returned inputs can all be made on a keyboard.
// The two free-sea recordings cross the launch shoal at different
// angles. One misses the feather, the other catches it at full speed.
export const trimSeed=1004
export const boostSeed=2
export const chapters=[
  {id:'straight',title:'贴着浪底穿过去',seed:243,practice:true,from:2.43,seconds:4.03},
  {id:'ease',title:'松开方向，自然回落',seed:243,practice:true,from:3.29,seconds:4.55},
  {id:'cut',title:'反打方向，压板下切',seed:243,practice:true,from:3.29,seconds:4.23},
  {id:'slow',title:'速度不够，滑回浪底',seed:trimSeed,from:3.68,seconds:4.77},
  {id:'low',title:'低处点按空格起跳',seed:trimSeed,from:3.84,seconds:4.32},
  {id:'high',title:'冲到浪唇，起跳抓板',seed:trimSeed,from:3.84,seconds:6.91},
  {id:'portrait',title:'初晴',seconds:3.22}
]
export function carveControls(id){
  let cut=false,jumped=false
  return (t,a)=>{
    const riding=!!a.locked
    const q=a.coil*a.waveSide
    const cutback=id==='ease'||id==='cut'
    const launch=id==='low'||id==='high'
    if(cutback&&riding&&q>.65)cut=true
    const jump=launch&&riding&&!jumped&&q>(id==='low'?.53:1.51)
    if(jump)jumped=true
    const steer=!riding||id==='straight'?0:!cut?a.waveSide:id==='ease'?0:-a.waveSide
    const trick=id==='high'&&!!a.freestyle&&jumped
    const u=a.airClock
    const flip=Number(trick&&u>.063&&u<.426)
    const grab=Number(jump||a.primed||id==='low'&&a.freestyle&&u<.185||trick&&u<.675)
    const slow=cutback&&riding&&a.railTime<1.09||
      id==='high'&&(riding&&q>.44||trick&&u<.53)
    const gas=Number(id!=='slow'||!a.rides||!riding)
    return {gas,brake:0,steer,spin:steer,flip,cork:0,grab,jump,slow,look:0,view:0,rear:false}
  }
}
