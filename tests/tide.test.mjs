import test from 'node:test'
import assert from 'node:assert/strict'
import { TICK,Ticker } from '../src/core/math.ts'
import { Moment } from '../src/core/moment.ts'
import { idle } from '../src/core/game.ts'
import { SurfSim, curl, wave } from '../src/levels/wave.ts'
import { Passage } from '../src/tide/passage.ts'
import { Dolly } from '../src/tide/framing.ts'
import { raisedEye } from '../src/tide/outride.ts'
import {readFileSync} from 'node:fs'
import {Group,Vector3} from 'three'
import { Surfer } from '../src/athlete/surfer.ts'
import { Athlete } from '../src/tide/athlete.ts'
import { spinner } from '../src/tide/pod.ts'
import { controls } from '../src/tide/line.ts'
import { hookDigits, palmRotation, relaxedDigits, wristPoint } from '../src/tide/grip.ts'

const close=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b)
const sea=(events=[])=>new SurfSim({trigger:key=>events.push(key),motion(){}})
function open(sim,steps=86){
  const coasting=idle()
  for(let i=0;i<steps;i++)sim.advance(TICK,coasting,true)
  sim.launch()
}
test('the menu holds the travelling breakers even after twenty minutes and launches without a cut',()=>{
  const sim=sea(),g=new Passage(),pad={...idle(),gas:1}
  open(sim,1200*120)
  const a=sim.state
  close(a.s,0)
  close(a.time-a.tideOffset,.75)
  close(a.curl,curl(0,.75))
  assert.equal(sim.stats.time,0)
  g.present(a)
  const start=a.x
  const gate=-g.plane.z
  assert.ok(gate>226&&gate<235)
  sim.advance(TICK,pad)
  assert.ok(Math.abs(a.x-start)<.014)
  assert.ok(a.s<.02)
  close(sim.stats.time,TICK)
  while(!sim.stats.complete&&sim.stats.time<95){
    sim.advance(TICK,pad)
    if(g.advance(a))assert.ok(a.curl>.93)
  }
  assert.ok(sim.stats.complete)
  assert.equal(g.crosses,3)
})
test('a passage is visible before entry, switches once and stays switched after receding',()=>{
  const a=sea().state,g=new Passage()
  g.present(a)
  const gate=-g.plane.z
  a.s=gate-7;g.present(a)
  close(g.light.x,0);close(g.light.y,1);close(g.light.w,0)
  assert.equal(g.advance(a),false)
  a.s=gate+.01
  assert.equal(g.advance(a),true)
  assert.equal(g.advance(a),false)
  g.present(a)
  assert.equal(g.light.z,1)
  assert.ok(g.light.w>0&&g.light.w<1)
  for(const d of [5,30,48,66,70,95]){
    a.s=gate+d;g.present(a)
    close(g.light.w,1)
  }
  assert.equal(g.crosses,1)
})
test('taking the outer line leaves the sky intact and the next passage usable',()=>{
  const a=sea().state,g=new Passage()
  g.present(a)
  a.s=-g.plane.z+1;a.u=-3
  assert.equal(g.advance(a),false)
  g.present(a);close(g.light.w,0)
  a.s+=85;g.present(a)
  a.s=-g.plane.z+.1;a.u=2.32
  assert.equal(g.advance(a),true)
  a.s+=6;g.present(a);close(g.light.w,1)
  assert.equal(g.crosses,1)
  g.reset()
  a.s=0;g.present(a);close(g.light.w,0);close(g.crosses,0)
})
test('both continuous light presets have no visible rim or trigger',()=>{
  const a=sea().state,g=new Passage()
  for(const mode of ['sunset','moonlight']){
    g.reset(mode)
    for(a.s=0;a.s<=1320;a.s+=5){
      assert.equal(g.advance(a),false)
      g.present(a);close(g.light.y,0);close(g.light.w,Number(mode==='moonlight'))
    }
    assert.equal(g.crosses,0)
  }
})
test('takeoff is queued on one tick even at an exact duration boundary and lands once',()=>{
  for(const dt of [1/120,1/100,1/60,1/50,1/30]){
    const cues=[],sim=sea(cues)
    sim.place(140)
    const input={...idle(),jump:true,steer:1}
    let top=0,gather=0
    for(let i=0;i<1.5/dt;i++){
      sim.advance(dt,input);input.jump=false
      gather=Math.max(gather,sim.state.gather)
      top=Math.max(top,sim.state.height)
    }
    assert.ok(gather>.6&&top>1.3)
    assert.deepEqual(cues.filter(c=>['jump','landing'].includes(c)),['jump','landing'])
    close(sim.state.height,0)
  }
})
test('camera dolly reversals retain the same pose at 30, 60 and 144 Hz',()=>{
  function sample(hz){
    const camera=new Dolly()
    const path=[]
    for(const goal of [1,0,1,1,0,1,0,0,0,0,1]){
      for(let i=0;i<hz/6;i++){
        const x=camera.step(goal,1/hz,6.62)
        assert.ok(x>=-1e-9&&x<=1+1e-9)
      }
      path.push(camera.value)
    }
    return path
  }
  const baseline=sample(60)
  for(const hz of [30,90,120,144])sample(hz).forEach((v,i)=>close(v,baseline[i]))
})
test('the recorded inputs give two grabs and two passages through opposite skies',()=>{
  const events=[],g=new Passage(),clock=new Ticker(),moment=new Moment(),sim=sea(events)
  open(sim)
  const transitions=[]
  let queue=false,hand=false,grabs=0
  for(let frame=0;frame<2765;frame++){
    const input=controls(frame/60)
    queue||=input.jump
    clock.advance(moment.step(1/60,input.slow,input.look),()=>{
      input.jump=queue
      sim.advance(TICK,input);queue=false
      const a=sim.state
      if(g.advance(a))transitions.push(frame/60)
      assert.ok(Number.isFinite(raisedEye(a)))
      if(a.grab>.85&&!hand)grabs++
      hand=a.grab>.85
    })
  }
  assert.equal(grabs,2)
  assert.equal(events.filter(e=>e==='landing').length,2)
  assert.equal(transitions.length,2)
  close(transitions[0],16.63,.13);close(transitions[1],39.43,.13)
  g.present(sim.state)
  close(g.light.w,0)
})

test('the packaged athlete clears the rolling lip on a held right turn and an early takeoff',()=>{
  const data=readFileSync(new URL('../art/models/tide.bin',import.meta.url))
  const actor=new Surfer(new Group())
  const body=new Athlete(actor.rig,{uniforms:{}},data.buffer.slice(data.byteOffset,data.byteOffset+data.length))
  const sim=sea(),a=sim.state,p=new Vector3()
  function gap(){
    actor.root.position.set(a.x,a.y,a.z)
    actor.pose(a)
    body.pose(a,0)
    body.head.localToWorld(p.set(0,.179,-.018))
    let old=wave(2.5,-p.z,a.time),distance=100
    for(let i=1;i<=48;i++){
      const now=wave(2.5+i*8.2/48,-p.z,a.time)
      const dx=now.x-old.x,dy=now.y-old.y
      const x=p.x-old.x,y=p.y-old.y
      if(old.y<p.y&&now.y>=p.y&&x*dy>y*dx)return -1
      const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy)))
      distance=Math.min(distance,Math.hypot(x-t*dx,y-t*dy))
      old=now
    }
    return distance-.125
  }
  for(let k=0;k<230;k++){
    sim.place(k*5.53)
    a.time=(k*1.34)%123
    for(let i=0;i<245;i++){
      sim.advance(TICK,{gas:k%3===0?1:0,brake:k%3===2?1:0,jump:i===113,steer:1})
      if(i>=101&&i%5===0)assert.ok(gap()>0,'clearance at '+a.s)
    }
  }
})
test('dolphin sections form a finite indexed mesh including its swept flukes',()=>{
  const geo=spinner()
  geo.computeBoundingBox()
  const b=geo.boundingBox.getSize(new Vector3())
  assert.ok(b.x>.73&&b.y>.68&&b.z>2.3)
  assert.ok(geo.getAttribute('normal').array.every(Number.isFinite))
  assert.ok(geo.getIndex().array.every(n=>n<geo.getAttribute('position').count))
  geo.dispose()
})

test('hands-free rides take all three passages across frame rates and different menu dwell times',()=>{
  for(const [fps,delay] of [[60,0],[120,1],[30,3],[60,13],[27,21],[90,120],[144,17],[60,60],[60,29],[120,7]]){
    const sim=sea(),g=new Passage(),m=new Moment(),clock=new Ticker()
    open(sim,86+delay*38)
    let queued=false
    for(let i=0;i<fps*93&&!sim.stats.complete;i++){
      const input=controls(i/fps,(i-1)/fps)
      queued||=input.jump
      clock.advance(m.step(1/fps,input.slow,input.look),()=>{
        input.jump=queued;queued=false
        sim.advance(TICK,input)
        g.advance(sim.state)
      })
    }
    assert.ok(sim.stats.complete)
    assert.equal(g.crosses,3,'passages on '+fps+' Hz after '+delay+'s')
    assert.ok(sim.stats.extra>2.2)
  }
})

test('rotation keeps the wrist on the rail during each held grab',()=>{
  const sim=sea(),actor=new Surfer(new Group()),clock=new Ticker(),moment=new Moment()
  open(sim)
  let queue=false,held=0,runs=0,last=false
  const hand=new Vector3()
  for(let frame=0;frame<3640;frame++){
    const pad=controls(frame/60)
    queue||=pad.jump
    clock.advance(moment.step(1/60,pad.slow,pad.look),()=>{
      pad.jump=queue;sim.advance(TICK,pad);queue=false
    })
    const a=sim.state
    actor.pose(a)
    const grab=a.grab>.9999
    if(grab){
      if(!last)runs++
      hand.copy(actor.rig.hands[1].position).applyQuaternion(actor.rig.root.quaternion)
      hand.applyQuaternion(actor.board.quaternion.clone().invert())
      assert.ok(hand.distanceTo(wristPoint)<.00025,'wrist misalignment at '+frame)
      held++
    }
    last=grab
  }
  assert.equal(runs,3)
  assert.ok(held>=78)
})

test('the original hand mesh hooks four fingertips beneath the rail with its thumb above',()=>{
  const bin=readFileSync(new URL('../art/models/tide.bin',import.meta.url))
  const origin=new Vector3(.347,.01,-.022)
  const hand=new Vector3(),p=new Vector3(),n=new Vector3()
  const tips=[0,0,0,0]
  let thumb=false
  for(let j=16;j<16+16*bin.readUInt32LE(4);j+=16){
    if(bin[j+6]!==15||bin[j+14]<200)continue
    hand.set(bin.readInt16LE(j),bin.readInt16LE(j+2),bin.readInt16LE(j+4))
      .multiplyScalar(1/32000).sub(origin).multiplyScalar(1.083).applyQuaternion(palmRotation)
    p.copy(hand);n.set(1,0,0)
    hookDigits(p,n)
    close(n.length(),1)
    p.add(wristPoint)
    if(hand.x<-.017&&hand.y<-.089&&p.y>.047&&p.y<.063&&p.x<.231)thumb=true
    if(hand.y>-.145||p.x>.25||p.y>.011)continue
    tips[hand.z<-.051?0:hand.z<-.02?1:hand.z<.015?2:3]++
  }
  assert.ok(thumb)
  assert.ok(tips.every(n=>n>=3),String(tips))
})

test('both running hands oppose the thumb without pulling a spike out of the palm',()=>{
  const bin=readFileSync(new URL('../art/models/tide.bin',import.meta.url))
  const count=bin.readUInt32LE(4),indices=bin.readUInt32LE(8)
  const rest=[],folded=[]
  const tips=[0,0],normal=new Vector3()
  for(let i=0;i<count;i++){
    const j=16+16*i,bone=bin[j+6]
    if((bone!==12&&bone!==15)||bin[j+14]<200)continue
    const sign=bone===15?1:-1
    const hand=new Vector3(sign*bin.readInt16LE(j),bin.readInt16LE(j+2),bin.readInt16LE(j+4))
      .multiplyScalar(1/32000).sub(new Vector3(.347,.01,-.022)).multiplyScalar(1.083).applyQuaternion(palmRotation)
    rest[i]=hand
    const p=folded[i]=hand.clone()
    relaxedDigits(p,normal.set(.6,.8,0))
    close(normal.length(),1)
    if(hand.z<-.099&&hand.y<-.093&&hand.x<-.015){
      assert.ok(p.z>hand.z+.03&&p.x<hand.x-.016)
      tips[sign===1?0:1]++
    }
  }
  assert.ok(tips.every(n=>n>=4))
  let edges=0
  for(let j=16+16*count;j<16+16*count+indices*2;j+=6){
    for(let k=0;k<3;k++){
      const a=bin.readUInt16LE(j+2*k),b=bin.readUInt16LE(j+2*((k+1)%3))
      if(!rest[a]||!rest[b])continue
      const before=rest[a].distanceTo(rest[b]),after=folded[a].distanceTo(folded[b])
      assert.ok(after<=before*1.85+1e-6,`edge ${a}-${b} stretched ${after/before} times`)
      edges++
    }
  }
  assert.ok(edges>8000)
})
