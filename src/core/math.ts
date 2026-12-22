export const PI = Math.PI
export const TAU = 2*PI
export const clamp = (v:number, a=0, b=1)=>Math.min(b, Math.max(a,v))
export const mix = (a:number, b:number, t:number)=>a+(b-a)*t
export const smooth = (a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export const damp = (v:number,to:number,sharpness:number,dt:number)=>to+(v-to)*Math.exp(-sharpness*dt)
export const radians = (deg:number)=>deg*(PI/180)
export const gauss = (v:number)=>Math.exp(-v*v)
export const bell = (start:number,end:number,x:number,edge:number)=>smooth(start,start+edge,x)*smooth(end,end-edge,x)
export function rng(seed:number) {
  return ()=>{
    let t=seed+=0x6D2B79F5
    t=Math.imul(t^(t>>>15), t|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  }
}
export function hash(x:number,y:number) {
  let k=Math.imul(x,374761393)+Math.imul(y,668265263)
  k = Math.imul(k^(k>>>13),1274126177)
  return ((k^(k>>>16))>>>0)/4294967296
}
// Value noise from a repeatable lattice. Geometry and physical samples use the same surface.
export function noise(x:number,y:number) {
  const ix=Math.floor(x),iy=Math.floor(y)
  const u=smooth(0,1,x-ix),v=smooth(0,1,y-iy)
  return mix(mix(hash(ix,iy),hash(ix+1,iy),u),mix(hash(ix,iy+1),hash(ix+1,iy+1),u),v)*2-1
}
export function fbm(x:number,y:number,octaves=4) {
  let sum=0, amp=.57
  for(let i=0;i<octaves;i++){
    sum+=noise(x,y)*amp
    const a=x*1.93-y*.71
    y=y*1.93+x*.71
    x=a+31.32
    amp*=.51
  }
  return sum
}
// Numeric state snapshots only. Never feed interpolated values back to the simulation.
export function interpolate<T extends Record<string,number>>(out:T, prev:T, now:T, alpha:number){
  for(const k in now) out[k] = mix(prev[k],now[k],alpha) as T[typeof k]
  return out
}
// A landing drives equipment compression, then releases. This response
// starts with zero velocity and peaks just after contact, keeping the
// character and all the views in phase without a one-frame pose change.
export class Compression {
  private age=2
  private strength=0
  constructor(private readonly crest:number){}
  hit(force:number){this.age=0;this.strength=force}
  inherit(other:Compression){this.age=other.age*this.crest/other.crest;this.strength=other.strength}
  step(dt:number){
    this.age+=dt
    const t=this.age/this.crest
    return t>=9?0:this.strength*t*t*Math.exp(2-2*t)
  }
}
export const TICK=1/120
export class Ticker {
  private debt=0
  reset(){this.debt=0}
  advance(dt:number,tick:()=>void){
    this.debt+=Math.min(Math.max(0,dt),.10)
    while(this.debt>=TICK-1e-10){tick();this.debt-=TICK}
    return clamp(this.debt/TICK)
  }
}
