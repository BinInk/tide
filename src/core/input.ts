import type { Controls, World } from './game'
import { idle } from './game'
import { clamp } from './math'
import { $, all } from '../ui/menu'

export interface Receiver {
  readonly world?:World
  readonly mode:string
  readonly isTouch:boolean
  keyboard(code:string,e:KeyboardEvent):boolean
  command(name:string):void
  padPress(name:string):void
  changeTouch(touch:boolean):void
  orbit(dx:number,dy:number,zoom:number):void
  awaken():void
}
const shortcuts=['KeyA','KeyD','KeyS','KeyW','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','ShiftLeft','ShiftRight','KeyQ','KeyE','KeyX']
function ndc(e:PointerEvent){
  return [e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2] as const
}
export class Input {
  private blocked=false
  private readonly down=new Set<string>()
  private readonly press=new Map<number,string>()
  private queuedJump=false
  private steer=0
  private pitch=0
  private id?:number
  private x=0
  private y=0
  private drag=false
  private lookId?:number
  private lookStart=0
  private lookAxis=0
  private span=0
  private stick=$('#stick')
  private surface=$('#world')
  private pad={x:0,y:0,spin:0,flip:0,cork:0,grab:0,tweak:0,gas:0,brake:0,slow:false,look:0,previous:[] as boolean[]}
  private controls=idle()
  private points=new Map<number,PointerEvent>()
  private pinch=0
  constructor(private game:Receiver) {
    document.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return
      if(!e.repeat)this.game.awaken()
      if(this.game.mode==='playing'&&shortcuts.includes(e.code)) {
        this.down.add(e.code)
        if(e.code==='Space'&&!e.repeat)this.queuedJump=true
        e.preventDefault()
      }else if(!e.repeat&&game.keyboard(e.code,e))e.preventDefault()
    })
    document.addEventListener('keyup',e=>this.down.delete(e.code))
    document.addEventListener('pointerdown',e=>{
      game.awaken()
      if(e.pointerType==='touch'&&!game.isTouch)game.changeTouch(true)
    },{capture:true})
    this.stick.addEventListener('pointerdown',e=>this.pointerDown(e,true))
    this.surface.addEventListener('pointerdown',e=>this.pointerDown(e,false))
    this.surface.addEventListener('contextmenu',e=>e.preventDefault())
    this.surface.addEventListener('wheel',e=>{
      if(game.mode!=='photo')return
      e.preventDefault();game.orbit(0,0,Math.exp(clamp(e.deltaY*.00145,-.29,.29)))
    },{passive:false})
    document.addEventListener('pointermove',e=>this.move(e))
    for(const evt of ['pointerup','pointercancel','lostpointercapture'] as const)
      document.addEventListener(evt,e=>this.up(e))
    all<HTMLButtonElement>('[data-input],#slow').forEach(el=>{
      el.addEventListener('contextmenu',e=>e.preventDefault())
      el.addEventListener('pointerdown',e=>{
        if(this.game.mode!=='playing')return
        e.preventDefault()
        const key=el.dataset.input||'slow'
        if(key==='jump')this.queuedJump=true
        this.press.set(e.pointerId,key)
        el.classList.add('on')
        el.setPointerCapture(e.pointerId)
      })
    })
  }
  private pointerDown(e:PointerEvent,stick:boolean){
    if(this.game.mode==='photo'){
      this.points.set(e.pointerId,e)
      this.pinch=this.separation()
      this.surface.setPointerCapture(e.pointerId)
      return
    }
    if(this.game.mode!=='playing')return
    if(!stick&&(e.button===2||e.pointerType==='touch'&&(this.id!==undefined||this.slow))){
      if(this.lookId!==undefined)return
      this.lookId=e.pointerId
      this.lookStart=e.clientX
      this.lookAxis=0
      this.surface.setPointerCapture(e.pointerId)
      return
    }
    if(this.id!==undefined)return
    if(!stick&&this.game.world?.tap) {
      this.game.world.tap(...ndc(e))
      return
    }
    this.id=e.pointerId
    const target=stick?this.stick:this.surface
    target.setPointerCapture(e.pointerId)
    const rect=target.getBoundingClientRect()
    this.x=stick?rect.x+rect.width*.5:e.clientX
    this.y=e.clientY
    this.span=stick?(rect.width-56)/2:clamp(rect.width*.13,60,174)
    this.drag=!stick
    this.move(e)
  }
  private separation(){
    if(this.points.size<2)return 0
    const [a,b]=[...this.points.values()]
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
  }
  private move(e:PointerEvent){
    if(this.game.mode==='photo'){
      const last=this.points.get(e.pointerId)
      if(!last)return
      this.points.set(e.pointerId,e)
      const d=this.separation()
      if(d&&this.pinch)this.game.orbit(0,0,this.pinch/d)
      else this.game.orbit((e.clientX-last.clientX)/innerWidth,(e.clientY-last.clientY)/innerHeight,1)
      this.pinch=d
      return
    }
    if(this.game.mode!=='playing')return
    if(this.lookId===e.pointerId){
      this.lookAxis=clamp((e.clientX-this.lookStart)/clamp(innerWidth*.23,73,380),-1,1)
      return
    }
    if(this.id===e.pointerId) {
      this.steer=clamp((e.clientX-this.x)/this.span,-1,1)
      this.stick.style.setProperty('--axis',this.steer*(this.stick.clientWidth-54)*.5+'px')
      this.pitch=clamp((this.y-e.clientY)/(this.drag?Math.min(innerHeight*.154,142):56),-1,1)
      this.stick.style.setProperty('--vertical',(-this.pitch*24)+'px')
      if(this.drag) this.pad.y=clamp((this.y-e.clientY)/Math.min(innerHeight*.18,160),-1,1)
    }else if(this.game.world?.highlight){
      this.surface.style.cursor=this.game.world.highlight(...ndc(e))?'pointer':'default'
    }
  }
  private up(e:PointerEvent){
    this.points.delete(e.pointerId);this.pinch=this.separation()
    if(this.lookId===e.pointerId){this.lookId=undefined;this.lookAxis=0}
    if(this.id===e.pointerId){
      this.steer=this.pitch=0;this.drag=false;this.id=undefined;this.pad.y=0
      this.stick.style.setProperty('--vertical','0')
      this.stick.style.setProperty('--axis','0')
    }
    if(this.press.has(e.pointerId)){
      const key=this.press.get(e.pointerId)
      this.press.delete(e.pointerId)
      if(!this.pressed(key!))$(key==='slow'?'#slow':'[data-input="'+key+'"]').classList.remove('on')
    }
  }
  private pressed(key:string){
    for(const p of this.press.values())if(p===key)return true
    return false
  }
  get commanded(){
    const p=this.pad
    return !!(this.id!==undefined||this.lookId!==undefined||this.queuedJump||this.down.size||this.press.size||
      p.slow||Math.abs(p.x)+Math.abs(p.look)+p.gas+p.brake>.048)
  }
  get slow(){return this.down.has('ShiftLeft')||this.down.has('ShiftRight')||this.pressed('slow')||this.pad.slow}
  get glance(){
    return clamp(Number(this.down.has('KeyE'))-Number(this.down.has('KeyQ'))+this.lookAxis+this.pad.look,-1,1)
  }
  clear(keepDrive=false){
    // A held throttle survives a retry. Clear jump, grip and turn inputs.
    for(const key of this.down)if(!keepDrive||key!=='KeyW'&&key!=='ArrowUp')this.down.delete(key)
    this.points.clear();this.press.clear()
    this.queuedJump=false;this.steer=this.pitch=0;this.id=undefined;this.pad.y=0
    this.stick.style.setProperty('--vertical','0')
    this.pad.spin=this.pad.flip=this.pad.cork=this.pad.grab=this.pad.tweak=0
    this.pad.x=0;this.pad.gas=0;this.pad.brake=0
    this.drag=false;this.lookId=undefined;this.lookAxis=0;this.pad.look=0;this.pad.slow=false
    this.stick.style.setProperty('--axis','0')
    this.surface.style.cursor=''
    all('.on[data-input],#slow.on').forEach(el=>el.classList.remove('on'))
  }
  sample():Controls {
    const key=(a:string,b:string)=>Number(this.down.has(a)||this.down.has(b))
    const c=this.controls
    c.steer=clamp(key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')+this.steer+this.pad.x,-1,1)
    c.gas=Math.max(key('KeyW','ArrowUp'),this.pad.y,this.pad.gas,Number(this.pressed('gas')))
    c.brake=Math.max(key('KeyS','ArrowDown'),-this.pad.y,this.pad.brake,Number(this.pressed('brake')))
    const down=(code:string)=>Number(this.down.has(code))
    c.spin=clamp(down('KeyD')-down('KeyA')+this.steer+this.pad.spin,-1,1)
    c.flip=clamp(down('ArrowUp')-down('ArrowDown')+this.pitch+this.pad.flip,-1,1)
    c.cork=clamp(down('ArrowRight')-down('ArrowLeft')+this.pad.cork+
      Number(this.pressed('rightRoll'))-Number(this.pressed('leftRoll')),-1,1)
    c.tweak=Math.max(down('KeyX'),this.pad.tweak,Number(this.pressed('tweak')))
    c.grab=Math.max(down('Space'),this.pad.grab,Number(this.pressed('jump')),c.tweak)
    c.jump=this.queuedJump
    this.queuedJump=false
    return c
  }
  controller(dt:number) {
    if(this.blocked)return
    let gp:Gamepad|null|undefined
    try {gp=navigator.getGamepads?.().find(g=>!!g?.connected)}
    catch {this.blocked=true;return}
    if(!gp) {
      this.pad.x=this.pad.gas=this.pad.brake=this.pad.look=0
      this.pad.spin=this.pad.flip=this.pad.cork=this.pad.grab=this.pad.tweak=0
      this.pad.slow=false
      this.pad.previous.length=0
      return
    }
    function axis(n:number){
      const v=gp?.axes[n]||0
      return Math.sign(v)*clamp((Math.abs(v)-.155)/.845)
    }
    const hit=(i:number)=>Boolean(gp?.buttons[i]?.pressed)
    const edge=(i:number)=>hit(i)&&!this.pad.previous[i]
    const active=this.game.mode==='playing'
    if(edge(9))this.game.padPress('pause')
    if(edge(1))this.game.padPress('back')
    if(active&&edge(10))this.game.padPress('chart')
    if(edge(8))this.game.padPress('chase')
    if(active&&edge(5))this.game.padPress('rear')
    if(edge(3))this.game.padPress('camera')
    if(edge(2))this.game.padPress('photo')
    if(edge(0)){
      if(active)this.queuedJump=true
      else this.game.padPress('ok')
    }
    if(!active){
      if(edge(14)||edge(4))this.game.padPress('previous')
      if(edge(15)||edge(5))this.game.padPress('next')
      if(edge(12))this.game.padPress('up')
      if(edge(13))this.game.padPress('down')
    }
    if(this.game.mode==='photo'){
      if(axis(0)||axis(1)||axis(3))this.game.orbit(axis(0)*dt*.44,axis(1)*dt*.45,Math.exp(axis(3)*dt*1.1))
    }
    for(let i=0;i<gp.buttons.length;i++)this.pad.previous[i]=hit(i)
    this.pad.slow=active&&hit(4)
    this.pad.look=active?axis(2):0
    this.pad.spin=axis(0)
    this.pad.flip=clamp(-axis(1)+Number(hit(12))-Number(hit(13)),-1,1)
    this.pad.cork=Number(hit(15))-Number(hit(14))
    this.pad.grab=Number(active&&hit(0))
    this.pad.tweak=Number(active&&hit(11))
    this.pad.x=clamp(axis(0)+Number(hit(15))-Number(hit(14)),-1,1)
    this.pad.gas=Math.max(gp.buttons[7]?.value||0,-axis(1),Number(hit(12)))
    this.pad.brake=Math.max(gp.buttons[6]?.value||0,axis(1),Number(hit(13)))
  }
}
