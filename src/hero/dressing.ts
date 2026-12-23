import { characters, look, saveLook } from './look'
import { $ } from '../ui/menu'
import { v3 } from '../world/graphics'
import { ground } from '../cove/shore'
import { sampleSea } from '../cove/water'
import type { SurfWorld } from '../levels/surf'

// This is the same rider and camera used during a ride. The menu simulation
// remains parked while the preview animates a copy of its inputs.
type Choice='face'|'hair'|'flower'|'tone'|'suit'|'view'
function options(field:Choice,labels:string[],colors?:string[]){
  return labels.map((label,i)=>`<button data-pick="${field}" data-index="${i}" aria-label="${label}" title="${label}">${colors?'<i style="background:'+colors[i]+'"></i>':label}</button>`).join('')
}
const views=[.258,.42,1.29,1.08]
const suitNames=['珊瑚橙','薄荷青','绯樱粉','海水蓝']
const toneNames=['栗棕','黑茶','青墨']
const markup=`
<div class="turn" tabindex="0" aria-label="拖动或按左右方向键旋转人物">
  <div class="try">${options('view',['近景','全身','跑步','冲浪'])}</div>
  <small>左右拖动旋转</small>
</div>
<section class="wardrobe">
  <header><h2>我的角色</h2><button data-action="back" aria-label="取消并返回" title="取消并返回">×</button></header>
  <div class="fittings">
    <div class="faces">${options('face',characters.map(c=>c.name))}</div>
    <label>脸型<span>窄</span><input type="range" name="cheek" min="0" max="100" aria-label="脸颊宽度"><span>圆</span></label>
    <label>眼睛<span>小</span><input type="range" name="eyes" min="0" max="100" aria-label="眼睛大小"><span>大</span></label>
    <div>发型<b>${options('hair',['高马尾','长卷发','侧编发'])}</b></div>
    <div>发色<em id="tintName"></em><b>${options('tone',toneNames,['#75432c','#352329','#1e263d'])}</b></div>
    <div>发饰<b>${options('flower',['无','鸡蛋花'])}</b></div>
    <div>冲浪服<em id="suitName"></em><b>${options('suit',suitNames,['#fc7458','#89ecd5','#f38ca7','#64b7ff'])}</b></div>
  </div>
  <footer><button class="reset-look">恢复预设</button><button data-action="wear">保存并使用</button></footer>
</section>`

export class Dressing{
  private el=$('#closet')
  private original={...look}
  private view=0
  private azimuth=0
  private time=0
  private focus=v3()
  private turn:HTMLElement
  private readonly switcher:HTMLElement
  constructor(private w:SurfWorld){
    const el=this.el
    el.innerHTML=markup
    this.turn=$('.turn',el)
    this.switcher=$('.try',el)
    el.addEventListener('click',e=>{
      const node=(e.target as Element).closest('button')
      if(!node)return
      const key=node.dataset.pick as Choice
      const i=Number(node.dataset.index)
      if(node.classList.contains('reset-look'))Object.assign(look,characters[look.face])
      else if(key==='face')Object.assign(look,characters[i])
      else if(key==='view'){
        this.view=i
        this.azimuth=views[i]
      }else if(key)look[key]=i
      else return
      this.sync()
    })
    el.addEventListener('input',e=>{
      const slider=e.target as HTMLInputElement
      if(slider.name==='cheek'||slider.name==='eyes')look[slider.name]=slider.valueAsNumber
    })
    const target=this.turn
    let x=0
    target.addEventListener('pointerdown',e=>{
      if((e.target as Element).closest('button')||!e.isPrimary)return
      x=e.clientX
      target.setPointerCapture(e.pointerId)
    })
    target.addEventListener('pointermove',e=>{
      if(!target.hasPointerCapture(e.pointerId))return
      this.azimuth+=(e.clientX-x)*5.33/target.clientWidth
      x=e.clientX
    })
    target.addEventListener('keydown',e=>{
      if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
        e.preventDefault()
        this.azimuth+=e.code==='ArrowLeft'?-.15:.15
      }
    })
  }
  private sync(){
    this.el.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach(button=>{
      const key=button.dataset.pick as Choice
      button.setAttribute('aria-pressed',String(Number(button.dataset.index)===(key==='view'?this.view:look[key])))
    })
    for(const key of ['eyes','cheek'] as const)$<HTMLInputElement>(`input[name=${key}]`,this.el).valueAsNumber=look[key]
    $('#tintName',this.el).textContent=toneNames[look.tone]
    $('#suitName',this.el).textContent=suitNames[look.suit]
  }
  open(){
    Object.assign(this.original,look)
    this.view=0
    this.azimuth=views[0]
    this.time=0
    this.el.hidden=false
    this.sync()
    $('.fittings',this.el).scrollTop=0
    this.turn.focus({preventScroll:true})
  }
  close(accept=false){
    if(!accept)Object.assign(look,this.original)
    this.el.hidden=true
    this.w.camera.clearViewOffset()
    this.w.previewRider(0)
    this.w.present(1,0)
    return !accept||saveLook()
  }
  draw(dt:number){
    const w=this.w,c=w.camera,a=w.sim.value
    const near=this.view===0,run=this.view===2,surf=this.view===3
    const t=this.time+=dt
    const x=surf?-34:-49,z=surf?-32:-87
    const turn=Math.sin(t*1.32),load=.5+.5*Math.sin(2.64*t-.56)
    Object.assign(a,w.sim.state,{
      x,z,free:1,u:x,s:-z,land:surf?0:1,pace:run?1:0,stride:t*11.86,time:3+t,
      speed:surf?14+load*4:run?5.85:0,yaw:0,drive:surf?.26+.47*load:0,driveCycle:t*2.64,
      lean:surf?.634*turn:0,air:0,roll:surf?.224*turn:0,
      pitch:surf?.065+.066*Math.cos(2.64*t):0,curl:0,steer:surf?.681*Math.sin(t*1.32+.346):0,lookBack:0,landSlope:0,landCross:0,
      wind:0,kick:0,power:0,impact:0,brake:0,thrust:0
    })
    if(!surf){
      a.landSlope=(ground(x,z-.2)-ground(x,z+.2))/.4
      a.landCross=(ground(x+.2,z)-ground(x-.2,z))/.4
    }
    a.y=a.ground=surf?sampleSea(x,-z,a).y-.041:ground(x,z)
    const width=innerWidth,height=innerHeight
    const {clientWidth:vw,clientHeight}=this.turn
    // Reserve screen space for the pose selector, including when a
    // phone is rotated mid-preview. The face can share the lower
    // shoulder area, but the feet and board need the whole free area.
    const free=this.switcher.offsetTop
    const vh=Math.min(clientHeight,Math.max(1,free)*(near?1.35:1.056))
    const room=Math.min(vh/height,vw/height*(surf?.84:1.1))
    const d=(near?.735:surf?3.72:3.37)/Math.max(room,.2)
    const target=this.focus
    w.previewRider(near?d-.049:d)
    if(near){
      w.surfer.face.updateWorldMatrix(true,false)
      w.surfer.face.localToWorld(target.set(0,.113,-.041))
    }else target.set(x,a.y+(surf?.685:.842),z)
    c.up.set(0,1,0)
    c.position.set(Math.sin(this.azimuth)*d,.034*d,-Math.cos(this.azimuth)*d).add(target)
    c.lookAt(target)
    c.fov=39
    c.setViewOffset(width,height,(width-vw)*.5,(height-vh)*.5+.031*vh,width,height)
    c.updateMatrixWorld(true)
  }
}
