import type * as T from 'three'
import type { Moment } from './moment'
import type { Sport, Settings } from './catalog'

export interface Controls {
  steer:number
  gas:number
  brake:number
  jump:boolean
  // Continuous axes and pressure, independent of the one-shot jump edge.
  spin?:number
  flip?:number
  cork?:number
  grab?:number
  tweak?:number
}
export const idle = (): Controls => ({steer:0, gas:0, brake:0, jump:false})
export type Cue='turn'|'jump'|'landing'|'grip'|'pull'|'chain'|'barrel'|'goal'
export type RushCue='feather'|'rise'|'dive'|'release'
export type Encounter='breach'|'mist'|'first'|'second'|'open'|'caught'
export interface Effects {
  encounter?(event:Encounter):void
  cross?():void
  rush?(event:RushCue,side:number):void
  step?(power:number,shore:number):void
  trigger(event:Cue,strength?:number):void
  motion(speed:number,turn:number,air:number,texture:number,land?:number):void
}
export interface Stats {
  time:number
  distance:number
  section:string
  speed:number
  power:number
  best:number
  feature:number
  extra:number
  ending:number
  complete:boolean
  move:string
  detail:string
  shownUntil:number
}
export const stats = ():Stats=>({
  time:0,distance:0,section:'',speed:0,power:0,best:0,feature:0,extra:0,ending:0,complete:false,
  move:'',detail:'',shownUntil:0
})
export interface World {
  sport:Sport
  scene:T.Scene
  camera:T.PerspectiveCamera
  stats:Stats
  settings:Settings
  views:string[]
  view:number
  advance(dt:number, controls:Controls):void
  present(alpha:number,dt:number):void
  highlight?(x:number, y:number):boolean
  tap?(x:number,y:number):void
  orbit(dx:number,dy:number,scale:number):void
  render?(photograph?:boolean,reduced?:boolean):void
  setPhoto(enabled:boolean):void
  setShadowQuality(small:boolean):void
  dispose():void
}
export interface Env {
  moment:Moment
  renderer:T.WebGLRenderer
  settings:Settings
  fx:Effects
}
