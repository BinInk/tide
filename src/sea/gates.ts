import { chartDepth, chartWidth } from '../cove/shore.ts'

// Sundown passages face the local channel between the islands. The
// rings can be crossed from either side and are charted at sea level.
export const lights=[
  [61,-163,-.36],[-199,-224,.89],[-82,-506,-.71],[183,-366,1.03],
  [237,-688,.241],[-213,-848,-1.32],[-1,-1027,.51],[248,-1129,-1.06],
  [-229,-1296,.77],[79,-1448,-.493],[-123,-1572,1.18],[281,-96,.31]
].map(([x,z,yaw],id)=>({x,z,id,yaw,nx:Math.sin(yaw),nz:Math.cos(yaw)}))

export function gateImage(c:typeof lights[number],x:number,z:number){
  return {x:c.x+chartWidth*Math.round((x-c.x)/chartWidth),z:c.z+chartDepth*Math.round((z-c.z)/chartDepth)}
}
export function nearestLight(x:number,z:number){
  let best=Infinity,chosen=lights[0],cx=0,cz=0
  for(const c of lights){
    const dx=x-c.x,dz=z-c.z
    const rx=dx-chartWidth*Math.round(dx/chartWidth),rz=dz-chartDepth*Math.round(dz/chartDepth)
    const d=rx*rx+rz*rz
    if(d<best){chosen=c;cx=x-rx;cz=z-rz;best=d}
  }
  return {x:cx,z:cz,gate:chosen,distance:Math.sqrt(best)}
}
