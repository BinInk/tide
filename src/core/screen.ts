import * as T from 'three'
import { clamp } from './math'
import { DetailBudget, maxPhotoPixels } from '../tide/resolution'
import type { World } from './game'
import type { Settings } from './catalog'

export class Screen {
  readonly renderer:T.WebGLRenderer
  private average=1/60
  private timer=0
  private budget=3_500_000
  private small=0
  private lastSize=0
  private readonly detail=new DetailBudget()
  constructor(canvas:HTMLCanvasElement,private settings:Settings,private cinema=false){
    if(cinema)this.budget=maxPhotoPixels
    const renderer=this.renderer=new T.WebGLRenderer({
      canvas,antialias:!cinema,alpha:false,powerPreference:'high-performance',stencil:false,
      preserveDrawingBuffer:false
    })
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    renderer.setClearColor(0x102337)
    this.resize()
  }
  resize(active?:World) {
    const w=Math.max(innerWidth,1),h=Math.max(innerHeight,1)
    const q=this.settings.quality
    const budget=q==='ultra'?maxPhotoPixels:q==='high'?6_220_800:q==='low'?1_036_800:this.budget
    const dpr=devicePixelRatio||1
    const cap=this.cinema?(q==='high'||q==='ultra'?Infinity:q==='low'?1:clamp(dpr,1.5,2.5)):Math.min(q==='high'?2.25:q==='low'?1:2,dpr)
    const ratio=Math.min(cap,Math.sqrt(budget/(w*h)),this.renderer.capabilities.maxTextureSize/Math.max(w,h))
    const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio))
    const r=this.renderer
    if(r.domElement.width!==width||r.domElement.height!==height)
      r.setSize(width,height,false)
    this.lastSize=width*height
    if(active){
      active.setShadowQuality(q==='low'||q==='auto'&&this.budget<1_350_000)
      active.camera.aspect=w/h
      active.camera.updateProjectionMatrix()
    }
  }
  begin(){this.detail.clear()}
  async prime(world:World) {
    this.timer=0;this.small=0;this.average=1/60
    this.resize(world)
    world.present(1,0)
    const renderer=this.renderer
    await renderer.compileAsync(world.scene,world.camera)
    this.draw(world)
  }
  adjust(dt:number,world:World) {
    if(dt<=0||dt>.15||this.settings.quality!=='auto')return
    if(this.cinema){
      const next=this.detail.step(dt,this.lastSize,this.budget)
      if(next!==this.budget){
        this.budget=next
        this.resize(world)
      }
      return
    }
    this.average+=(dt-this.average)*clamp(dt*2.17)
    this.timer+=dt
    if(this.timer<1.65)return
    this.timer=0
    const old=this.budget
    if(this.average>.021&&this.lastSize>780000) {
      this.budget=Math.max(720000,this.lastSize*.75)
      this.small=0
    }else if(this.average<.01735&&++this.small>=4){
      this.budget=Math.min(3_500_000,this.budget*1.18)
      this.small=0
    }
    if(old!==this.budget)this.resize(world)
  }
  draw(world:World){
    const reduced=this.settings.quality==='auto'&&this.budget<maxPhotoPixels
    if(world.render)world.render(false,reduced)
    else this.renderer.render(world.scene,world.camera)
  }
  async save(world:World) {
    const r=this.renderer
    const width=r.domElement.width,height=r.domElement.height
    const scale=Math.min(2,Math.sqrt(6280000/(width*height)))
    const size=Math.min(Math.sqrt(maxPhotoPixels/(innerWidth*innerHeight)),r.capabilities.maxTextureSize/Math.max(innerWidth,innerHeight))
    const w=this.cinema?Math.round(innerWidth*size):Math.round(width*scale)
    const h=this.cinema?Math.round(innerHeight*size):Math.round(height*scale)
    let blob:Blob|null
    try {
      r.setSize(w,h,false)
      if(this.cinema&&world.render)world.render(true)
      else this.draw(world)
      blob=await new Promise<Blob|null>(resolve=>r.domElement.toBlob(resolve,'image/png'))
    }finally{
      this.resize(world);this.draw(world)
    }
    if(!blob)throw new Error('No image')
    const url=URL.createObjectURL(blob)
    const a=document.createElement('a')
    a.href=url;a.download='Wildflow-'+world.sport+'-'+Date.now()+'.png'
    document.body.appendChild(a);a.click();a.remove()
    window.setTimeout(()=>URL.revokeObjectURL(url),60000)
  }
  clear(){
    this.renderer.renderLists.dispose()
    this.renderer.clear()
  }
}
