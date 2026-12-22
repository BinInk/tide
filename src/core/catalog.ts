export const SPORTS = ['ski', 'surf', 'bike', 'climb'] as const
export type Sport = typeof SPORTS[number]
export type Quality = 'auto' | 'high' | 'low' | 'ultra'
export type Settings = {
  sound: boolean, music: boolean, effects: number, score: number, quality: Quality,
  steady: boolean, hints: boolean, records: Partial<Record<Sport, number>>
}
export const DEFAULTS: Settings = {
  sound:true, music:true, effects:0.8, score:0.54, quality:'auto', steady:false, hints:true, records:{}
}
export const catalog = {
  ski: {
    name:'高山滑雪', en:'Alpine Skiing', place:'瑞士 · 采尔马特', where:'Zermatt', stat:'3,089 m', icon:'mountain', sky:'zermatt',
    length:2640, feature:'连续刻滑', unit:'次', main:'极速', aux:'腾空时间',
    tip:'左右转向，在粉雪里画出连续的 S 弯。',
    actions:[['A D','转向刻滑'],['W','收身加速'],['S','推雪减速'],['SPACE','蹬地跳跃']],
    touch:['转向','加速','刹车','跳跃'],
    insight:'压低重心加速，转弯时换刃。离地后按住方向键，在空中转体。'
  },
  surf: {
    name:'海岛冲浪', en:'Surfing', place:'大溪地 · 特阿胡波奥', where:'Teahupo’o', stat:'6.5 m', icon:'wave', sky:'tahiti',
    length:1320, feature:'浪管穿行', unit:'s', main:'极速', aux:'腾空时间',
    tip:'向右爬上浪壁，向左切回浪底，来回转向积攒速度。',
    actions:[['A D','沿浪壁转向'],['W','压板加速'],['S','减速蓄势'],['SPACE','腾跃出浪']],
    touch:['转向','加速','减速','腾跃'],
    insight:'靠近右侧浪峰时起跳更高。浪头卷起时，保持在浪壁与浪底之间穿过浪管。'
  },
  bike: {
    name:'山地速降', en:'Downhill MTB', place:'加拿大 · 惠斯勒', where:'Whistler', stat:'1,850 m', icon:'mountain', sky:'whistler',
    length:1740, feature:'飞跃次数', unit:'次', main:'极速', aux:'腾空时间',
    tip:'沿林道压弯，在坡顶起跳，腾空时转向甩尾。',
    actions:[['A D','压弯转向'],['W','蹬踏加速'],['S','制动减速'],['SPACE','提车跳跃']],
    touch:['转向','加速','制动','跳跃'],
    insight:'弯道有方向辅助，可以放松滑行。利用上坡起跳，在空中按住方向键甩尾。'
  },
  climb: {
    name:'峭壁攀登', en:'Rock Climbing', place:'美国 · 优胜美地', where:'Yosemite', stat:'2,307 m', icon:'mountain', sky:'yosemite',
    length:42, feature:'完成动作', unit:'步', main:'攀升高度', aux:'跨步次数',
    tip:'点击发光的岩点攀登，或按住 W 连续向上。',
    actions:[['A D','选左 / 右路线'],['W','向上攀登'],['S','向下攀爬'],['SPACE','跨步上攀']],
    touch:['选线','攀登','下移','跨步'],
    insight:'点击亮起的岩点选择落手位置。跨步可以跳过一个岩点，停下时随时欣赏山谷。'
  }
} as const

declare global {
  var ASSETS: Record<string,string>
  const __DEV__: boolean
}
export const asset = (key:string) => ASSETS[key+'.webp']
export const readSettings = ():Settings=>{
  const out:Settings={...DEFAULTS,records:{}}
  try {
    const saved=JSON.parse(localStorage.getItem('wf:v1') || '{}')
    for(const key of ['sound','music','steady','hints'] as const){
      if(typeof saved?.[key]==='boolean')out[key]=saved[key]
    }
    for(const key of ['effects','score'] as const){
      if(Number.isFinite(saved?.[key]))out[key]=Math.max(0,Math.min(1,saved[key]))
    }
    if(['low','auto','high'].includes(saved?.quality))out.quality=saved.quality
    for(const kind of SPORTS){
      const value=saved?.records?.[kind]
      if(Number.isFinite(value)&&value>0)out.records[kind]=value
    }
  }catch { /* Existing saves may be malformed, or storage may be disabled. */ }
  return out
}
export function keep(settings:Settings) {
  try {localStorage.setItem('wf:v1',JSON.stringify(settings))} catch { /* Private browsing may disable storage. */ }
}
export const two = (n:number) => String(n).padStart(2,'0')
export const clock = (t:number) => two(Math.floor(t/60))+':'+two(Math.floor(t%60))
