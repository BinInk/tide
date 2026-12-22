import { slide } from './slide.ts'
import { clamp, fbm, mix, smooth } from '../core/math.ts'

const {abs,sin,cos,round,atan2,hypot,min,max}=Math

// Islands are defined in metres. The local chart is shared by the terrain
// mesh, water shoaling, foot placement, collision and the chase waypoints.
export const chartWidth=680,chartDepth=1680
export interface Island {
  id:number
  title:string
  x:number
  z:number
  rx:number
  rz:number
  scale:number
  theta:number
  lift:number
}
function island(id:number,title:string,x:number,z:number,rx:number,rz:number,theta:number,lift=1):Island {
  return {id,title,x,z,rx,rz,theta,scale:min(rx,rz),lift}
}
export const islands=[
  island(0,'花月湾',-83,-89,38,54,-.732),
  island(1,'白沙角',-54,-335,28,55,-.231,.81),
  island(2,'飞瀑岛',-95,-678,61,46,-.81,1.56),
  island(3,'海萤洲',-62,-903,26,42,.327,.72),
  island(4,'落霞湾',-91,-1165,54,59,.148,1.35),
  island(5,'双虹屿',-68,-1381,37,47,.267),
  island(6,'珊瑚环礁',137,63,44,35,.981,.83),
  island(7,'鲸歌湾',138,-262,62,48,1.315,1.3),
  island(8,'青岚岛',104,-821,38,71,1.155,1.42),
  island(9,'星砂洲',93,-1243,33,46,-1.373,.75),
  island(10,'风铃屿',-231,122,47,44,-1.561,1.18),
  island(11,'潮汐岛',306,-501,68,74,-.68,1.51),
  island(12,'琉璃洲',-306,-1034,44,52,.94,.91)
]

export const centerX=(c:Island,x:number)=>c.x+chartWidth*round((x-c.x)/chartWidth)
export const centerZ=(c:Island,z:number)=>c.z+chartDepth*round((z-c.z)/chartDepth)
export function shoreDistance(c:Island,x:number,z:number){
  const dx=x/c.rx,dz=z/c.rz
  const r=hypot(dx,dz)
  const a=atan2(dz,dx)
  const coast=.081*sin(3*a+.41)+.047*sin(5*a-1.39)+.029*cos(8*a+1.52)+.016*sin(13*a)
  return (1-r+coast*smooth(.37,.87,r))*c.scale
}
export function closest(x:number,z:number){
  let best=islands[0],gap=Infinity
  for(const c of islands){
    const dx=x-centerX(c,x),dz=z-centerZ(c,z)
    const d=(Math.sqrt((dx/c.rx)**2+(dz/c.rz)**2)-1)*c.scale
    if(d<gap){gap=d;best=c}
  }
  return best
}
export function beach(x:number,z:number,c=closest(x,z)){
  return shoreDistance(c,x-centerX(c,x),z-centerZ(c,z))
}
// A shallow wet shelf, raised berm, low central saddle and two outcrops
// on opposite sides. Keep a continuous path from every beach to the arch.
export function sandbar(c:Island,x:number,z:number,d=shoreDistance(c,x,z)){
  const base=d*.116
  if(d<-.81)return base
  const u=x*cos(c.theta)+z*sin(c.theta)
  const v=z*cos(c.theta)-x*sin(c.theta)
  const dune=fbm(x*.161+51,z*.161+8,3)
  const high=fbm(x*.052-17,z*.052+47,4)
  const approach=smooth(5,17,d)
  const trail=smooth(2.87,9.4,abs(u))*(1-smooth(.51,.9,abs(v/c.rz)))
  const knoll=1.3+.93*Math.sin(x*.171-z*.076+.68)+high*.76
  const rise=approach*(1.29+.79*high+trail*knoll*1.46)
  const flat=mix(1,.58,approach)
  return min(base,1.863)*flat+c.lift*rise+smooth(-.754,6.9,d)*(.077*dune+.103*high)+.066*sin(.57*u-.436*v)*smooth(.133,5.1,d)
}
export function ground(x:number,z:number,c=closest(x,z)){
  return sandbar(c,x-centerX(c,x),z-centerZ(c,z))
}
export function localPoint(c:Island,u:number,v:number,x=c.x,z=c.z){
  return {x:x+u*cos(c.theta)-v*sin(c.theta),z:z+v*cos(c.theta)+u*sin(c.theta)}
}
export function portal(c:Island,x=c.x,z=c.z){
  return localPoint(c,0,-.493*c.scale,x,z)
}
export function pearl(c:Island,side:number,x=c.x,z=c.z){
  return localPoint(c,side*c.scale*(side<0?.522:.577),(.387+.068*side)*c.scale,x,z)
}
export interface Obstacle {x:number;z:number;r:number;h:number;kind:'trunk'|'rock'|'arch'}
export const obstacles=islands.map(()=>[] as Obstacle[])
export function collide(c:Island,x:number,z:number,height:number,vx=0,vz=0){
  const r=.254,margin=min(1.27,hypot(vx,vz)*21.46)
  const cx=centerX(c,x),cz=centerZ(c,z)
  let dx=x-cx,dz=z-cz
  if(abs(dx)<c.rx*1.27&&abs(dz)<c.rz*1.27){
    for(const o of obstacles[c.id]){
      let qx=dx-o.x,qz=dz-o.z
      // Let a foot slide over the rounded top of a rock. A hard height
      // test would eject the runner sideways on the first landing frame.
      const reach=(o.r+r)*(o.kind==='rock'?1-smooth(0,o.h,height):1)
      if(height>o.h||abs(qx)>=reach+margin||abs(qz)>=reach+margin)continue
      let d=hypot(qx,qz)
      if(d>.001&&d<reach+margin&&margin>0){
        const pass=slide(vx,vz,qx/d,qz/d,d-reach,margin)
        if(pass){
          dx+=pass.x;dz+=pass.z
          qx+=pass.x;qz+=pass.z
          vx+=pass.x;vz+=pass.z
          d=hypot(qx,qz)
        }
      }
      if(d>=reach)continue
      const push=o.kind==='rock'?min(reach-d,.059):reach-d
      dx+=d>1e-8?qx*push/d:push
      dz+=d>1e-8?qz*push/d:0
    }
  }
  return {x:cx+dx,z:cz+dz}
}

// File-local CPU/GPU pair. Mesh and contact samples match at the wet edge.
// Only the few nearest island charts can contribute to a nearby fragment.
export const shoreGLSL=`
  uniform vec4 coasts[5];
  float beachDistance(vec2 p){
    float best=-75.;
    for(int i=0;i<5;i++){
      vec4 c=coasts[i];
      vec2 q=(p-c.xy)/c.zw;
      float r=length(q);
      if(r<2.38){
        float a=atan(q.y,q.x+.00001);
        float edge=.081*sin(3.*a+.41)+.047*sin(5.*a-1.39)+.029*cos(8.*a+1.52)+.016*sin(13.*a);
        best=max(best,(1.-r+edge*smoothstep(.37,.87,r))*min(c.z,c.w));
      }
    }
    return best;
  }
`
export function nearestCharts(x:number,z:number){
  return islands.map(c=>{
    const cx=centerX(c,x),cz=centerZ(c,z)
    return {c,x:cx,z:cz,gap:hypot(x-cx,z-cz)-max(c.rx,c.rz)}
  }).sort((a,b)=>a.gap-b.gap)
}
export const sandMix=(distance:number)=>clamp((distance+2.24)/4.67)

// Preserve approach corridors to either pearl and a second route from
// each side of the grove to its central moon gate.
export function islandPath(c:Island,x:number,z:number){
  const a=pearl(c,-1,0,0),b=pearl(c,1,0,0),m=portal(c,0,0)
  function path(p:typeof a,q:typeof a){
    const dx=q.x-p.x,dz=q.z-p.z
    const k=clamp(((x-p.x)*dx+(z-p.z)*dz)/(dx*dx+dz*dz))
    return hypot(p.x+k*dx-x,p.z+k*dz-z)
  }
  const enter={x:c.rx*1.24,z:c.id===0?c.rz*.507:c.rz*.046}
  return min(path(a,b),path(a,m),path(b,m),path(b,enter),path(a,{x:-c.rx*1.14,z:c.rz*.549}),
    abs(x*cos(c.theta)+z*sin(c.theta)))
}
