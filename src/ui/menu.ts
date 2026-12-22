export const $ = <T extends HTMLElement=HTMLElement>(selector:string, root:ParentNode=document) => root.querySelector<T>(selector)!
export const all = <T extends HTMLElement=HTMLElement>(selector:string, root:ParentNode=document) => Array.from(root.querySelectorAll<T>(selector))
export const label = (selector:string,value:string) => {
  const el = $(selector)
  if (el.textContent!==value) el.textContent=value
}
export function pressed(selector:string,enabled:boolean) { $(selector).setAttribute('aria-pressed',String(enabled)) }
