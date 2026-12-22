const paths: Record<string,string> = {
  play:'<path d="M6 4.2c0-1.25 1.3-1.95 2.35-1.3l12 7.8c.98.64.98 1.96 0 2.6l-12 7.8C7.3 21.75 6 21.05 6 19.8z" fill="currentColor" stroke="none"/>',
  slow:'<path d="M12 3a9 9 0 0 1 0 18M8.54 20.31a9 9 0 0 1-2.9-1.95M3.69 15.45A9 9 0 0 1 3 12m.69-3.45a9 9 0 0 1 1.95-2.91M8.55 3.69 9.3 3.4"/><path fill="currentColor" stroke="none" d="m9 7.25 7.5 4.75L9 16.75z"/>',
  pause:'<path d="M7.6 5v14M16.4 5v14" stroke-width="4"/>',
  sound:'<path d="M11 4 5.5 8.5H2.4v7h3.1L11 20zM15.2 8.2a5.4 5.4 0 0 1 0 7.6m3.3-11a10 10 0 0 1 0 14.4"/>',
  mute:'<path d="M11 4 5.5 8.5H2.4v7h3.1L11 20zM16 9l6 6m0-6-6 6"/>',
  full:'<path d="M8.5 4H4v4.5M15.5 4H20v4.5M8.5 20H4v-4.5M15.5 20H20v-4.5"/>',
  exit:'<path d="M8.5 4v4.5H4m11.5-4.5v4.5H20M8.5 20v-4.5H4M15.5 20v-4.5H20"/>',
  settings:'<path d="M9.4 4.2 10 2h4l.6 2.2 2.3 1.3L19 5l2 3.5-1.65 1.7v3.6l1.65 1.7-2 3.5-2.1-.5-2.3 1.3L14 22h-4l-.6-2.2-2.3-1.3L5 19l-2-3.5 1.65-1.7v-3.6L3 8.5 5 5l2.1.5z"/><circle cx="12" cy="12" r="3.25"/>',
  gamepad:'<path d="M7 5.8h10c2.2 0 3.8 1.6 4.25 4.2l1.2 6.35c.56 3.1-2.6 4.18-4.12 2.45l-2.2-2.45H7.87l-2.2 2.45c-1.52 1.73-4.68.65-4.12-2.45L2.75 10C3.2 7.4 4.8 5.8 7 5.8z"/><path d="M7.4 9.1v4.2M5.3 11.2h4.2M15.3 12.2h.1M18.25 10.1h.1"/>',
  pin:'<path d="M20 10c0 5.4-8 12-8 12s-8-6.6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="2.6"/>',
  mountain:'<path d="M1 19 8 7l3 4 4.1-7L23 19zM7 17l4-6m1.9-3 2.2 2.3L17 8"/>',
  left:'<path d="m14.6 5.8-6.2 6.2 6.2 6.2"/>',right:'<path d="m9.4 5.8 6.2 6.2-6.2 6.2"/>',
  close:'<path d="m5.5 5.5 13 13m-13 0 13-13"/>',
  check:'<path d="M4.5 12.2 10 17.7 20 6.5" stroke-width="3.3"/>',
  plus:'<path d="M5 12h14m-7-7v14"/>', minus:'<path d="M5 12h14"/>',
  restart:'<path d="M3.8 5v5h5M4 10a8.4 8.4 0 1 1 .8 6.1"/>',
  home:'<path d="m2 11 10-8 10 8M4.5 9.5V21h5v-7h5v7h5V9.5"/>',
  spirit:'<path d="M2 16c3 .8 4.1-2.1 5.1-4.6C9.4 5.4 16 4.8 21.8 8.2c-1.8 6.7-6.2 8.1-9 7.3m1-4.6c.1 4.5-3 7.5-7.2 8.2 1.8-1.8 2.8-3.5 3.1-5.8M7 11.5C6 8 4.3 7 2.4 7.1 4 8.6 4.7 10 5 12.5"/><path d="M17.8 9.7h.1" stroke-width="2.4"/>',
  face:'<path d="M7 3H3v4m14-4h4v4M3 17v4h4m10 0h4v-4M6 18c1-5 11-5 12 0"/><circle cx="12" cy="9" r="3.7"/>',
  chart:'<path d="M2.5 5.7 9 3l6 2 6.5-2v15L15 21l-6-2-6.5 2.4ZM9 3v16m6-14v16"/>',
  rear:'<path d="M4 9c1.8-4.2 12-6.5 16.2-.6 4 5.7-3.1 10.5-9.2 9.9M4 3.7V9h5.5M12 12l-3 8 3-1.5 3 1.5Z"/>',
  eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  camera:'<path d="M9 4h6l1.7 3h3.8A1.5 1.5 0 0 1 22 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 18.5v-10A1.5 1.5 0 0 1 3.5 7h3.8z"/><circle cx="12" cy="13" r="4"/>',
  video:'<rect x="2" y="5.5" width="13" height="13" rx="2"/><path d="m15 10 6.5-3.6v11.2L15 14"/>',
  wave:'<path d="M1.5 17q3 2 5 .3C9 14 8.2 8.7 13 6c3.8-2.2 7.1-.65 9.5 2.5-5-1.4-8.3 4.4-4.8 7.8 1.1 1.1 2.9 1.4 4.8.7M9 18q2.5-1.6 5 0q2.5 1.6 5 0"/>',
  ski:'<circle cx="15.5" cy="4" r="1.7" fill="currentColor" stroke="none"/><path d="m4.5 9.5 6-3 5.5 4 5-1M11 6.5l-3.2 5 6.2 3.7-3.3 3.2M2 15.9l16.5 5.3q2.4.5 3.4-1.2M1.5 6.2 14 11M2 12.6l5.4 1.7"/>',
  surf:'<circle cx="14.5" cy="4.1" r="1.7" fill="currentColor" stroke="none"/><path d="m2 10 6-2 5-1 5 3.3 4 1M13 7l-5 5.5 5.5 2-2.5 4m-3-6L6.5 16 3 17.2M1 19.2q15 2.4 22-6-1.4 6.9-12 7.5"/>',
  bike:'<circle cx="5.4" cy="16.7" r="4.2"/><circle cx="18.6" cy="16.7" r="4.2"/><circle cx="14" cy="3.6" r="1.7" fill="currentColor" stroke="none"/><path d="m11 18.2v-5l-4.1-2.7 4.5-4.7 3.3 3.6h3.5m-2.4.2 2.8 7.1"/>',
  climb:'<circle cx="10.3" cy="5.5" r="1.8" fill="currentColor" stroke="none"/><path d="M4 22l3.8-7 3.2-5.8 4.5-2.6L17 2M11 9.2 6 10l-3 3m4.8 2 5.7-1.6 1.4 4m5-14.5-2 6 2 3-3.5 7.5H13"/>'
}
export const icon = (key:string) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(paths[key]||'')+'</svg>'
export function applyIcons(on:ParentNode=document) {
  on.querySelectorAll<HTMLElement>('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon!))
}
