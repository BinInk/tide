import * as T from 'three'
import { batchColor, box, geometry, group, hose, make, matte, rod, v3, type Node } from '../world/graphics'
import { mix } from '../core/math'

const {sin,PI}=Math
type P=[number,number,number]

// A wood hull, single outrigger, double woven sail and lightly curved stays.
// All dimensions are in metres. The two sails have real camber so the light
// changes across the cloth when the boat heels.
export function outrigger(scene:Node,mat:T.ShaderMaterial,accent:number){
  const boat=group(scene),g=group(boat)
  const wood=matte(0x6a3424),pale=matte(0xe2c58f),blue=matte(0x113541)
  const ivory=matte(0xfff1c9),hemp=matte(0x9b724c),rope=matte(0x372d23)
  const trim=matte(accent)
  function hull(x:number,z:number,length:number,width:number,sink:number){
    const y=sink
    const shape=[[-1,.009,.35],[-.92,.29,.214],[-.81,.55,.126],[-.682,.74,.057],
      [-.48,.88,.016],[-.226,.963,0],[.13,1,.006],[.41,.881,.033],[.61,.82,.051],
      [.78,.61,.106],[.91,.38,.153],[1,.011,.27]]
    const profile=[[-1,.96],[-1,.853],[-.968,.774],[-.865,.449],[-.53,-.13],[-.32,-.27],[0,-.31],[.32,-.27],[.53,-.13],[.865,.449],[.968,.774],[1,.853],[1,.96]]
    for(let i=0;i<profile.length;i++){
      const p:number[]=[],ids:number[]=[]
      const [u0,h0]=profile[i],[u1,h1]=profile[(i+1)%profile.length]
      for(const [v,w,lift] of shape) {
        const b=p.length/3
        for(const [u,h] of [[u0,h0],[u1,h1]])p.push(x+width*w*u,y*(h+lift),z+v*length*.5)
        if(b>0)ids.push(b-2,b-1,b,b,b-1,b+1)
      }
      const material=i===12?wood:i===0||i===11?ivory:i===1||i===10?trim:i===2||i===9?blue:wood
      make(g,geometry(p,ids),material)
    }
    for(const side of [-1,1])hose(g,pale,shape.map(([v,w,lift])=>[x+width*w*side,y*(.96+lift),z+v*length*.5]),.016,36)
  }
  hull(.21,0,6.52,.473,.481)
  hull(-1.66,-.01,4.21,.158,.294)
  for(const z of [-1.33,1.21]){
    hose(g,pale,[[.82,.51,z],[.0,.561,z],[-.66,.565,z],[-1.41,.535,z],[-1.66,.297,z]],.057,21)
    for(const x of [.57,-.17,-1.63]){
      for(let i=-1;i<2;i++)rod(g,rope,[x+i*.047,.396,z-.082],[x+.042*i,.63,z+.061],.017,.016)
    }
  }
  for(let k=0;k<10;k++)box(g,k%2?wood:hemp,-.572,.568,-.69+.139*k,1.061,.051,.126)
  rod(g,wood,[.19,.441,-.624],[.085,7.43,-.54],.06,.031)
  rod(g,blue,[.183,.748,-.637],[-.311,1.25,2.829],.046,.037)
  rod(g,rope,[.084,7.356,-.533],[.216,.665,-3.279],.011,.01)
  for(const z of [1.29,2.98,-1.73])for(const side of [-1,1]){
    const x=side===1?.514:-.169
    const h=z===2.98?6.91:4.89
    rod(g,rope,[.128,h,-.589],[x,.501,z],.008,.011,6)
  }
  function cloth(base:P,peak:P,outer:P,depth:number,red:boolean){
    const p=v3(...base),q=v3(...peak),r=v3(...outer)
    const at=(u:number,v:number)=>{
      const low=p.clone().lerp(r,u),w=low.lerp(q,v)
      w.x-=depth*Math.sin(u*PI)*(1-v*v)*(.77+.23*sin(v*4))
      w.y+=.034*sin(PI*u)*(1-v)
      w.z+=.08*sin(v*PI)*u*u*depth
      return w.toArray()
    }
    const cols=16
    for(let j=0;j<27;j++){
      const verts:number[]=[],indices:number[]=[]
      for(let i=0;i<=cols;i++){
        const t=i/cols
        verts.push(...at(t,j/27),...at(t,(j+1)/27))
        const k=i*2
        if(i>0)indices.push(k-2,k,k-1,k,k+1,k-1)
      }
      const stripe=j===3||j===5||j===23
      const color=stripe?red?ivory:trim:red?trim:j%5===0?pale:ivory
      make(g,geometry(verts,indices),color)
    }
    for(const j of [2,7,12,17,22,26])hose(g,hemp,Array.from({length:11},(_,i)=>at(i/10,j/27)),.007,12)
    for(const side of [0,1])hose(g,hemp,Array.from({length:11},(_,i)=>at(side,i/10)),.019,15)
  }
  cloth([.182,.827,-.567],[.086,7.167,-.512],[-.312,1.286,2.763],.616,false)
  cloth([.142,1.046,-.77],[.09,6.67,-.712],[.241,.836,-3.131],.354,true)
  const flag=geometry([.093,7.39,-.56,.097,7.12,-.562,-.029,7.366,-.19,-.012,7.174,-.19,.088,7.29,.593],[0,1,2,2,1,3,2,3,4])
  make(g,flag,trim)
  for(const side of [-1,1])for(let i=0;i<5;i++){
    const z=mix(1.29,2.863,i/4)
    const x=.21+side*(.415-.046*i)
    rod(g,pale,[x,.511,z],[x,.844,z],.012,.012)
    if(i>0)rod(g,hemp,[x+side*.046,.844,z-.393],[x,.844,z],.012)
  }
  const r=batchColor(g,mat)
  r.castShadow=r.receiveShadow=false
  r.layers.enable(1)
  return boat
}

