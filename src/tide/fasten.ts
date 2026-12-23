import * as T from 'three'
import { smooth, TAU } from '../core/math'

// Fit the trim to the actual bind mesh once. A ray returns the surface
// and its interpolated spine/neck weights, including the transition over
// the shoulder blades. No queries against the posed mesh during play.
function fitting(shell:T.BufferGeometry,scale:number){
  const attrs=shell.attributes,tri=shell.index!.array
  const rest=Array.from({length:attrs.position.count},(_,i)=>
    new T.Vector3().fromBufferAttribute(attrs.position,i).divideScalar(scale))
  const slices:number[][]=Array.from({length:50},()=>[])
  const level=(y:number)=>Math.floor((y-.09)*100)
  for(let j=0;j<tri.length;j+=3){
    const a=rest[tri[j]],b=rest[tri[j+1]],c=rest[tri[j+2]]
    if(Math.min(Math.abs(a.x),Math.abs(b.x),Math.abs(c.x))>.117)continue
    const lo=Math.max(0,level(Math.min(a.y,b.y,c.y)))
    const hi=Math.min(49,level(Math.max(a.y,b.y,c.y)))
    for(let k=lo;k<=hi;k++)slices[k].push(j)
  }
  const ray=new T.Ray(),hit=new T.Vector3(),bary=new T.Vector3()
  return (h:number,azimuth=0,x=0)=>{
    ray.origin.set(x,h-.85,-.023)
    ray.direction.set(Math.sin(azimuth),0,Math.cos(azimuth))
    const point=new T.Vector3()
    let depth=1,index=-1
    for(const j of slices[level(ray.origin.y)]){
      if(ray.intersectTriangle(rest[tri[j]],rest[tri[j+1]],rest[tri[j+2]],false,hit)){
        const d=hit.distanceTo(ray.origin)
        if(d<depth){index=j;depth=d;point.copy(hit)}
      }
    }
    if(index<0)throw Error('Missing suit surface at '+h)
    T.Triangle.getBarycoord(point,rest[tri[index]],rest[tri[index+1]],rest[tri[index+2]],bary)
    const blend=[0,0,0,0]
    for(let k=0;k<3;k++){
      const i=tri[index+k]
      for(let j=0;j<4;j++){
        const id=attrs.boneNumber.array[i*4+j]
        if(id<4)blend[id]+=bary.getComponent(k)*attrs.ratio.array[i*4+j]/255
      }
    }
    const sum=blend[0]+blend[1]+blend[2]+blend[3]
    for(let i=0;i<4;i++)blend[i]/=sum
    return {point,blend}
  }
}

type Fit=ReturnType<ReturnType<typeof fitting>>
const {sin,cos}=Math
export function fasten(shell:T.BufferGeometry,scale:number){
  const fit=fitting(shell,scale)
  const pos:number[]=[],ratio:number[]=[],detail:number[]=[],index:number[]=[],bones:number[]=[]
  function section(rows:number,sides:number,material:number,build:(u:number,v:number)=>Fit){
    const start=pos.length/3
    for(let i=0;i<=rows;i++)for(let j=0;j<sides;j++){
      const u=i/rows
      const {point,blend}=build(u,TAU*j/sides)
      point.multiplyScalar(scale).toArray(pos,pos.length)
      ratio.push(...blend)
      bones.push(0,1,2,3)
      detail.push(material,u)
      if(i===rows)continue
      const a=start+i*sides+j,b=start+i*sides+(j+1)%sides
      index.push(a,b,a+sides,b,b+sides,a+sides)
    }
  }
  // Rolled neoprene. Dip towards the throat and turn the edging back
  // into the neck so the collar reads from either side and from above.
  section(18,88,2,(u,v)=>{
    const r=.00249+.00146*sin(2.7*u)+.00141*Math.exp(-(((u-.86)*11)**2))
      -.0049*(smooth(.91,1,u)+smooth(.14,0,u))
    const h=1.382+.029*u-.0078*smooth(.04,-.97,cos(v))
    const q=fit(h,v)
    const b=.368+.341*u-.068*cos(v)
    q.blend[2]=1-b;q.blend[3]=b
    q.blend[0]=q.blend[1]=0
    q.point.x+=sin(v)*r
    q.point.z+=cos(v)*r
    return q
  })
  // A closed cross section along the spine. The path is always sampled
  // in the upward direction to maintain a consistent outer winding.
  function tube(material:number,rows:number,sides:number,shape:(u:number)=>[number,number,number,number,number]){
    section(rows,sides,material,(u,v)=>{
      const [x,y,depth,width,radius]=shape(u)
      const q=fit(y,0,x)
      q.point.x+=width*sin(v)
      q.point.z+=depth+radius*cos(v)
      return q
    })
  }
  for(const sign of [-1,1]){
    tube(3,62,9,u=>[sign*.00596,.967+u*.397,.00118,.00251,.00218])
  }
  tube(4,64,10,u=>[0,.968+u*.39,.00158,.00318,.00231])
  // The brass slider carries a short leash of folded red webbing.
  tube(5,14,16,u=>[0,1.342+.022*u,.00476,.0093*(.031+.969*sin(Math.PI*u)**.29),.00561*sin(Math.PI*u)])
  for(const sign of [-1,1]){
    tube(5,24,10,u=>[sign*.00593*sin(Math.PI*u)**.33+.0054*(1-u),1.32+.032*u,.0104+.0035*u,.00164,.00172])
  }
  tube(6,30,12,u=>[.0054+.0078*(1-u)+.00196*sin(u*5.89),1.263+.064*u,.0064+.0064*u,
    .00649*(.063+.937*sin(Math.PI*u)**.139),.00261])
  const geo=new T.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('boneNumber',new T.Uint8BufferAttribute(bones,4))
  geo.setAttribute('ratio',new T.Float32BufferAttribute(ratio,4))
  geo.setAttribute('detail',new T.Float32BufferAttribute(detail,2))
  const zero=new T.BufferAttribute(new Float32Array(pos.length),3)
  for(const key of ['hooked','flex','relaxed','uncurl'])geo.setAttribute(key,zero)
  geo.computeVertexNormals()
  return geo
}
