// Mark the captured ride with a north-up plot of the recorded board and
// the very same moving crest. No path correction, frame retiming or cut.
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { readFile, rename } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { field, timeToClose } from '../src/sea/sets.ts'
import { returnSeed, returnFront, returnSeconds } from './direction-line.mjs'

const dir=resolve('.qa/film')
const source=resolve('预览/绕回同一道浪-4K.mp4')
const movie=resolve('预览/绕回同一道浪.mp4')
const temporary=resolve(dir,'return-map.mp4')
const trace=JSON.parse(await readFile(resolve(dir,'return-cut.json'),'utf8')).stats
assert.equal(trace.length,Math.round(60*returnSeconds))
const blocked=trace.findIndex(v=>v[54]>0)
const caught=trace.findIndex(v=>v[26]>.5)
const finish=trace.findIndex(v=>v[61]>.5)
assert.ok(blocked>0&&caught-blocked>360&&finish-caught>130)
assert.equal(trace[blocked][55],returnFront)
assert.ok(trace.slice(caught,finish).every(v=>v[42]===returnFront&&v[43]===-1))
assert.ok(trace[caught][44]>.35&&trace[caught][44]<.92)
assert.equal(trace.at(-1)[61],1)
assert.equal(trace.at(-1)[35],1)
const points=trace.map(r=>{
  const [t,x,z,yaw]=[r[41],r[21],-r[2],r[46]]
  const w=field(returnSeed+1,t).find(w=>w.id===returnFront)
  if(!w)return {x,z,t,yaw}
  if(r[42]===returnFront&&r[44]>0){
    assert.ok(Math.hypot(w.x-r[37],w.z-r[38])<.065)
    assert.ok(Math.abs(timeToClose(w)-r[44])<.027)
  }
  return {x,z,t,yaw,w:[w.x,w.z,w.yaw,w.span,w.amplitude,w.breakage,timeToClose(w)]}
})
console.log('Contact, entry, exit',blocked/60,caught/60,finish/60,'slack',trace[caught][44])
const ff=process.env.FFMPEG||'ffmpeg'
const pipe=spawn(ff,['-nostdin','-v','error','-y','-i',source,'-f','image2pipe','-framerate','60','-c:v','png','-i','pipe:0',
  '-filter_complex','[0:v]scale=1920:1080:flags=lanczos[base];[base][1:v]overlay=26:20:format=yuv420[v]',
  '-map','[v]','-map','0:a','-c:a','copy','-c:v','libx264','-threads','6','-crf','18','-maxrate','22M','-bufsize','29M',
  '-preset','fast','-profile:v','high','-level:v','4.2','-g','120','-pix_fmt','yuv420p',
  '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',temporary],
  {stdio:['pipe','ignore','inherit']})
const done=once(pipe,'close')
const b=await chromium.launch({channel:'chrome'})
try{
  const p=await b.newPage()
  await p.exposeFunction('send',async data=>{
    if(!pipe.stdin.write(Buffer.from(data,'base64')))await once(pipe.stdin,'drain')
  })
  await p.evaluate(async({points,blocked,caught,finish})=>{
    const c=document.createElement('canvas')
    c.width=338;c.height=366
    const g=c.getContext('2d')
    const {sin,cos,PI,max,min}=Math
    const cx=169,cy=149,R=126,s=1.654,TAU=PI*2
    const ease=f=>{const k=max(0,min(1,f));return k*k*(3-2*k)}
    const x=v=>cx+(v-3)*s,z=v=>cy+(v+142)*s
    const line=(a,b,d,e)=>{g.beginPath();g.moveTo(a,b);g.lineTo(d,e);g.stroke()}
    const dot=(a,b,r)=>{g.beginPath();g.arc(a,b,r,0,TAU)}
    const glass=g.createLinearGradient(0,18,0,290)
    glass.addColorStop(0,'rgba(9,39,57,.70)')
    glass.addColorStop(1,'rgba(12,37,58,.58)')
    const slack=points[caught].w[6].toFixed(1)
    const text=(v,at,size,tint,weight=550)=>{
      g.fillStyle=tint
      g.font=weight+' '+size+'px "PingFang SC",sans-serif'
      g.textBaseline='middle';g.textAlign='center'
      g.fillText(v,cx,at)
    }
    const pill=(y,w,h)=>{
      g.beginPath();g.roundRect(cx-w/2,y-h/2,w,h,h/2)
      g.fillStyle='rgba(8,30,48,.70)';g.fill()
      g.lineWidth=1;g.strokeStyle='#fff5dd59';g.stroke()
    }
    const blank=c.toDataURL('image/png').split(',')[1]
    for(let i=0;i<points.length;i++){
      const {t,w,yaw}=points[i]
      const fade=ease((t-3.29)/.66)*ease((16.22-t)/.64)
      if(!w||!fade){await window.send(blank);continue}
      const [wx,wz,angle,span,amp,spill,left]=w
      g.clearRect(0,0,c.width,c.height)
      g.save()
      g.globalAlpha=fade
      dot(cx,cy,R)
      g.shadowColor='#0d1d4499';g.shadowBlur=12
      g.fillStyle=glass;g.fill();g.shadowBlur=0
      g.lineWidth=1.5;g.strokeStyle='#f5fffb9a';g.stroke()
      g.save();g.clip()
      g.strokeStyle='#d3fcff22';g.lineWidth=1
      for(let u=-2;u<=2;u++){
        line(cx+u*41.35,15,cx+u*41.35,285)
        line(35,cy+u*41.35,303,cy+u*41.35)
      }
      for(let n=0;n<40;n++){
        const a=n*TAU/40,r=n%5?R-5:R-10
        g.strokeStyle=n%5?'#e4faf15a':'#edfff9ce'
        line(cx+R*sin(a),cy-R*cos(a),cx+r*sin(a),cy-r*cos(a))
      }
      text('N',cy-R+21,14,'#ffffffbe',600)
      g.lineJoin=g.lineCap='round'
      g.save()
      g.translate(x(wx),z(wz));g.rotate(angle)
      const len=span*s
      const cut=max(0,min(1,(-47+(span+42)*spill*(1.48-.48*spill))/span))
      const top=-cut*len
      g.globalAlpha*=amp
      g.strokeStyle='#37effc48';g.lineWidth=22
      line(-4,top,-4,-len)
      g.strokeStyle='#7ceaea8c';g.lineWidth=4
      line(-10,top,-10,-len)
      g.shadowColor='#5bffff';g.shadowBlur=6
      g.strokeStyle='#9dfff6';g.lineWidth=6
      line(0,top,0,-len)
      for(let p=(t*.94)%1/3;p<1;p+=1/3){
        if(p<cut||p>.98)continue
        const y=-len*p
        g.beginPath();g.moveTo(-6,y+5);g.lineTo(0,y-3);g.lineTo(6,y+5)
        g.lineWidth=2.5;g.strokeStyle='#f7ffff';g.stroke()
      }
      if(left>0||i<caught+36){
        g.lineWidth=1.6;g.strokeStyle='#f4fefd';g.setLineDash([2,5]);line(0,16*s-8,0,2)
        g.setLineDash([])
        g.shadowBlur=5
        dot(0,16*s,4.5);g.fillStyle='white';g.fill()
        dot(0,16*s,9+sin(t*5));g.stroke()
      }
      g.restore()
      g.beginPath()
      for(let j=0;j<i;j+=3)g.lineTo(x(points[j].x),z(points[j].z))
      const ax=x(points[i].x),az=z(points[i].z)
      g.lineTo(ax,az)
      g.lineWidth=4.6;g.strokeStyle='#432f1d65';g.stroke()
      g.lineWidth=2.25;g.strokeStyle='#ffdc8f';g.stroke()
      if(i>blocked){
        dot(x(points[blocked].x),z(points[blocked].z),4)
        g.fillStyle='#ffb875';g.fill()
      }
      g.translate(ax,az);g.rotate(yaw)
      g.fillStyle='#ffdf8a';g.lineWidth=1.25;g.strokeStyle='#614634'
      g.beginPath();g.moveTo(0,-12);g.lineTo(7.9,8);g.lineTo(0,4.5);g.lineTo(-7.9,8);g.closePath()
      g.fill();g.stroke()
      g.restore()
      const hint=i<blocked?'接近浪尾':t<7.04?'逆浪推开':t<10.54?'绕过外侧':i<caught?'掉头追浪':
        i<caught+72?'顺浪切入':i<finish?'向左爬壁':'出浪腾空'
      const detail=i>caught+71?'入口已合拢':i>=caught?'提前 '+slack+' 秒':'剩 '+left.toFixed(1)+' 秒'
      pill(312,288,47)
      text(hint+'  ·  '+detail,313,20,'#fff9e6')
      g.restore()
      await window.send(c.toDataURL('image/png').split(',')[1])
    }
  },{points,blocked,caught,finish})
  pipe.stdin.end()
  const [code]=await done
  assert.equal(code,0)
  await rename(temporary,movie)
  console.log('Saved',movie)
}finally{
  if(pipe.exitCode===null)pipe.kill('SIGTERM')
  await b.close()
}
