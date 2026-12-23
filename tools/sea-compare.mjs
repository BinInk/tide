// Split two full live runs by simulation clock. Both cameras are part
// of the game. Only the clock and speed readouts are added in this pass.
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { readFile, rename } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'

import { pairedFront } from './direction-line.mjs'
const direction=process.argv.includes('--direction')
const holding=direction&&!process.argv.includes('--passage')
const title=direction?('顺浪与逆浪'+(process.argv.includes('--passage')?'-穿浪入夜':'')):'追上与错过'
const a=direction?'with':'early',bSide=direction?'against':'coast'
const src=name=>resolve('.qa/film',name+'-cut')
const take=async name=>JSON.parse(await readFile(src(name)+'.json','utf8')).stats
const left=await take(a),right=await take(bSide)
assert.equal(left.length,right.length)
const frames=left.length
// Column 41 is the ocean clock. Time dilation and speed cuts are forbidden.
for(let i=0;i<frames;i++){
  assert.equal(left[i][41],right[i][41])
  assert.ok(Math.abs(left[i][41]-i/60)<.009)
  if(!direction&&i<145){
    // Auto-framing inherits the final menu FOV at launch. Compare the
    // physics, transforms and clocks exactly and check projection separately.
    assert.deepEqual(left[i].toSpliced(16,1),right[i].toSpliced(16,1))
    assert.ok(Math.abs(left[i][16]-right[i][16])<.00001)
  }
  if(left[i][42]&&left[i][42]===right[i][42]){
    for(const key of [37,38,39,43,44,45,56])assert.equal(left[i][key],right[i][key])
  }
}
const caught=left.findIndex(v=>v[26])
const id=left[caught][42]
assert.ok(caught>0&&right[caught][42]===id&&!right.some(v=>v[26]))
if(direction){
  assert.equal(id,pairedFront)
  const impact=right.findIndex(v=>v[54]>0)
  assert.ok(impact>0&&Math.abs(impact-caught)<=10)
  assert.equal(right[impact][55],id)
  assert.ok(!right.some(v=>v[20]||v[26]))
  assert.equal(left.at(-1)[20],1)
  assert.equal(left[caught][43],-1)
  for(const [trace,sign] of [[left,1],[right,-1]]){
    const r=trace[Math.min(impact,caught)]
    assert.equal(r[42],id)
    assert.ok(sign*Math.cos(r[56]-r[46])>.97)
  }
  const low=Math.min(...right.slice(impact,impact+41).map(v=>v[4]))
  assert.ok(low<10)
  if(holding){
    const along=right.slice(Math.ceil(11.55*60))
    assert.ok(along.every(r=>r[57]===0&&r[58]===1&&r[59]===0&&!r[20]&&!r[26]))
    const i=13.6*60,w=left[i],r=right[i]
    assert.equal(w[42],id)
    const offset=(r[21]-w[37])*Math.cos(w[56])+(-r[2]-w[38])*Math.sin(w[56])
    assert.ok(Math.abs(offset)>20&&r[22]<3)
    console.log('Off the crest by',offset,'metres at full throttle')
  }
  console.log('Reverse approach at',right[impact][41],'seconds · low',low)
}
console.log('Meet',id,'at',left[caught][41],'seconds, both clocks equal for',frames,'frames')
const out=resolve('预览',title+'.mp4')
const temporary=resolve('.qa/film',title+'-ready.mp4')
const ff=process.env.FFMPEG||'ffmpeg'
const video=spawn(ff,['-nostdin','-v','error','-y','-i',src(a)+'.mp4','-i',src(bSide)+'.mp4',
  '-f','image2pipe','-framerate','60','-c:v','png','-i','pipe:0',
  '-filter_complex','[0:v][1:v]hstack=inputs=2,drawbox=x=iw/2-1:y=0:w=2:h=ih:t=fill:color=white@0.67[duo];[duo][2:v]overlay=0:0:format=yuv420[v]',
  '-map','[v]','-map','0:a','-c:a','copy','-c:v','libx264','-threads','7','-crf','18','-preset','fast',
  '-g','120','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
  '-movflags','+faststart','-metadata','title=听潮 · '+title,temporary],{stdio:['pipe','ignore','inherit']})
const done=once(video,'close')
const b=await chromium.launch({channel:'chrome'})
try{
  const p=await b.newPage()
  await p.exposeFunction('pushFrame',async data=>{
    if(!video.stdin.write(Buffer.from(data,'base64')))await once(video.stdin,'drain')
  })
  const data=left.map((a,i)=>[a[4],right[i][4],a[26],direction?a[20]:a[61],a[41],a[34],right[i][54],right[i][55],a[18]])
  await p.evaluate(async ({data,direction,holding})=>{
    const c=document.createElement('canvas')
    c.width=2560;c.height=184
    const g=c.getContext('2d'),mid=c.width/2
    const shade=g.createLinearGradient(0,0,0,c.height)
    shade.addColorStop(0,'rgba(3,19,38,.5)')
    shade.addColorStop(.57,'rgba(3,19,38,.218)')
    shade.addColorStop(1,'rgba(3,19,38,0)')
    const ink=(text,x,y,font,tint,tracking='0px')=>{
      g.font=font;g.fillStyle=tint
      g.textAlign='center';g.textBaseline='middle'
      g.letterSpacing=tracking
      g.shadowBlur=9;g.shadowOffsetY=2;g.shadowColor='rgba(9,29,45,.65)'
      g.fillText(text,x,y)
      g.shadowBlur=0;g.shadowOffsetY=0
    }
    const mark=(x,title,v,tone)=>{
      g.fillStyle=tone
      g.beginPath();g.arc(x-190,78,6,0,Math.PI*2);g.fill()
      ink(title,x-77,80,'550 37px "PingFang SC",sans-serif','#fff','4px')
      g.fillStyle='rgba(255,255,255,.54)'
      g.fillRect(x+31,60,1.5,36)
      ink(String(Math.round(Math.abs(v)*3.6)),x+93,81,'500 42px Helvetica,Arial,sans-serif','#fff')
      ink('km/h',x+176,85,'400 27px Helvetica,Arial,sans-serif','#effeff')
    }
    for(const [speed,coast,inside,loops,t,grade,shove,swept,coil] of data){
      g.clearRect(0,0,c.width,c.height)
      g.fillStyle=shade;g.fillRect(0,0,c.width,c.height)
      const left=direction?(inside?(Math.abs(coil)>.07?'顺时针卷':'顺势切入'):loops?'完成回旋':'顺浪一侧'):
        inside?'切入浪口':loops?(grade===3?'落水加速':'出浪腾空'):'全速追浪'
      const right=direction?(shove||swept&&t<13.23?'白水推开':swept?(holding?'滑出外侧':'转向离开'):'逆浪一侧'):
        t<2.43?'全速追浪':t<10.52?'收速滑行':t<12.88?'奋力追浪':'只剩白水'
      mark(mid*.5,left,speed,'#b1fff2')
      mark(mid*1.5,right,coast,'#ffe4aa')
      if(holding&&t>10.85){
        g.globalAlpha=Math.min(1,(t-10.85)*4)
        ink(t<11.55?'保持加速':'保持加速　无转向',mid*1.5,137,'450 28px "PingFang SC",sans-serif','#fff7da','3px')
        g.globalAlpha=1
      }
      g.fillStyle='rgba(10,32,50,.77)';g.beginPath();g.roundRect(mid-112,44,224,68,34);g.fill()
      const seconds=Math.floor(t*10+.0001)/10
      ink(seconds.toFixed(1).padStart(4,'0')+' s',mid,81,'500 37px "SF Mono",Menlo,monospace','#fff','1.5px')
      await window.pushFrame(c.toDataURL('image/png').split(',')[1])
    }
  },{data,direction,holding})
  video.stdin.end()
  const [code]=await done
  if(code!==0)throw Error('Video mux failed')
  await rename(temporary,out)
  console.log('Saved',out)
  if(holding){
    const excerpt=resolve('预览','八秒看浪向.mp4')
    execFileSync(ff,['-v','error','-nostdin','-y','-ss',(frames/60-8).toFixed(2),'-i',out,'-t','8',
      '-map','0:v:0','-map','0:a:0','-vf','scale=1600:900:flags=lanczos,format=yuv420p',
      '-c:v','libx264','-crf','18','-preset','medium','-threads','6','-maxrate','18M','-bufsize','24M',
      '-profile:v','high','-level:v','4.2','-g','120','-c:a','aac','-b:a','192k',
      '-af','afade=t=in:d=0.09,afade=t=out:st=7.71:d=0.29',
      '-movflags','+faststart','-metadata','title=听潮 · 八秒看浪向',temporary])
    await rename(temporary,excerpt)
    console.log('Saved',excerpt)
  }
}finally{
  await b.close()
  if(video.exitCode===null)video.kill('SIGTERM')
}
