import * as T from 'three'
import { clamp, mix, rng, smooth, TAU } from '../core/math'
import { v3 } from '../world/graphics'

const {sin,cos,max,floor,pow,PI}=Math
type Vec=T.Vector3
type Knot=[number,number,number,number]
type Point=[Vec,number,number,number?]
// Ring sections of the tide spirit, from its rounded muzzle to the flukes.
// z, rest height, half-width, depth below, height above the spine.
const sections=[
  [0,.139,.035,.031,.031],
  [.084,.137,.687,.167,.258],
  [.321,.136,1.158,.46,.598],
  [.664,.147,1.523,.678,.891],
  [1.118,.133,1.795,.914,1.184],
  [1.67,.132,1.954,1.109,1.351],
  [2.32,.139,2.091,1.242,1.554],
  [3.29,.194,2.143,1.473,1.749],
  [4.45,.168,2.039,1.513,1.623],
  [5.65,.084,1.832,1.427,1.432],
  [7.04,.039,1.537,1.192,1.167],
  [8.55,.058,1.193,.883,.946],
  [9.91,.116,.913,.669,.731],
  [11.43,.074,.636,.534,.539],
  [12.8,-.053,.493,.413,.421],
  [14.25,-.17,.376,.376,.365],
  [15.5,-.133,.341,.27,.24],
  [16.331,-.039,.088,.054,.043]
]
const ring=(u:number,k:number)=>{
  const n=sections.length-1,i=floor(u*n),t=u*n-i
  const at=(j:number)=>sections[clamp(j,0,n)][k]
  const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2)
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-3*c+d-a)))
}
class Loft {
  private points:number[]=[]
  private crest:number[]=[]
  private indices:number[]=[]
  patch(kind:number,n:number,m:number,point:(u:number,v:number)=>Point){
    const start=this.points.length/3
    for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
      const [p,x,y,bend=0]=point(i/n,j/m)
      p.toArray(this.points,this.points.length)
      this.crest.push(x,y,bend,kind)
      if(i===n||j===m)continue
      const a=start+i*(m+1)+j,b=a+m+1
      this.indices.push(a,a+1,b,a+1,b+1,b)
    }
  }
  curve(kind:number,knots:Knot[],side:number,flatten=1,wind=0,n=39,k=10){
    const path=new T.CatmullRomCurve3(knots.map(p=>v3(p[0]*side,p[1],p[2])),false,'centripetal')
    const widths=new T.CatmullRomCurve3(knots.map((p,i)=>v3(i,p[3],0)),false,'catmullrom')
    const normal=v3(1,0,0),up=v3(),tangent=v3(),o=v3()
    let radius=0
    this.patch(kind,n,k,(u,v)=>{
      if(!v){
        path.getPoint(u,o)
        path.getTangent(u,tangent)
        up.crossVectors(tangent,normal).normalize()
        normal.crossVectors(up,tangent).normalize()
        radius=max(.001,widths.getPoint(u).y)
      }
      const p=o.clone().addScaledVector(normal,radius*cos(TAU*v)).addScaledVector(up,radius*flatten*sin(TAU*v))
      return [p,u,v,wind<0?-wind:wind*u]
    })
  }
  shell(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3))
    g.setAttribute('anatomy',new T.Float32BufferAttribute(this.crest,4))
    g.setIndex(this.indices);g.computeVertexNormals()
    return g
  }
}

export function guardian(){
  const body=new Loft(),random=rng(917847)
  body.patch(0,116,112,(u,v)=>{
    const z=ring(u,0),center=ring(u,1)
    const a=(v-.5)*TAU
    const around=cos(a)
    const w=ring(u,2),h=ring(u,around>0?4:3)
    const groove=pow(max(0,-around),2.)*(.004+.012*smooth(.31,2.19,z))*cos(48.*a+.17*z)
    const dx=sin(a),dy=around
    const y=center+h*dy
    const gill=Math.exp(-((z-3.13)**2)-2.17*(dy+.019)**2)
    const eye=Math.exp(-(((z-1.35)/.414)**2)-((y-.293)/.263)**2)
    const cheek=Math.exp(-(((z-1.39)/.638)**2)-((y+.074)/.291)**2)
    const line=.087+.076*z-.086*sin(z*1.32+.36)
    const lip=Math.exp(-(((y-line+.143)/.036)**2))*smooth(2.026,1.54,z)
    const rib=gill*(.034*cos(z*17.6-1.51*dy)-.014)
    const r=1.+groove-.045*eye+.033*cheek-.016*lip+rib
    const x=w*dx*r
    return [v3(x,center+dy*h*r,z),z,a]
  })
  // A ribbed sail down the back and a low second dorsal ridge.
  for(let i=0;i<2;i++){
    body.patch(3,24,54,(u,v)=>{
      const z=i===0?3.81+5.97*v:9.11+3.36*v
      const y=i===0?1.77-.141*(z-3.81):.87-.106*(z-9.11)
      const f=pow(max(.0003,sin(v*Math.PI)),.786)
      const height=f*(i?.714:1.33)*(.89+.097*sin(v*18.961))
      return [v3(.064*sin(8.44*v)*u*u,y-.355+u*height,z+u*u*f*2.14),u,v,0]
    })
  }
  for(const side of [-1,1]){
    // Lens of each eye tilts forward. Surrounding rings and the arched
    // brow sit in real sockets cut into the head mesh.
    const outward=v3(.891*side,.074,-.452).normalize()
    const horizontal=v3(.452*side,0,.891)
    const vertical=v3().crossVectors(horizontal,outward).multiplyScalar(side)
    const orbit=v3(1.715*side,.313,1.064)
    body.patch(5,26,58,(u,v)=>{
      const x=sin(v*TAU)*u,y=cos(v*TAU)*u
      const rise=.116*Math.sqrt(max(.0001,1-u*u))+.079* Math.exp(-(((u-.861)*7.2)**2))
      return [orbit.clone().addScaledVector(outward,rise).addScaledVector(vertical,y*.316+x*.048)
        .addScaledVector(horizontal,x*.426),x,y]
    })
    body.curve(1,[[1.511,.481,.71,.011],[1.76,.641,1.084,.064],[1.918,.724,1.66,.084],
      [1.934,.686,2.18,.063],[2.149,.677,2.94,.01]],side,.74)
    body.curve(6,[[1.714,.413,.998,.003],[1.892,.529,1.327,.02],[2.041,.524,1.852,.031],
      [2.138,.486,2.34,.012]],side,.87)
    body.curve(2,[[1.15,1.013,1.453,.04],[1.37,1.15,1.881,.174],[1.654,1.587,2.434,.189],
      [1.94,2.047,3.038,.138],[2.07,2.361,3.592,.081],[1.898,2.706,4.017,.004]],side,.904,0,46,16)
    body.curve(6,[[1.32,1.006,1.711,.019],[1.537,1.244,1.96,.03],[1.809,1.591,2.436,.023],
      [2.068,2.071,3.018,.012],[2.105,2.39,3.681,.005]],side,.851)
    // Flowing whiskers and the pair of trailing pearl streamers.
    body.curve(4,[[1.321,.01,.492,.071],[1.818,-.11,.584,.059],[2.449,-.161,.651,.036],
      [3.173,.135,1.064,.026],[3.677,.202,1.918,.016],[3.986,.148,3.692,.003]],side,.913,.246)
    body.curve(6,[[1.445,-.047,.654,.035],[1.846,-.288,.75,.026],[2.353,-.462,1.172,.021],
      [2.721,-.34,1.723,.016],[2.916,-.31,2.829,.009]],side,.91,.146)
    body.curve(4,[[1.136,1.269,2.16,.131],[1.421,1.804,2.916,.144],[1.099,2.174,4.339,.116],
      [1.468,2.58,6.221,.086],[1.706,2.813,8.419,.067],[1.259,2.062,11.316,.047],
      [1.723,2.651,13.4,.028],[1.421,2.773,15.18,.003]],side,.47,.761,69,9)
    // Three swept fins at each shoulder. A broad hydrofoil grows into a
    // more translucent, fluted and gold-edged trailing veil.
    for(let layer=0;layer<3;layer++){
      const length=[6.82,3.935,2.04][layer],root=[3.074,6.614,9.72][layer]
      const mount=[1.49,1.27,.783][layer],rise=[-.093,-.427,-.216][layer]
      const chord=[4.76,2.81,1.694][layer]
      const fin=(u:number,v:number,side:number)=>{
        const span=sin(u*1.521)
        const leading=.81*u+u*u*(layer===0?5.76:3.53)
        const width=chord*pow(1.001-u,.586)*(.947+.28*sin(u*3.71))
        const shape=pow(v,4.)*sin(35.77*u+.34)*width*.027
        const z=root+leading+v*width+shape
        const y=rise+.479*sin(u*Math.PI)-.293*u+.629*u**5+.131*sin(v*Math.PI)-.43*v
        const x=mount+length*(span-.062*v*pow(1.-u,.71))
        return v3(x*side,y,z)
      }
      body.patch(3,54,22,(u,v)=>[fin(u,v,side),u,v,u*(1.-.16*layer)])
      for(const edge of [0,.984]){
        const path:Knot[]=[]
        for(let j=0;j<=24;j++){
          const u=j/24,p=fin(u,edge,1)
          const r=edge===0?mix(.137,.012,u):.013+.011*sin(u*PI)
          path.push([p.x,p.y,p.z,r])
        }
        body.curve(edge===0?1:6,path,side,.794,1-.16*layer,58,9)
      }
      if(layer===0){
        for(let j=0;j<3;j++){
          const f=.821+.069*j
          const p=fin(f,.81,1)
          const q=.214*random()+.814
          body.curve(4,[[p.x,p.y,p.z,.041],[p.x+.18,p.y+.194,p.z+1.,.077],
            [p.x+.469,p.y-.38,p.z+2.076*q,.066],[p.x-.171,p.y-.741,p.z+4.16*q,.037],
            [p.x+.126,p.y-.44,p.z+5.419*q,.002 ]],side,.54,-f,43,7)
        }
      }
    }
    body.patch(3,38,23,(u,v)=>{
      const width=2.06*pow(1.003-u,.61)
      const z=14.395+v*width+u*u*4.191+.36*u
      const x=4.772*sin(u*1.51)
      const y=-.086+.54*sin(u*2.7)+.113*sin(v*PI)+.733*u*u-.341*v
      return [v3(side*x,y,z),u,v,.022*u]
    })
    body.curve(1,[[0,-.162,14.41,.15],[1.52,.211,14.69,.136],[3.21,.627,15.64,.096],
      [4.391,.84,17.07,.061],[4.79,.882,18.928,.009]],side,.86,.036)
  }
  return body.shell()
}
