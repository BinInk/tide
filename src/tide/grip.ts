import * as T from 'three'
import { smooth } from '../core/math'
import { v3 } from '../world/graphics'

// The wrist and the palm use board coordinates, +x pointing out over
// the near rail. The thumb stays on top, the other fingers fold underneath.
export const palmRotation=new T.Quaternion().setFromEuler(new T.Euler(-.233,.083,-.389,'YXZ'))
export const wristPoint=v3(.263,.158,.023)
export function hookDigits(p:T.Vector3,n:T.Vector3){
  const h=-p.y
  if(h<.046)return
  if(p.z<-.068&&h<.12&&p.x<-.016){
    const pinch=smooth(.054,.095,h)*smooth(-.017,-.029,p.x)
    p.x-=.009*pinch
    p.y-=.0039*pinch
    return
  }
  if(h<.102)return
  const little=smooth(.006,.022,p.z)
  const index=smooth(-.047,-.064,p.z)
  const x=.012-.009*little-.005*index
  function flex(k:number,radians:number){
    const a=radians*smooth(k-.012,k+.01,h),c=Math.cos(a),s=Math.sin(a)
    const dx=p.x-x,dy=p.y+k
    p.x=x+c*dx+s*dy;p.y=-k-s*dx+c*dy
    const nx=n.x
    n.x=c*nx+s*n.y;n.y=-s*nx+c*n.y
  }
  // Distal to proximal, with a gentle fall-off across each knuckle.
  flex(.186-.016*little,.39)
  flex(.166-.011*little,.775)
  flex(.136-.004*little,.387)
  p.y+=.0013*(index-little)*smooth(.148,.185,h)
  p.z-=.193*(p.z+.021)*smooth(.107,.184,h)
}

// Relax the four fingers into the palm while running. Both hands are
// evaluated in the same local right-handed frame and mirrored back.
export function relaxedDigits(p:T.Vector3,n:T.Vector3){
  const h=-p.y
  if(h<.039)return
  // Oppose the thumb from the base of the palm, fading through the
  // webbing. Its tip is shorter than the other fingers in the bind pose.
  const thumb=smooth(-.047,-.075,p.z)*smooth(.002,-.015,p.x)*smooth(.128,.103,h)
  function acrossPalm(pivotY:number,pivotZ:number,angle:number){
    const c=Math.cos(angle),s=Math.sin(angle)
    const y=p.y-pivotY,z=p.z-pivotZ,ny=n.y
    p.y=pivotY+c*y-s*z;p.z=pivotZ+s*y+c*z
    n.y=c*ny-s*n.z;n.z=s*ny+c*n.z
  }
  function curl(pivotX:number,pivotY:number,angle:number){
    const c=Math.cos(angle),s=Math.sin(angle)
    const x=p.x-pivotX,y=p.y-pivotY,nx=n.x
    p.x=pivotX+x*c+y*s;p.y=pivotY+y*c-x*s
    n.x=nx*c+n.y*s;n.y=n.y*c-nx*s
  }
  if(thumb>0){
    const t=thumb*smooth(.039,.081,h)
    acrossPalm(-.081,-.091,-.57*thumb*smooth(.068,.098,h))
    acrossPalm(-.031,-.057,-.596*t)
    curl(-.02,-.031,.399*t)
  }
  const small=smooth(-.042,.012,p.z)
  function bend(pivot:number,radians:number){
    const t=smooth(pivot-.019,pivot+.019,h)*(1-thumb)
    curl(.011,-pivot,t*radians)
  }
  bend(.166-.016*small,.614)
  bend(.139-.009*small,1.025)
  bend(.103-.009*small,.839+.11*small)
  p.z-=.296*(p.z+.034)*smooth(.081,.154,h)*(1-thumb)
}

