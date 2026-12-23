import test from 'node:test'
import assert from 'node:assert/strict'
import { TICK } from '../src/core/math.ts'
import { idle } from '../src/core/game.ts'
import { SurfSim } from '../src/levels/wave.ts'
import { Navigator } from '../src/cove/navigation.ts'
import { stance } from '../src/tide/board.ts'
import * as T from 'three'
import { readFileSync } from 'node:fs'
import { look,characters } from '../src/hero/look.ts'
import { Surfer } from '../src/athlete/surfer.ts'
const surfer=new Surfer(new T.Group())
const blob=readFileSync(new URL('../art/models/tide.bin',import.meta.url))
surfer.equip({uniforms:{},light:new T.Vector3(0,1,0),moon:new T.Vector3(1,0,0),gates:{light:new T.Vector4()}},blob.buffer.slice(blob.byteOffset,blob.byteOffset+blob.byteLength))

const fx={trigger(){},motion(){},rush(){}}
const sim=new SurfSim(fx)
const geoWith=key=>{
  let mesh
  surfer.root.traverse(n=>{if(n.geometry?.attributes[key])mesh=n})
  assert.ok(mesh)
  return mesh
}
const finite=geo=>{
  for(const attr of Object.values(geo.attributes)){
    assert.equal(attr.count,geo.attributes.position.count)
    assert.ok(attr.array.every(Number.isFinite))
  }
  assert.ok(geo.index.array.every(i=>i>=0&&i<geo.attributes.position.count))
}

test('eyelid margins touch without leaving a strip of cornea at the blink',()=>{
  const face=geoWith('zone')
  finite(face.geometry)
  const {zone,position,delta}=face.geometry.attributes
  const lower=[],upper=[],cornea=new Map()
  for(let i=0;i<zone.count;i++){
    const v=zone.getY(i),area=zone.getZ(i)
    const open=position.getY(i)
    const shut=open+delta.getY(i)
    if(area===1){
      const x=position.getX(i)
      if(cornea.has(x))assert.ok(Math.abs(shut-cornea.get(x))<.0001)
      else cornea.set(x,shut)
    }
    if(v===0&&(area===2||area===3))(area===2?upper:lower).push({open,shut})
  }
  assert.ok(cornea.size>100&&upper.length===lower.length&&upper.length>125)
  let height=0
  for(let i=0;i<upper.length;i++){
    const top=upper[i],bottom=lower[i]
    height=Math.max(height,top.open-bottom.open)
    assert.ok(top.shut<=bottom.shut&&top.shut>bottom.shut-.36)
  }
  assert.ok(height>23&&height<27)
  const a={...sim.state,land:1,pace:0}
  const mood=face.material.uniforms.mood.value
  for(const time of [1.53,5.65]){
    surfer.pose({...a,time})
    assert.ok(mood.x>.94)
    surfer.pose({...a,time:time+.164})
    assert.ok(mood.x<.18)
  }
  // The second beat of the double blink is shorter and less deep.
  surfer.pose({...a,time:5.91})
  assert.ok(mood.x>.79&&mood.x<.93)
  surfer.pose({...a,time:6.11})
  assert.ok(mood.x<.18)
})

test('all hair styles have distinct, finite meshes and deterministic motion under replay',()=>{
  const hair=geoWith('lockInfo')
  const unique=new Set()
  finite(geoWith('paint').geometry)
  const a={...sim.state,time:1.751,steer:.82,lean:.33,speed:34,wind:.757}
  try{
    for(const preset of characters)for(const style of [0,1,2]){
      Object.assign(look,preset,{hair:style})
      surfer.pose(a)
      const {geometry:g,material:{uniforms:u}}=hair
      if(!unique.has(g))finite(g)
      unique.add(g)
      const trail=u.trail.value.clone()
      surfer.pose({...a,steer:-1,lean:-.73,speed:5,time:4.722})
      assert.ok(trail.distanceTo(u.trail.value)>10)
      surfer.pose(a)
      assert.ok(trail.distanceTo(u.trail.value)<1e-6)
    }
    assert.equal(unique.size,3)
  }finally{Object.assign(look,characters[1])}
})

test('collar and zipper share the suit skeleton, both ankles stay planted through a lip grab',()=>{
  const parts=[]
  surfer.root.traverse(m=>{if(m.geometry?.attributes.ratio)parts.push(m)})
  assert.equal(parts.length,2)
  assert.equal(parts[0].material,parts[1].material)
  for(const m of parts){
    finite(m.geometry)
    const {ratio:r}=m.geometry.attributes
    for(let i=0;i<r.count;i++){
      assert.ok(Math.abs(r.getX(i)+r.getY(i)+r.getZ(i)+r.getW(i)-1)<1e-5)
    }
  }
  const {rot,dual}=parts[0].material.uniforms
  const run=new SurfSim(fx),nav=new Navigator(run,fx)
  for(let i=0;i<86;i++)run.advance(TICK,idle(),true)
  run.launch();nav.flow.start(306,true,false);nav.release()
  const a=run.state
  let press=false,grabbed=false,rising=false,tucked=false
  for(let i=0;i<1340;i++){
    const jump=!!a.locked&&!press&&a.waveSide*a.coil>1.51
    press||=jump
    const air=!!a.freestyle
    nav.advance(TICK,{...idle(),gas:1,jump,steer:a.locked?a.waveSide:0,
      flip:Number(air&&a.airClock>.067&&a.airClock<.43),grab:Number(jump||a.primed||air&&a.airClock<.675)})
    if(!a.locked&&!a.freestyle&&!a.touchdown)continue
    surfer.pose(a)
    rising||=a.railHeight>5
    grabbed||=a.grab>.95
    tucked||=Math.abs(a.flip)>2.7
    for(let j=0;j<2;j++){
      const b=4*(6+3*j)
      const q=new T.Quaternion().fromArray(rot.value,b)
      const d=new T.Quaternion().fromArray(dual.value,b).multiply(q.clone().conjugate())
      const ankle=new T.Vector3(j?.127:-.127,.079-.85,.041).multiplyScalar(1.083).applyQuaternion(q)
      ankle.add(new T.Vector3(d.x,d.y,d.z).multiplyScalar(2))
      ankle.applyQuaternion(surfer.rig.root.quaternion)
      const goal=new T.Vector3(...stance[j]).applyQuaternion(surfer.board.quaternion)
      assert.ok(ankle.distanceTo(goal)<.00001)
    }
    if(a.touchdown)break
  }
  assert.ok(rising&&press&&grabbed&&tucked&&a.pops===1&&a.touchdown)
})
