import test from 'node:test'
import assert from 'node:assert/strict'
import { RecentWaves, SprayHistory } from '../src/tide/history.ts'

test('photo history retains eight seconds across refresh rates and slow motion',()=>{
  for(const Hz of [20,30,50,60,75,90,120,144,240]){
    const history=new RecentWaves()
    const state={s:0,time:0}
    for(let i=1;i<=Hz*21;i++){
      state.time+=1/Hz/(i%2?3:1)
      state.s=i
      history.remember(state,1/Hz)
    }
    history.remember(state,0,true)
    const n=history.count
    assert.ok(n<=514)
    const start=history.get(0),end=history.get(n-1)
    assert.ok(end.at-start.at<=8.00001&&end.at-start.at>7.94)
    assert.deepEqual(end.wave,state)
    assert.notEqual(end.wave,state)
    assert.equal(history.nearest(end.at+1),n-1)
    assert.equal(history.nearest(start.at-1),0)
    for(let i=1;i<n;i++){
      const l=history.get(i-1).at,r=history.get(i).at
      assert.equal(history.nearest(l+(r-l)*.49),i-1)
      assert.equal(history.nearest(l+(r-l)*.51),i)
    }
    for(let j=1;j<n;j++)assert.ok(history.get(j).wave.time>history.get(j-1).wave.time)
    history.clear()
    assert.equal(history.count,0)
    assert.equal(history.nearest(0),-1)
    assert.throws(()=>history.get(0))
    assert.equal(history.remember(state,0,true).at,0)
  }
})

test('the spray journal faithfully reconstructs wrapped GPU streams, including the live state after seeking',()=>{
  const length=23,arrays=[3,3,4].map(k=>new Float32Array(k*length))
  const history=new SprayHistory(arrays,length)
  let head=0
  for(const start of [0,19,8]){
    history.clear()
    head=start
    const frames=[]
    for(let tick=0;tick<900;tick++){
      for(let m=0;m<(tick*13)%19;m++){
        for(const [i,a]of arrays.entries()){
          const k=a.length/length
          for(let p=0;p<k;p++)a[head*k+p]=tick*1000+m*10+p+.02*i
        }
        head=(head+1)%length
      }
      const mark=history.mark(head)
      frames.push({mark,values:arrays.map(a=>a.slice())})
    }
    for(const back of [2,16,1,25,3,9,11,0]){
      const {mark,values}=frames.at(-1-back)
      history.seek(mark)
      assert.deepEqual(arrays,values)
    }
  }
})

test('a shutter press stores a change of controls in the current frame without extending the replay',()=>{
  const history=new RecentWaves(),state={time:12,free:0,handoff:0}
  const live=history.remember(state,1/60)
  state.free=state.handoff=1
  assert.equal(history.remember(state,0,true),live)
  assert.equal(history.count,1)
  assert.equal(history.get(0).at,1/60)
  assert.equal(history.get(0).wave.free,1)
  assert.equal(history.get(0).wave.handoff,1)
  state.time+=1/60
  history.remember(state,1/60)
  assert.equal(history.count,2)
})

