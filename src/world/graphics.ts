import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { asset } from '../core/catalog'
import { rng } from '../core/math'

export const v3 = (x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const Y = v3(0,1,0)
export const X = v3(1,0,0)
export const Z = v3(0,0,1)
export type Mat = T.Material
export type Node = T.Object3D
export type Mesh = T.Mesh<T.BufferGeometry, T.Material>
export const col = (c:T.ColorRepresentation)=> new T.Color(c)
export const group = (parent:Node,x=0,y=0,z=0)=>{
  const g=new T.Group()
  parent.add(g);g.position.set(x,y,z)
  return g
}
export function solid(color:T.ColorRepresentation,shininess=9,specular:T.ColorRepresentation=0x15191e){
  return new T.MeshPhongMaterial({color,shininess,specular})
}
export function matte(color:T.ColorRepresentation) {
  return new T.MeshLambertMaterial({color})
}
export function make(parent:Node,geometry:T.BufferGeometry,material:Mat,x=0,y=0,z=0):Mesh {
  const m=new T.Mesh(geometry,material)
  m.castShadow=true;m.receiveShadow=true
  m.position.set(x,y,z);parent.add(m)
  return m
}
export function box(parent:Node,m:Mat,x:number,y:number,z:number,w:number,h:number,d:number,r=0) {
  return make(parent,r ? new RoundedBoxGeometry(w,h,d,2,r) : new T.BoxGeometry(w,h,d),m,x,y,z)
}
export function ellipse(parent:Node,m:Mat,x:number,y:number,z:number,rx:number,ry:number,rz:number,seg=18) {
  const o=make(parent,new T.SphereGeometry(1,seg,Math.max(6,Math.floor(seg*.65))),m,x,y,z)
  o.scale.set(rx,ry,rz)
  return o
}
export const tube = (parent:Node,m:Mat,x:number,y:number,z:number,rTop:number,rBot:number,h:number,n=12)=>
  make(parent,new T.CylinderGeometry(rTop,rBot,h,n),m,x,y,z)
export function span(object:Node,from:T.Vector3,to:T.Vector3,axis=Y){
  object.position.copy(from).add(to).multiplyScalar(.5)
  temp.subVectors(to,from)
  object.scale.y=temp.length()
  if(object.scale.y>1e-7)object.quaternion.setFromUnitVectors(axis,temp.normalize())
  return object
}
const temp=v3()
export function rod(parent:Node,m:Mat,a:number[],b:number[],r:number,r2=r,segs=10) {
  const stem=tube(parent,m,0,0,0,r2,r,1,segs)
  span(stem,v3(...a),v3(...b))
  return stem
}
export function hose(parent:Node,m:Mat,points:number[][],radius:number,steps=20,closed=false) {
  const path=new T.CatmullRomCurve3(points.map(p=>v3(...p)),closed)
  return make(parent,new T.TubeGeometry(path,steps,radius,7,closed),m)
}
export function ring(parent:Node,m:Mat,x:number,y:number,z:number,r:number,thickness:number,seg=30) {
  return make(parent,new T.TorusGeometry(r,thickness,8,seg),m,x,y,z)
}
// Flatten rigid details with identical materials so animated assemblies remain inexpensive.
export function weld(node:Node,all=false) {
  const groups = new Map<Mat,T.BufferGeometry[]>()
  const discard:Node[]=[]
  node.updateWorldMatrix(true,true)
  const inverse = node.matrixWorld.clone().invert()
  node.traverse(o=>{
    if (!(o instanceof T.Mesh) || (!all&&o.parent!==node) || Array.isArray(o.material))return
    const meshes = groups.get(o.material) || []
    const geo = o.geometry.index ? o.geometry.toNonIndexed():o.geometry.clone()
    if(o.material.vertexColors && !geo.hasAttribute('color')) {
      const data = new Float32Array(geo.getAttribute('position').count*3).fill(1)
      geo.setAttribute('color',new T.BufferAttribute(data,3))
    }
    geo.applyMatrix4(inverse.clone().multiply(o.matrixWorld))
    meshes.push(geo); groups.set(o.material,meshes)
    discard.push(o)
  })
  discard.forEach(o=>o.removeFromParent())
  for(const [m,list] of groups) {
    const merged=mergeGeometries(list)
    if (merged) make(node,merged,m)
  }
}
export class Assets {
  maps: Record<string,T.Texture>={}
  private loader = new T.TextureLoader()
  async load(...keys:string[]) {
    await Promise.all(keys.map(async k=>{
      const m = await this.loader.loadAsync(asset(k))
      m.colorSpace=T.SRGBColorSpace
      this.maps[k]=m
    }))
  }
  tile(key:string,aniso=4) {
    const m=this.maps[key]
    m.wrapS=m.wrapT=T.RepeatWrapping;m.anisotropy=aniso
    return m
  }
  dispose(){Object.values(this.maps).forEach(t=>t.dispose())}
}
export function cloudy(size:number,seed=96) {
  const data = new Uint8Array(size*size*4)
  const random=rng(seed)
  for(let i=0;i<data.length;i++)data[i]=Math.floor(random()*256)
  const map=new T.DataTexture(data,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipMapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  return map
}
export function geometry(vertices:number[],indices:number[],uvs?:number[],colors?:number[]) {
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  if(uvs)g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  if(colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
export function gridIndex(nx:number,ny:number,reverse=false) {
  const indices=[]
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const a=j*(nx+1)+i,b=a+1,c=a+(nx+1),d=c+1
    if(reverse)indices.push(a,c,b,b,c,d)
    else indices.push(a,b,c,b,d,c)
  }
  return indices
}
export function dispose(root:Node) {
  const mats = new Set<T.Material>()
  const maps = new Set<T.Texture>()
  const geometries = new Set<T.BufferGeometry>()
  root.traverse(o=>{
    if(o instanceof T.InstancedMesh)o.dispose()
    if(o instanceof T.Light)o.dispose()
    if('geometry' in o&&o.geometry instanceof T.BufferGeometry)geometries.add(o.geometry)
    if('material' in o) {
      const list=Array.isArray(o.material)?o.material:[o.material]
      for (const m of list)if (m instanceof T.Material)mats.add(m)
    }
  })
  geometries.forEach(g=>g.dispose())
  mats.forEach(m=>{
    for(const v of Object.values(m)) if(v instanceof T.Texture)maps.add(v)
    if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)maps.add(u.value)
    m.dispose()
  })
  maps.forEach(t=>t.dispose())
  root.clear()
}

// Static scenery is baked into a shared vertex-colour mesh. Transforms and
// face normals are retained, without requiring a draw call per roof or railing.
export function batchColor(source:T.Group,material:T.Material) {
  source.updateWorldMatrix(true,true)
  const rootInverse=source.matrixWorld.clone().invert()
  const matrix=new T.Matrix4(),normal=new T.Matrix3()
  const p=v3(),n=v3()
  const pos:number[]=[],colors:number[]=[],normals:number[]=[],indices:number[]=[]
  source.traverse(child=>{
    if(!(child instanceof T.Mesh))return
    const g=child.geometry
    const vp=g.attributes.position,vn=g.attributes.normal
    const offset=pos.length/3
    matrix.multiplyMatrices(rootInverse,child.matrixWorld)
    normal.getNormalMatrix(matrix)
    const base=child.material.color as T.Color
    for(let i=0;i<vp.count;i++){
      p.fromBufferAttribute(vp,i).applyMatrix4(matrix).toArray(pos,pos.length)
      n.fromBufferAttribute(vn,i).applyMatrix3(normal).normalize().toArray(normals,normals.length)
      colors.push(base.r,base.g,base.b)
    }
    if(g.index){
      for(let i=0;i<g.index.count;i++)indices.push(g.index.getX(i)+offset)
    }else for(let i=0;i<vp.count;i++)indices.push(offset+i)
  })
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  source.clear()
  return make(source,g,material)
}
