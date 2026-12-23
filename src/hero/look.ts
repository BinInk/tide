// The avatar is built locally from geometry. Only the chosen parameters persist.
export const characters=[
  {name:'珊瑚',face:0,hair:0,tone:0,suit:0,flower:1,cheek:50,eyes:50},
  {name:'初晴',face:1,hair:2,tone:1,suit:1,flower:0,cheek:50,eyes:50}
]
export type Look=typeof characters[number]
export const look:Look={...characters[1]}
const key='tide.avatar.1'
const bounds={face:1,hair:2,tone:2,suit:3,flower:1,cheek:100,eyes:100}

try{
  const saved=JSON.parse(localStorage.getItem(key)??'null')
  if(saved){
    for(const k of Object.keys(bounds) as Array<keyof typeof bounds>){
      const x=saved[k]
      if(Number.isInteger(x)&&x>=0&&x<=bounds[k])look[k]=x
    }
    look.name=characters[look.face].name
  }
}catch{ /* Storage can be unavailable for local files and render tools. */ }

export function saveLook(){
  try{
    const {face,hair,tone,suit,flower,cheek,eyes}=look
    localStorage.setItem(key,JSON.stringify({face,hair,tone,suit,flower,cheek,eyes}))
    return true
  }catch{return false}
}

export const palettes=[
  [[.006,.021,.033],[.012,.108,.147],[.843,.714,.524],[.864,.071,.042],[1,.531,.134]],
  [[.006,.017,.038],[.007,.168,.179],[.938,.861,.734],[.128,.722,.586],[.996,.586,.211]],
  [[.027,.018,.057],[.112,.056,.21],[.926,.786,.76],[.816,.216,.302],[1,.572,.275]],
  [[.004,.015,.035],[.016,.057,.169],[.749,.857,.987],[.049,.347,.777],[.594,.883,1]]
]
