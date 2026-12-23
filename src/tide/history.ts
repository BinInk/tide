import { Vector2, Vector4 } from 'three'
import { dolphinClock } from './pod'
import type { SurfState } from '../levels/wave'

// Record just the last eight seconds. There are no screen-sized buffers.
// Keep the rendered pose rather than the physics endpoint, so the instant
// shown in a photo is one the player actually saw on screen.
const seconds=8,limit=64,capacity=seconds*limit+2
export class Still{
  at=0
  readonly wave:SurfState
  readonly glow=new Vector4()
  readonly aperture=new Vector4()
  readonly hinge=new Vector2(0,1)
  readonly pod=dolphinClock()
  readonly wisp=new Float32Array(40*4)
  readonly feet=new Float32Array(32*4)
  readonly trail=new Float32Array(512*4)
  spray=0
  constructor(wave:SurfState){this.wave={...wave}}
}
export class RecentWaves{
  private readonly frames:Still[]=[]
  private start=0
  private clock=0
  private last=-1
  count=0
  clear(){
    this.clock=this.count=this.start=0
    this.last=-1
  }
  get(index:number){
    if(index<0||index>=this.count||!Number.isInteger(index))throw RangeError('Invalid photo time')
    return this.frames[(this.start+index)%capacity]
  }
  // Recorded timestamps include focus, irregular refresh and dropped
  // frames. Do not assume that frames are spaced 1/60 s apart.
  nearest(at:number){
    if(!this.count)return -1
    let lo=0,hi=this.count-1
    while(lo<hi){
      const m=(lo+hi)>>1
      if(this.get(m).at<at)lo=m+1
      else hi=m
    }
    if(lo>0&&at-this.get(lo-1).at<this.get(lo).at-at)return lo-1
    return lo
  }
  remember(wave:SurfState,dt:number,force=false){
    this.clock+=dt
    if(!force&&this.clock-this.last<1/limit-1e-6)return
    if(this.count&&wave.time===this.get(this.count-1).wave.time){
      // Taking control or calling the spirit can change the pose between
      // physics ticks. A shutter press updates that instant in place.
      if(!force)return
      const frame=this.get(this.count-1)
      Object.assign(frame.wave,wave)
      frame.at=this.last=this.clock
      return frame
    }
    while(this.count&&(this.count>=capacity||this.clock-this.get(0).at>seconds+1e-6)){
      this.start=(this.start+1)%capacity
      this.count--
    }
    const i=(this.start+this.count++)%capacity
    const frame=this.frames[i]??=new Still(wave)
    frame.at=this.last=this.clock
    Object.assign(frame.wave,wave)
    return frame
  }
}

// Journal the emitted spray in pages aligned with the live, circular GPU
// buffers. Each particle is stored once. A time sample needs only a cursor.
// Reassemble each original attribute in two contiguous copies on seek.
export class SprayHistory {
  private readonly pages:Float32Array[][]=[]
  private readonly sizes:number[]
  private readonly count=14
  private page=0
  private previous=-1
  constructor(private streams:Float32Array[],private length:number){
    this.sizes=streams.map(stream=>stream.length/length)
  }
  clear(){
    this.page=0;this.previous=-1
  }
  private write(start:number,end:number){
    if(start===end)return
    const i=this.page%this.count
    const to=this.pages[i]??=this.streams.map(a=>new Float32Array(a.length))
    for(let j=0;j<to.length;j++){
      const k=this.sizes[j]
      to[j].set(this.streams[j].subarray(start*k,end*k),start*k)
    }
  }
  mark(head:number){
    if(this.previous<0||head<this.previous){
      this.write(this.previous<0?0:this.previous,this.length)
      this.page++
      this.previous=0
    }
    this.write(this.previous,head)
    this.previous=head
    return this.page*this.length+head
  }
  seek(mark:number){
    const page=Math.floor(mark/this.length),head=mark%this.length
    if(page<1||this.page-page>=this.count-1)throw RangeError('Expired spray')
    const before=this.pages[(page-1)%this.count],current=this.pages[page%this.count]
    for(let j=0;j<this.streams.length;j++){
      const offset=this.sizes[j]*head,out=this.streams[j]
      if(offset>0)out.set(current[j].subarray(0,offset))
      if(offset<out.length)out.set(before[j].subarray(offset),offset)
    }
  }
}
