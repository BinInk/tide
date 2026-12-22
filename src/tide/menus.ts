import { clock, type Settings } from '../core/catalog'
import { clamp } from '../core/math'
import type { Stats } from '../core/game'
import type { LightMode } from './passage'
import { icon } from '../ui/icons'

export const themes={
  passage:['穿浪入夜','穿过光圈，在落日与星空之间穿行'],
  sunset:['落日余晖','一路追着夕阳，滑过金色的外礁'],
  moonlight:['星海夜航','整段航程都在月光与蓝色浪花里']
} as const
export const lights=Object.keys(themes) as LightMode[]
export type Preference=Settings & { light:LightMode, stats:boolean }
const key='wildflow:tide:1'
export function read():Preference{
  const opt:Preference={
    light:'passage',score:.55,effects:.33,sound:true,music:true,hints:true,
    stats:false,quality:'auto',steady:matchMedia('(prefers-reduced-motion:reduce)').matches,records:{}
  }
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'{}')
    if(lights.includes(saved?.light))opt.light=saved.light
    if(['auto','high','low','ultra'].includes(saved?.quality))opt.quality=saved.quality
    for(const k of ['score','effects'] as const)
      if(Number.isFinite(saved?.[k]))opt[k]=clamp(saved[k])
    for(const k of ['sound','hints','steady','stats'] as const)
      if(typeof saved?.[k]==='boolean')opt[k]=saved[k]
  }catch { /* Local storage is optional for a downloaded game. */ }
  return opt
}
export function remember(settings:Preference){
  try{localStorage.setItem(key,JSON.stringify(settings))}catch{}
}
export type Modal='pause'|'settings'|'guide'|'finish'|'chart'
const row=(a:string,b:string)=>'<div class="pair"><span>'+a+'</span><b>'+b+'</b></div>'
function button(act:string,text:string,logo=''){
  return '<button class="sub" data-action="'+act+'">'+(logo?icon(logo):'')+text+'</button>'
}
const primary=(act:string,text:string)=>'<button class="mainButton" data-action="'+act+'">'+text+'</button>'
const head=(text:string,close=true)=>'<div class="head"><h2 id="heading">'+text+'</h2>'+(close?'<button class="round" data-action="back" aria-label="返回">'+icon('close')+'</button>':'')+'</div>'
const modes={auto:'自动',ultra:'4K',high:'高清',low:'流畅'}
export function options(s:Preference){
  function check(field:'stats'|'hints'|'steady'|'sound',text:string) {
    return '<label class="row">'+text+'<input type="checkbox" name="'+field+'" '+(s[field]?'checked':'')+'></label>'
  }
  function slide(field:'score'|'effects',text:string){
    const value=Math.round(s[field]*100)
    return '<label class="row">'+text+'<span class="slider"><input aria-label="'+text+'" type="range" name="'+field+'" min="0" max="100" value="'+value+'"><output>'+value+'%</output></span></label>'
  }
  const tabs=Object.entries(modes).map(([id,label])=>
    '<button aria-pressed="'+(s.quality===id)+'" data-quality="'+id+'">'+label+'</button>').join('')
  return head('设置')+'<div class="row">画质<span id="resolution"></span></div><div class="tabs">'+tabs+'</div>'+
    check('sound','声音')+slide('score','氛围音乐')+slide('effects','海浪与动作')+
    check('steady','减少镜头晃动')+check('stats','显示速度与距离')+check('hints','显示操作提示')+
    primary('back','完成')
}
export function guide(s:Preference,input:'touch'|'keyboard'|'gamepad'){
  const examples={
    touch:[
      ['转向 · 掉头','按住左下方向杆或左右滑动'],['加速 · 奔跑','向上滑或按住加速'],
      ['停下 · 后退','刹车，长按倒退'],['跳跃 · 波峰转体','轻点腾跃'],['查看海图','轻点地图图标'],['追逐 · 回望','点灵兽或回转图标'],
      ['慢动作环绕','按住慢放键，另一指横滑'],['切换视角 · 拍照','点镜头或相机图标'],['人像 · 回放','拍照时点人像或回看']
    ],
    keyboard:[
      ['转向 · 持续按住掉头','A / D　或　← / →'],['加速 · 岸上奔跑','W　或　↑'],
      ['刹车 · 持续按住倒退','S　或　↓'],['跳跃 · 波峰转体','空格'],['召唤或送别灵兽 · 回望','G · B'],
      ['慢动作 · 左右环顾','按住 Shift · Q / E'],['切换视角 · 拍照','C · P'],['人像 · 回放 · 保存照片','拍照时按 V · K · 空格'],
      ['海图 · 显示速度 · 暂停','N · H · Esc'],['静音 · 全屏','M · F'],['从首页随浪漫游','T']
    ],
    gamepad:[
      ['转向 · 掉头','左摇杆'],['加速或奔跑 · 刹车或后退','RT · LT'],['跳跃 · 波峰转体','A'],
      ['召唤或送别灵兽 · 回望','View · RB'],['慢动作 · 左右环顾','LB · 右摇杆'],
      ['切换视角 · 拍照','Y · X'],['人像 · 回放','拍照时按 Y · View'],['查看海图','按下左摇杆'],['暂停 · 返回','Start · B'],['从首页随浪漫游','Y']
    ]
  }
  return head('操作指南')+examples[input].map(([a,b])=>row(a,b)).join('')+
    '<p>自由冲浪时，松开转向就能保持航向。随时可以冲上沙滩，跑进海里再次上板。浪尖起跳或边转向边腾跃，试试抓板转体。'+
    (s.light==='passage'?'沿着浪壁穿过光圈，可以在落日和星夜之间往返。':'')+'</p>'+
    '<p>海图可以选岛，也能直接点海面，标出想去的地方。罗盘的箭头指向目标，白弧预估松开转向后的朝向。两者对齐时松开即可。金色菱形是上过岸的岛，蓝色光环代表穿过了这座岛的月门。</p>'+
    '<p>灵兽追逐时，跟着金色箭头，在同一座岛拾起两枚潮光，再穿过月门。蓝色小点指向灵兽。灵兽会化成水雾追上沙滩，急转或跳跃可以躲过冲刺。</p>'+
    '<p>随浪漫游会自动切浪、腾跃和变换视角，开始转向就能接手。拍照时可以回放最近八秒。播放途中也能转动镜头、切换人像，或随时暂停。</p>'+
    (input==='keyboard'?'<p>鼠标左键拖动可以转向和加减速，按住右键左右环顾。拍照时用左右键逐帧回看，按住 Shift 每次移动十帧。</p>':'')+
    primary('back','知道了')
}
export function pause(active=false,inland=false,canPlay=true){
  return head('暂停')+primary('back',inland?'继续探索':'继续冲浪')+
    (canPlay?button('chart','查看海图','chart')+button('summon',active?'结束追逐':'召唤灵兽','spirit'):'')+
    button('photo','拍照','camera')+button('guide','操作指南','gamepad')+
    button('settings','设置','settings')+button('restart','重新出发','restart')+button('home','回到岸边','home')
}
export function summary(st:Stats,gates:number,show:boolean){
  return head('抵达泻湖',false)+'<p>大溪地　·　特阿胡波奥　　 1.32 km</p>'+
    row('乘浪时间',clock(st.time))+row('最高速度',st.best.toFixed(1)+' km/h')+
    row('穿过浪管',st.feature.toFixed(1)+' 秒')+row('腾空时间',st.extra.toFixed(1)+' 秒')+
    (show?row('穿越光圈',gates+' / 3'):'')+
    primary('restart','再来一趟')+button('photo','拍照','camera')+button('home','回到岸边','home')
}
