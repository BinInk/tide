import * as T from 'three'
import { geometry, make, type Mat, type Node, v3 } from '../world/graphics'
import { clamp, PI, TAU } from '../core/math'

// [height, half width, half depth, depth offset]. Rings sweep upward around the Y axis.
export type Slice=[number,number,number,number?]
export function shell(node:Node,m:Mat,profile:Slice[],fold=0,n=24) {
  const vertices:number[]=[],uv:number[]=[],index:number[]=[],color:number[]=[]
  const last=profile.length-1
  const tex=m instanceof T.MeshPhongMaterial && m.vertexColors
  profile.forEach(([y,rx,rz,cz=0],i)=>{
    for(let j=0;j<n;j++){
      const a=j*TAU/n
      const x=Math.cos(a),z=Math.sin(a)
      const t=y*25+1.35*Math.sin(3*a-y*4)+.24*Math.sin(a*6)
      const crease=.73*Math.sin(t)+.28*Math.sin(t*2.1)+.36*Math.cos(7*a+y*19)
      const wrinkle=fold*crease
      vertices.push(rx*x*(1+wrinkle),y+fold*.023*Math.sin(a*3+2*y),cz+rz*z*(1+wrinkle))
      uv.push(j/n,i/last)
      if(tex) {
        const ao=(.88+.12*Math.sin(i/last*PI))*clamp(1+wrinkle*1.85,.76,1.09)
        color.push(ao,ao,ao)
      }
      if(i<last){
        const b=i*n+j,c=i*n+(j+1)%n
        index.push(b,b+n,c,c,b+n,c+n)
      }
    }
  })
  for(let i=1;i<n-1;i++) {
    const j=last*n
    index.push(0,i,i+1,j,j+i+1,j+i)
  }
  return make(node,geometry(vertices,index,uv,tex?color:undefined),m)
}
export function cloth(hex:number, bright=false) {
  const m=new T.MeshPhongMaterial({color:hex,specular:bright?0x27232a:0x141520,shininess:bright?22:9,vertexColors:true})
  return m
}
// Closed form two bone IK. The hint selects the elbow/knee bending plane.
const line=v3(),axis=v3()
export function solve(joint:T.Vector3,start:T.Vector3,end:T.Vector3,pole:T.Vector3,upper:number,lower:number) {
  line.subVectors(end,start)
  const len=Math.max(.0001,line.length())
  line.divideScalar(len)
  const projection=(upper*upper+len*len-lower*lower)/(2*len)
  const dist=clamp(projection,.001,len-.001)
  const height=Math.sqrt(Math.max(.0001,upper*upper-dist*dist))
  axis.copy(pole).addScaledVector(line,-line.dot(pole)).normalize()
  joint.copy(start).addScaledVector(line,dist).addScaledVector(axis,height)
  return joint
}
// Forward ski tips, surfboard rocker and graphic stripes share this loft.
export function board(parent:Node,mat:Mat,slices:number[][],thickness:number,crown=0) {
  const verts:number[]=[],index:number[]=[],uv:number[]=[]
  for(let i=0;i<slices.length;i++){
    const [z,w,h]=slices[i]
    const points=[[-w,h-thickness],[-w,h],[0,h+crown],[w,h],[w,h-thickness],[0,h-thickness-crown]]
    for(let j=0;j<points.length;j++){
      const [x,y]=points[j]
      verts.push(x,y,z);uv.push((x/(w||1))*.5+.5,i/slices.length)
      if(i<slices.length-1) {
        const k=i*6+j,l=i*6+((j+1)%6)
        index.push(k,k+6,l,l,k+6,l+6)
      }
    }
  }
  const last=(slices.length-1)*6
  for(let j=1;j<5;j++)index.push(0,j,j+1,last,last+j+1,last+j)
  return make(parent,geometry(verts,index,uv),mat)
}

