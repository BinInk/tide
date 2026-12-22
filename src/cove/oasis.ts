import * as T from 'three'
import { fbm, rng, smooth, TAU } from '../core/math'
import { v3 } from '../world/graphics'
import { islandPath, obstacles, type Island, sandbar, shoreDistance, portal } from './shore'
import { coconut, understory, tussock, foliage, palmStart, palmEnd } from './flora'
import { basalt, geology } from './rock'

const {abs,hypot,cos,sin,floor,min}=Math

interface Placement{
  x:number;y:number;z:number
  yaw:number;roll:number
  width:number;height:number;depth:number;tint:number
}
// Compact each species' instance buffer around the player. Canopy
// shadows, reflections and colour passes then use the same placements.
type Update=(x:number,z:number,gap:number,view:T.Frustum,layers:T.Layers)=>void
function ranged(mesh:T.InstancedMesh,minRange:number,maxRange:number,fade=0):Update {
  mesh.computeBoundingSphere()
  const transforms=mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const tints=mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
  const data=transforms.array,colors=tints.array
  const original=data.slice(),pigment=colors.slice()
  const total=mesh.count
  // Bounds are in island space. Include the base of a shrinking plant
  // and the maximum sway of its leaves, even in an off-axis exposure.
  const bounds=new Float32Array(total*4)
  const sphere=new T.Sphere(),matrix=new T.Matrix4(),foot=v3()
  for(let i=0;i<total;i++){
    mesh.getMatrixAt(i,matrix)
    sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(matrix)
    sphere.expandByPoint(foot.setFromMatrixPosition(matrix))
    sphere.center.toArray(bounds,i*4);bounds[i*4+3]=sphere.radius+.673
  }
  const index=new Int32Array(total).fill(-1),scale=new Float32Array(total)
  const lo=minRange*minRange,hi=maxRange*maxRange
  return (x,z,gap,view,layers)=>{
    if(!mesh.layers.test(layers))return
    if(gap>maxRange+22||!view.intersectsSphere(mesh.boundingSphere!)){mesh.visible=false;return}
    let n=0,changed=false
    for(let i=0;i<total;i++){
      const p=i*16
      const d=(original[p+12]-x)**2+(original[p+14]-z)**2
      if(d<lo||d>=hi)continue
      sphere.center.fromArray(bounds,i*4);sphere.radius=bounds[i*4+3]
      if(!view.intersectsSphere(sphere))continue
      const size=fade?Math.fround(smooth(maxRange,maxRange-fade,Math.sqrt(d))):1
      if(size<.0001)continue
      if(index[n]!==i||size!==scale[n]){
        const dst=n*16
        for(let j=0;j<12;j++)data[dst+j]=original[p+j]*size
        for(let j=12;j<16;j++)data[dst+j]=original[p+j]
        for(let j=0;j<3;j++)colors[n*3+j]=pigment[i*3+j]
        index[n]=i;scale[n]=size;changed=true
      }
      n++
    }
    mesh.visible=n>0
    // Some updates may not have reached the GPU if the previous view
    // culled these instances. Upload the whole new prefix as it grows.
    if(changed||n>mesh.count){
      transforms.clearUpdateRanges();transforms.addUpdateRange(0,n*16)
      tints.clearUpdateRanges();tints.addUpdateRange(0,n*3)
      transforms.needsUpdate=tints.needsUpdate=true
    }
    mesh.count=n
  }
}
export class Oasis {
  private readonly kinds=[0,1,2,3,4]
  private readonly trees=this.kinds.map(n=>coconut(n))
  private readonly distant=this.kinds.map(n=>coconut(n,true))
  private readonly shrubs=[0,1,2,3].map(understory)
  private readonly rocks=[0,1,2].map(basalt)
  private readonly grass=tussock()
  private readonly leaves
  private readonly closeTree
  private readonly farTree
  private readonly lava
  private readonly point=v3()
  private readonly orientation=new T.Quaternion()
  private readonly angles=new T.Euler()
  private readonly size=v3()
  private readonly matrix=new T.Matrix4()
  private readonly color=new T.Color()
  private zones:Update[][]=[]
  private readonly view=new T.Frustum()
  private readonly local=new T.Matrix4()
  constructor(uniforms:Record<string,T.IUniform>){
    this.leaves=foliage(uniforms)
    this.closeTree=foliage(uniforms,1)
    this.farTree=foliage(uniforms,2)
    this.lava=geology(uniforms)
  }
  private instances(parent:T.Group,source:T.BufferGeometry,places:Placement[],material:T.Material,cast=true,mirror=true){
    if(!places.length)return
    const mesh=new T.InstancedMesh(source,material,places.length)
    for(let i=0;i<places.length;i++){
      const obj=places[i]
      this.point.set(obj.x,obj.y,obj.z)
      this.orientation.setFromEuler(this.angles.set(0,obj.yaw,obj.roll,'YXZ'))
      this.size.set(obj.width,obj.height,obj.depth)
      mesh.setMatrixAt(i,this.matrix.compose(this.point,this.orientation,this.size))
      mesh.setColorAt(i,this.color.setRGB(obj.tint,obj.tint*.943+.064,obj.tint*1.06))
    }
    if(mirror)mesh.layers.enable(1)
    if(cast)mesh.layers.enable(2)
    parent.add(mesh)
    return mesh
  }
  plant(g:T.Group,c:Island){
    const r=rng(487141+c.id*8473)
    const palms=this.trees.map(()=>[] as Placement[])
    const plants=this.shrubs.map(()=>[] as Placement[])
    const stones=this.rocks.map(()=>[] as Placement[])
    const grass:Placement[]=[]
    const blocks=obstacles[c.id]
    blocks.length=0
    const area=c.rx*c.rz
    const free=(x:number,z:number,radius:number)=>{
      for(const o of blocks)if(abs(o.x-x)<o.r+radius&&hypot(o.x-x,o.z-z)<o.r+radius)return false
      return true
    }
    const grow=(x:number,z:number,w:number,style:number)=>{
      const y=sandbar(c,x,z)
      const yaw=TAU*r()
      plants[style].push({x,y:y-.036,z,yaw,roll:0,width:w,height:w*(.73+r()*.47),depth:w,tint:.723+r()*.664})
    }
    const entrance=portal(c,0,0)
    for(const sign of [-1,1]){
      const x=entrance.x+2.98*cos(c.theta)*sign,z=entrance.z+2.98*sin(c.theta)*sign
      blocks.push({x,z,r:.576,h:6.9,kind:'arch'})
    }
    // Basalt clusters break up the high tide line and the outer edge of
    // each grove. Broad paths are left open on both sides of the arch.
    const clusters=11+floor(area/260)
    for(let i=0;i<clusters;i++){
      const a=TAU*r()
      const coastal=i%3===1
      const radius=coastal?.901+.176*r():.283+.494*r()
      const x0=c.rx*cos(a)*radius,z0=c.rz*sin(a)*radius
      const mass=coastal?.543+r()*1.68:.697+r()**1.8*4.2
      for(let j=0;j<6;j++){
        const x=x0+mass*(r()-.5)*2.51,z=z0+mass*(r()-.5)*2.67
        const w=mass*(j?.163+.633*r():1.04)
        const d=shoreDistance(c,x,z)
        if(d< -2.3||islandPath(c,x,z)<w+2.61||!free(x,z,w*.35))continue
        const y=sandbar(c,x,z,d)
        const dx=w*(.833+r()*.529),dy=w*(.511+r()*.669),dz=w
        stones[j%2].push({x,y:y-dy*.213,z,yaw:TAU*r(),roll:(r()-.5)*.387,width:dx,height:dy,depth:dz,tint:.579+r()*.861})
        if(dy>.244)blocks.push({x,z,r:w*.911,h:dy*.835,kind:'rock'})
        if(d>2.3&&w>.76)grow(x+w*.883,z+w*.86,.524+r()*.554,j%4)
      }
    }
    // Lean out over the water in staggered groups. A mix of small and
    // mature palms keeps the horizon irregular even in a dense stand.
    const count=min(73,23+floor(area/124))
    for(let i=0,n=0;i<count*12&&n<count;i++){
      const a=r()*TAU,v=.303+.624*r()**.678
      const x=c.rx*v*cos(a),z=c.rz*v*sin(a)
      const d=shoreDistance(c,x,z)
      if(d<2.41||islandPath(c,x,z)<2.196||c.id===0&&x>18&&abs(z-(x-30)*1.52-1)<4.87||!free(x,z,2.44))continue
      const y=sandbar(c,x,z,d)
      const style=floor(r()*5)
      const w=.746+r()*.581
      const yaw=-a+(r()-.5)*1.768
      palms[style].push({x,y,z,yaw,roll:0,width:w,height:w*(.776+.44*r()),depth:w,tint:.767+r()*.519})
      blocks.push({x:x+.096*cos(yaw),z:z-.096*sin(yaw),r:.279*w,h:9,kind:'trunk'})
      n++
      if(d<3.71)continue
      for(let j=0;j<5;j++){
        const spread=.416+1.543*r(),side=r()*TAU
        grow(x+cos(side)*spread,z+sin(side)*spread,.36+.824*r(),floor(r()*4))
      }
    }
    for(let i=0;i<area*.207;i++){
      const x=c.rx*(r()*2-1),z=c.rz*(r()*2-1)
      const d=shoreDistance(c,x,z)
      if(d<5.66||islandPath(c,x,z)<1.673||!free(x,z,.21))continue
      const size=.36+1.08*r()**1.37
      grow(x,z,size,floor(4*r()))
    }
    for(let i=0;i<area*3.12;i++){
      const x=c.rx*(r()*2-1),z=c.rz*(r()*2-1)
      const d=shoreDistance(c,x,z)
      if(d<1.166||d>26)continue
      const s=r()
      const y=sandbar(c,x,z,d)
      const yaw=TAU*r()
      if(s<.247&&d<12.3){
        const w=.012+r()**2*.097
        stones[2].push({x,y,z,yaw,roll:r(),width:w,height:w*.52,depth:w*.79,tint:.617+r()*2.06})
        continue
      }
      if(d<3.94||islandPath(c,x,z)<1.17)continue
      const bank=fbm(x*.164,z*.164,2)
      const w=(.43+.77*r())*min(1,d*.094)
      if(bank<-.261)continue
      grass.push({x,y,z,yaw,roll:0,width:w,height:w*(.817+bank*.86),depth:w,tint:.867+.48*bank+r()*.353})
    }
    const zone:Update[]=[]
    this.zones[c.id]=zone
    for(let i=0;i<palms.length;i++){
      const far=this.instances(g,this.distant[i],palms[i],this.farTree)
      const close=this.instances(g,this.trees[i],palms[i],this.closeTree)
      if(far&&close){
        zone.push(ranged(far,palmStart,247))
        zone.push(ranged(close,0,palmEnd))
      }
    }
    for(let i=0;i<plants.length;i++){
      const shrub=this.instances(g,this.shrubs[i],plants[i],this.leaves,true,false)
      if(shrub)zone.push(ranged(shrub,0,88,23))
    }
    for(let i=0;i<stones.length;i++){
      const mesh=this.instances(g,this.rocks[i],stones[i],this.lava,i!==2,i!==2)
      if(mesh)zone.push(i===2?ranged(mesh,0,29,11):ranged(mesh,0,258))
    }
    const blades=this.instances(g,this.grass,grass,this.leaves,false,false)
    if(blades)zone.push(ranged(blades,0,38,14))
  }
  show(c:Island,x:number,z:number,gap:number,g:T.Group,camera:T.Camera){
    this.local.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(g.matrixWorld)
    this.view.setFromProjectionMatrix(this.local)
    for(const update of this.zones[c.id])update(x,z,gap,this.view,camera.layers)
  }
}
