import { smooth } from '../core/math.ts'
import type { SurfState } from '../levels/wave.ts'
import { beach } from '../cove/shore.ts'
import { chartU } from '../rush/field.ts'
import { sampleSea } from '../cove/water.ts'
import { field, localX, localZ, timeToClose } from './sets.ts'

// Every pickup is upstream of the only rideable lip. The glints share
// the wave clock and drift instead of following a player's heading.
// Sixteen entries cover the longest life at the pickup recovery rate.
export const spent=['spent0','spent1','spent2','spent3','spent4','spent5','spent6','spent7',
  'spent8','spent9','spent10','spent11','spent12','spent13','spent14','spent15'] as const
export function rememberGift(a:SurfState){
  for(let i=spent.length-1;i>0;i--)a[spent[i]]=a[spent[i-1]]
  a.spent0=a.giftId
}
export interface Gift {id:number,x:number,z:number,yaw:number,distance:number,fade:number}
export function gifts(a:SurfState,r=114){
  const options:Gift[]=[]
  for(const w of field(a.ocean,a.seaTime)){
    if(w.age<.1||w.breakage||Math.abs(localX(w.cx-a.x))>r+122||Math.abs(localZ(w.cz-a.z))>r+122)continue
    for(let j=0;j<2;j++){
      const left=timeToClose(w)
      if(left<.23||j&&w.heat<.63)continue
      const offset=-(35+8*Math.sin(w.phase*2.2)+j*(22+4*Math.sin(w.phase)))
      const v=.46*Math.sin(.79*w.age+w.phase)+j*(2.21*Math.cos(w.phase)-.72*w.side)
      const dx=localX(w.x+w.dx*offset-w.dz*v-a.x)
      const dz=localZ(w.z+w.dz*offset+w.dx*v-a.z)
      const sq=dx*dx+dz*dz
      if(sq>r*r)continue
      const id=w.id*2+j
      if(spent.some(k=>a[k]===id))continue
      const x=a.x+dx,z=a.z+dz
      const land=beach(x,z)
      if(land>=-6)continue
      const distance=Math.sqrt(sq)
      const fade=smooth(.1,1.19,w.age)*smooth(.23,1.19,left)*smooth(-6,-14,land)*smooth(114,68,distance)*a.reefBand
      if(fade>.005)options.push({id,x,z,distance,fade,yaw:w.yaw})
    }
  }
  return options.sort((a,b)=>a.distance-b.distance)
}
export function nearestGift(a:SurfState,dt:number){
  if(a.featherHit>0){
    a.featherHit=Math.max(0,a.featherHit-1.142*dt)
    a.feather=Math.max(0,a.feather-7.8*dt)
    if(a.featherHit)return
  }
  const g=gifts(a)[0]
  if(!g){a.feather=a.giftId=0;return}
  a.giftId=g.id;a.feather=g.fade;a.featherYaw=g.yaw
  a.featherX=g.x;a.featherZ=g.z
  a.featherU=chartU(g.x);a.featherS=-g.z
  a.featherY=sampleSea(a.featherU,a.featherS,a).y
}
