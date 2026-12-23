import {Euler,Quaternion,Vector3} from 'three'
import type { SurfState } from '../levels/wave.ts'
import { smooth } from '../core/math.ts'

// The body, board and both hands rotate in the frame of the take-off
// heading. Keeping the pivot close to the pelvis lets the knees pull up
// to the chest without making the rider orbit around the board fins.
const basis=new Euler(),q=new Quaternion(),reference=new Quaternion()
const up=new Vector3(0,1,0)
export function centre(a:SurfState){
  return .61-.089*a.grab+.032*a.tweak
}
export function airFrame(a:SurfState,out:Quaternion){
  return out.setFromEuler(basis.set(a.flip,a.spin-a.yaw,a.cork,'YXZ'))
    .multiply(q.setFromAxisAngle(up,a.yaw))
}
export const nose=(a:SurfState)=>a.pitch*(1-.73*a.air*a.freestyle)+.028+
  (.573-.127*a.freestyle)*a.trick+.11*a.tweak
export const bank=(a:SurfState)=>a.roll*(1-.84*a.air)-.122*a.lean+
  (.239-.146*a.freestyle)*a.air+.162*a.grab*a.freestyle-.109*a.tweak

// Compare the full board frame with the tangent of the moving surface.
// A sideways skid and a nose dive can have the same rail angle. Using
// only the two normals would give the former a perfect score.
export function approachError(a:SurfState,spin:number,flip:number,cork:number){
  const h=q.setFromEuler(basis.set(flip,spin,cork,'YXZ'))
  h.multiply(reference.setFromEuler(basis.set(nose(a),0,bank(a),'YXZ')))
  // Project the expected recovery of the knees and the near rail into
  // the touchdown. The last samples measure the actual water bank.
  const horizon=smooth(.34,.02,a.timeLeft)
  const targetPitch=(1-horizon)*nose(a)+horizon*(a.waterPitch+.034)
  const targetBank=(1-horizon)*bank(a)+horizon*a.waterBank
  reference.setFromEuler(basis.set(targetPitch,0,targetBank,'YXZ'))
  return h.angleTo(reference)
}

// The board is also level at takeoff. Suppress the first crossing until
// the rider has actually turned, so "release" never means "just started".
export function cleanContact(a:SurfState,rate:number){
  return a.alignment>.867&&a.approach<.298&&rate<2.96
}
export function trimCue(a:SurfState){
  const rate=Math.hypot(a.flipRate,a.yawRate,a.corkRate)
  const turn=Math.max(Math.abs(a.flip),Math.abs(a.spin),Math.abs(a.cork))
  if(a.airClock<.132&&turn<.087)return 'start'
  if(cleanContact(a,rate))return 'set'
  if(turn>Math.PI&&rate>3.6&&a.approach<1.21&&a.timeLeft>=.325)return 'open'
  return 'turn'
}

