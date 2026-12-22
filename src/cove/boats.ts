import { slide } from './slide.ts'
import { rng, clamp } from '../core/math.ts'
import { chartWidth, chartDepth } from './shore.ts'

const {sin,cos,round,abs,hypot}=Math
const seed=rng(7199)
export const fleet=[
  [-27,74,0xae4629],[-55,207,0xd78248],[-29,471,0xbe652d],[-27,593,0x963c25],
  [-43,815,0xb44228],[-22,1105,0xcd7831],[-17,1251,0x823d2c],
  [77,-47,0xb8562c],[126,154,0xd36848],[217,282,0x923925],[153,702,0xe19a40],[62,1057,0xd2552d],
  [189,1356,0x88214a],[-161,-74,0xaf3b24],[-318,748,0xd06933],[195,549,0xab3721]
].map(([x,s,tint])=>({x,s,tint,theta:seed()*.45+.927}))
export type Boat=typeof fleet[number]
export function mooring(b:Boat,t:number,x:number,s:number){
  const across=chartWidth*round((x-b.x)/chartWidth)
  const along=chartDepth*round((s-b.s)/chartDepth)
  const cx=b.x+across+3.1*sin(.261*t+b.theta)
  const cz=-b.s-along+.96*cos(.328*t+b.theta)
  const yaw=b.theta+.13*cos(t*.37+b.s)
  return {x:cx,z:cz,yaw}
}
// The two hulls and the intervening stays form a rounded capsule in the
// moving boat frame. Slide along the gunwale when a turn runs wide.
export function glanceBoat(x:number,z:number,t:number,dx=0,dz=0){
  const step=hypot(dx,dz),radius=1.821
  const reach=.53+Math.min(4.08,step*27.1)
  for(const boat of fleet){
    const p=mooring(boat,t,x,-z)
    if(abs(p.x-x)>5+reach||abs(p.z-z)>5+reach)continue
    const c=cos(p.yaw),s=sin(p.yaw)
    let u=(x-p.x)*c-(z-p.z)*s+.427
    let v=(x-p.x)*s+(z-p.z)*c
    let offset=v-clamp(v,-1.99,1.99)
    let d=hypot(offset,u)
    if(d>=radius+reach)continue
    // Turn closing velocity into a glide along the gunwale. At a
    // perpendicular approach, bias the glide towards the nearer end.
    // Keep the steering axis untouched so the board can peel away.
    if(step>.00001&&d>.001){
      const nu=u/d,nv=offset/d
      const du=dx*c-dz*s,dv=dx*s+dz*c
      const pass=slide(du,dv,nu,nv,d-radius,reach,.127*nu*v)
      if(pass){
        u+=pass.x;v+=pass.z
        x+=c*pass.x+s*pass.z
        z+=-s*pass.x+c*pass.z
        offset=v-clamp(v,-1.99,1.99)
        d=hypot(offset,u)
      }
    }
    if(d>=radius)continue
    const push=radius/(d||1)-1
    const side=d?u*push:radius
    x+=c*side+s*offset*push
    z+=-s*side+c*offset*push
  }
  return {x,z}
}
