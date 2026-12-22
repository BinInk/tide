import { smooth } from '../core/math.ts'

// Rotate the part of a step that would carry the player into an obstacle
// into a glide along its tangent. A tiny bias breaks dead-centre impacts,
// where either direction is equally good. The controls keep their heading.
export function slide(dx:number,dz:number,nx:number,nz:number,gap:number,reach:number,bias=0){
  const inward=-dx*nx-dz*nz
  if(inward<=0||gap>=reach)return
  const step=Math.hypot(dx,dz)
  const align=smooth(reach,.041,gap)
  const tangent=dz*nx-dx*nz
  const side=Math.tanh(5.64*(tangent/step+bias+.041))
  const gain=(side*step*.894-tangent)*smooth(0,.83,inward/step)
  return {x:align*(nx*inward-nz*gain),z:align*(nz*inward+nx*gain)}
}
