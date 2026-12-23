import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector2, Vector3 } from 'three'
import { aperture, pupil } from '../src/tide/focus.ts'
import { DetailBudget, maxPhotoPixels } from '../src/tide/resolution.ts'

test('automatic quality preserves native 4K through isolated loading and resize delays',()=>{
  const q=new DetailBudget()
  let px=maxPhotoPixels
  for(let i=0;i<2000;i++){
    if(i%479===0)q.clear()
    px=q.step(i%142===0?.0999:1/60,px,px)
    assert.equal(px,maxPhotoPixels)
  }
})

test('persistent frame delays reduce resolution, a sustained recovery brings detail back',()=>{
  const q=new DetailBudget()
  let px=maxPhotoPixels
  for(let i=0;i<63;i++)px=q.step(1/34,px,px)
  assert.ok(px<maxPhotoPixels*.72)
  const low=px
  for(let i=0;i<200;i++)px=q.step(1/60,px,px)
  assert.equal(px,low)
  for(let i=0;i<2500;i++)px=q.step(1/60,px,px)
  assert.equal(px,maxPhotoPixels)
})

test('performance fallback stays bounded and uses the actual drawing buffer',()=>{
  const q=new DetailBudget()
  let px=maxPhotoPixels
  for(let i=0;i<45;i++)px=q.step(1/26,2_100_000,px)
  assert.ok(px<1_300_000)
  for(let i=0;i<300;i++)px=q.step(.096,px,px)
  assert.ok(px<=751000&&px>=729000)
  for(const duration of [0,NaN,Infinity,-1,6])assert.equal(q.step(duration,px,px),px)
})

test('live portrait focus matches the still aperture at different distances and aspect ratios',()=>{
  for(const [w,h] of [[390,844],[1920,1080],[3840,2160]]){
    const c=new PerspectiveCamera(37+Math.max(0,1-w/h)*24,w/h,.065,1024)
    for(const d of [.56,.984,1.77,3.61]){
      const coc=aperture(c,d,h,new Vector2())
      for(const z of [.37,d,2*d,182]){
        const depth=.5+.5*new Vector3(0,0,-z).project(c).z
        const expected=(1/d-1/z)*pupil*h*.5*c.projectionMatrix.elements[5]
        assert.ok(Math.abs(coc.x+coc.y*depth-expected)<1e-8)
      }
    }
  }
})

test('auto quality can recover from several slow windows without a permanent low ceiling',()=>{
  const controller=new DetailBudget()
  let target=maxPhotoPixels
  const pace=(seconds,hz)=>{
    for(let i=0;i<seconds*hz;i++)target=controller.step(1/hz,target,target)
  }
  pace(7,31)
  assert.ok(target<3_000_000)
  pace(150,60)
  assert.equal(target,maxPhotoPixels)
})

