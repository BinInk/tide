import type { SurfState } from '../levels/wave'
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
export type Preference=Settings & { light:LightMode, stats:boolean, surges:boolean }
const key='wildflow:tide:1'
export function read():Preference{
  const opt:Preference={
    light:'passage',score:.55,effects:.33,sound:true,music:true,hints:true,
    stats:false,surges:true,quality:'auto',steady:matchMedia('(prefers-reduced-motion:reduce)').matches,records:{}
  }
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'{}')
    if(lights.includes(saved?.light))opt.light=saved.light
    if(['auto','high','low','ultra'].includes(saved?.quality))opt.quality=saved.quality
    for(const k of ['score','effects'] as const)
      if(Number.isFinite(saved?.[k]))opt[k]=clamp(saved[k])
    for(const k of ['sound','hints','steady','stats','surges'] as const)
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
  function check(field:'surges'|'stats'|'hints'|'steady'|'sound',text:string) {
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
    check('surges','随机巨浪与冲刺　·　下次出发')+check('steady','减少镜头晃动')+check('stats','常显速度与距离')+check('hints','显示操作提示')+
    primary('back','完成')
}
export function guide(s:Preference,input:'touch'|'keyboard'|'gamepad',fromHome=false){
  const examples={
    touch:[
      ['转向 · 掉头','按住左下方向杆或左右滑动'],['加速 · 奔跑','向上滑或按住加速'],
      ['停下 · 后退','刹车，长按倒退'],['爬壁 · 下切','朝浪壁推 · 反向推'],['飞出浪唇','上升时轻点腾跃'],['空中转体 · 前后翻','方向杆左右 · 上下'],['侧翻 · 抓板','左翻或右翻 · 按住抓板或探身'],['查看海图','轻点地图图标'],['追逐 · 回望','点灵兽或回转图标'],
      ['慢动作环绕','按住慢放键，另一指横滑'],['切换视角 · 拍照','点镜头或相机图标'],['人像 · 回放','拍照时点人像或回看']
    ],
    keyboard:[
      ['转向 · 持续按住掉头','A / D　或　← / →'],['加速 · 岸上奔跑','W　或　↑'],
      ['刹车 · 持续按住倒退','S　或　↓'],['左壁 · 右壁','A · D 爬壁，反打下切'],['高度条变金 · 飞出浪唇','空格'],['重试同一道浪 · 仅练习','R'],['空中转体 · 前后翻 · 侧翻','A / D · ↑ / ↓ · ← / →'],['抓板 · 探身抓板','空中按住空格 · X'],['召唤或送别灵兽 · 回望','G · B'],
      ['慢动作 · 左右环顾','按住 Shift · Q / E'],['切换视角 · 拍照','C · P'],['人像 · 回放 · 保存照片','拍照时按 V · K · 空格'],
      ['寻浪 · 海图选浪','J · N'],['显示速度 · 暂停','H · Esc'],['静音 · 全屏','M · F'],['从首页随浪漫游','T']
    ],
    gamepad:[
      ['转向 · 掉头','左摇杆'],['加速或奔跑 · 刹车或后退','RT · LT'],['爬壁 · 下切','向浪壁推 · 反向推'],['起跳 · 飞出浪唇','A'],['空中转体 · 前后翻','左摇杆左右 · 上下'],['侧翻 · 抓板 · 探身抓板','十字键左右 · A · 按下右摇杆'],
      ['召唤或送别灵兽 · 回望','View · RB'],['慢动作 · 左右环顾','LB · 右摇杆'],
      ['切换视角 · 拍照','Y · X'],['人像 · 回放','拍照时按 Y · View'],['查看海图','按下左摇杆'],['暂停 · 返回','Start · B'],['从首页随浪漫游','Y']
    ]
  }
  return head('操作指南')+
    (fromHome&&s.surges?'<button class="practice" data-action="practice">浪壁练习　·　直行迎浪'+(input==='keyboard'?'　L':'')+'　›</button>':'')+
    examples[input].map(([a,b])=>row(a,b)).join('')+
    (s.surges?'<p>从金羽一侧顺浪切入。直行可以贴底穿管，逆向会被白水推开。↻ 往左爬壁，↺ 往右爬壁。松手后靠惯性滑行，反打可以提前下切。爬得越高，越需要留住板速。速度不够会滑落。</p><p>高度条变金时，按起跳从浪壁飞出。想回旋一圈，先碰金羽提速，持续向浪壁侧压板，顺着卷下的浪唇过顶。浪口随时可能合拢。</p>':'')+
    '<p>腾空后按住方向翻转，几个方向可以叠加。抓板会加快旋转。两侧白线快合拢时，松开方向收板，板头顺着航向，板底贴着浪面落水。'+
    (s.surges?'漂亮落水能加速，趁势冲向下一道浪。':'')+'</p>'+
    '<p>自由冲浪时，松开转向就能保持航向。随时可以冲上沙滩，跑进海里再次上板。'+
    (s.light==='passage'?'穿过海面上的光圈，可以在落日和星夜之间往返。':'')+'</p>'+
    '<p>按 J 或轻点「寻浪」可连续指引下一道浪，再按一次关闭。海图上的蓝色弧线代表正在起伏的浪，白点是入口，沿箭头方向顺浪切入。你在浪尾时，指引会先带你绕到外侧。在海图里点「寻浪」可切换附近的浪，也能点弧线、岛屿或任意海面来标记。罗盘的箭头指向目标，白弧预估松开转向后的朝向。两者对齐时松开即可。金色菱形是上过岸的岛，蓝色光环代表穿过了这座岛的月门。</p>'+
    '<p>灵兽追逐时，跟着金色箭头，在同一座岛拾起两枚潮光，再穿过月门。蓝色小点指向灵兽。灵兽会化成水雾追上沙滩，急转或跳跃可以躲过冲刺。</p>'+
    '<p>随浪漫游会自动切浪、腾跃和变换视角，开始转向就能接手。拍照时可以回放最近八秒。播放途中也能转动镜头、切换人像，或随时暂停。</p>'+
    (input==='keyboard'?'<p>鼠标左键拖动可以转向和加减速，按住右键左右环顾。拍照时用左右键逐帧回看，按住 Shift 每次移动十帧。</p>':'')+
    primary('back','知道了')
}
export function pause(active=false,inland=false,canPlay=true,picked=0,laps=0,peak=0,streak=0,total=0,ride?:SurfState,practice=false){
  const air=streak||total?'<br>空中动作 '+total+' 次　最佳连浪 × '+streak:''
  const wall=ride?.rides?'<br>最高爬壁 '+ride.highMark.toFixed(1)+' m　下切 '+ride.carves+' 次　飞出 '+ride.pops+' 次':''
  return head('暂停')+((picked||laps||air||wall)?'<p class="record">金羽 '+picked+'　回旋 '+laps+' 圈　极速 '+Math.round(peak)+' km/h'+wall+air+'</p>':'')+primary('back',inland?'继续探索':'继续冲浪')+
    (canPlay?button('chart','查看海图','chart')+button('summon',active?'结束追逐':'召唤灵兽','spirit'):'')+
    button('photo','拍照','camera')+button('guide','操作指南','gamepad')+
    button('settings','设置','settings')+button('restart',practice?'再试同一道浪':'重新出发','restart')+
    (practice?button('practice','换一道练习浪','right'):'')+button('home','回到岸边','home')
}
export function summary(st:Stats,gates:number,show:boolean){
  return head('抵达泻湖',false)+'<p>大溪地　·　特阿胡波奥　　 1.32 km</p>'+
    row('乘浪时间',clock(st.time))+row('最高速度',st.best.toFixed(1)+' km/h')+
    row('穿过浪管',st.feature.toFixed(1)+' 秒')+row('腾空时间',st.extra.toFixed(1)+' 秒')+
    (show?row('穿越光圈',gates+' / 3'):'')+
    primary('restart','再来一趟')+button('photo','拍照','camera')+button('home','回到岸边','home')
}
