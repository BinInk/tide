import { SPORTS, type Sport, asset, catalog } from '../core/catalog'
import { icon, applyIcons } from './icons'

export const $ = <T extends HTMLElement=HTMLElement>(selector:string, root:ParentNode=document) => root.querySelector<T>(selector)!
export const all = <T extends HTMLElement=HTMLElement>(selector:string, root:ParentNode=document) => Array.from(root.querySelectorAll<T>(selector))
export const label = (selector:string,value:string) => {
  const el = $(selector)
  if (el.textContent!==value) el.textContent=value
}
export function pressed(selector:string,enabled:boolean) { $(selector).setAttribute('aria-pressed',String(enabled)) }

export class Menu {
  current: Sport = 'ski'
  constructor() {
    applyIcons()
    for(const key of SPORTS) {
      const img=new Image()
      img.alt=''
      img.src=asset(key)
      img.id='cover-'+key
      $('#art').appendChild(img)
      const button=document.createElement('button')
      button.id='choose-'+key
      button.className='choose'
      button.dataset.select=key
      button.style.setProperty('--src','url("'+asset(key)+'")')
      button.innerHTML='<span class="label">'+icon(key)+catalog[key].name+'</span><span class="tick">'+icon('check')+'</span>'
      $('#choices').appendChild(button)
    }
    this.select(this.current,true)
  }
  step(n:number){ this.select(SPORTS[(SPORTS.indexOf(this.current)+n+4)%4]) }
  select(sport:Sport, init=false) {
    if (!init && sport===this.current) return
    for (const key of SPORTS) {
      $('#cover-'+key).className = key===sport ? 'shown' : key===this.current?'last':''
      pressed('#choose-'+key,key===sport)
    }
    this.current=sport
    const c=catalog[sport]
    label('#english',c.en)
    label('#title',c.name)
    label('#place',c.place)
    $('#stat-icon').innerHTML=icon(c.icon)
    label('#stat',c.stat)
    if (!init) $('.intro').animate([{opacity:.1,transform:'translateY(9px)'},{opacity:1,transform:'none'}],{duration:360,easing:'cubic-bezier(.15,.7,.23,1)'})
  }
}
