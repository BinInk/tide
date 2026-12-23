// Offline master of the original score "潮汐之间". Requires FFmpeg with
// libmp3lame and the CC0 files listed in docs/sound.md. The game itself
// needs only the masters, never the studio files or an online synthesizer.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const source=process.env.SAMPLES||'studio/sound'
const scratch='.qa/sound'
mkdirSync(scratch,{recursive:true})
const masters=process.env.MASTERS||'art/sound'
mkdirSync(masters,{recursive:true})
const ff=process.env.FFMPEG||'ffmpeg'
const rate=48000,beat=.96,bar=beat*4,bars=32
const length=Math.round(rate*bar*bars),TAU=2*Math.PI
const {sin,cos,min,max,round,pow,sqrt,tanh,abs}=Math
const pool=new Map()
let seed=327
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const audio=(args,input=undefined)=>execFileSync(ff,['-hide_banner','-loglevel','error','-y',...args],{input,maxBuffer:192*1024*1024})
const floorGain=dB=>10**(dB/20)
function unpack(buffer){return new Float32Array(buffer.buffer,buffer.byteOffset,buffer.byteLength/4)}
function decode(name,channels=1,filters=[],pre=[]){
  return unpack(audio([...pre,'-i',join(source,name),...filters,'-f','f32le','-ac',String(channels),'-ar',String(rate),'-']))
}
function rms(buf,end=buf.length){
  let m=0
  for(let i=0;i<end;i++)m+=buf[i]*buf[i]
  return sqrt(m/end)
}
const clip=(v,a=0,b=1)=>max(a,min(b,v))
function smooth(t){t=clip(t);return t*t*(3-2*t)}
const keys={piano:[33,84],guitar:[45,75]}
function recording(instrument,key){
  const src=clip(round(key/3)*3,...keys[instrument])
  const name=instrument+'-'+src
  if(!pool.has(name)){
    const buf=decode(name+'.ogg',1,['-af','highpass=f=52,lowpass=f='+(instrument==='piano'?4680:3380)])
    const gain=.131/rms(buf,min(buf.length,rate*1.6))
    for(let i=0;i<buf.length;i++)buf[i]*=gain
    pool.set(name,buf)
  }
  return {data:pool.get(name),speed:2**((key-src)/12)}
}
const bus=new Float32Array(length*2)
function place(seconds,span,pan,gen){
  let index=round(seconds*rate)
  const n=round(span*rate)
  const l=cos((1+pan)*TAU*.125),r=sin((1+pan)*TAU*.125)
  for(let i=0;i<n;i++){
    const k=(index+i+length)%length
    const v=gen(i/rate,i/n,i)
    bus[2*k]+=l*v
    bus[2*k+1]+=r*v
  }
}
function note(instrument,key,at,amp,duration=3.73,pan=0){
  const {data,speed}=recording(instrument,key)
  const vel=amp*(.942+.116*random())
  const secs=min(duration,(data.length-2)/(rate*speed))
  const span=min(.93,secs*.43)
  const onset=instrument==='piano'?.018:.026
  place(at+.018*random()-.009,secs,pan+.064*(random()-.5),(t,f,i)=>{
    const j=i*speed,q=Math.floor(j)
    const v=data[q]+(data[q+1]-data[q])*(j-q)
    return v*vel*smooth(t/onset)*smooth((secs-t)/span)
  })
}
function air(key,at,duration,level,pan){
  // Quiet sustained harmonics. Free-running vibrato and stereo beating
  // come from different, seeded players on each side of the room.
  const pitch=440*2**((key-69)/12)
  const phase=TAU*random()
  const cycle=.14+random()*.127
  const vibrato=TAU*(.285+random()*.237),offset=TAU*random()
  const w=TAU*pitch*(1+.00091*(random()-.5))
  place(at,duration,pan,(t,f)=>{
    const progress=sin(Math.PI*f)
    const env=.88+.12*cos(cycle*t*TAU+phase)
    const a=t*w+.087*sin(t*vibrato+offset)+phase
    return (sin(a)+.29*sin(a*2.0027+.84)+.146*sin(a*3.0003-.11)+.039*sin(a*4.01+.28))*
      progress*progress*env*level
  })
}

// A slow D major / B minor cycle. The upper line leaves space at the
// ends of phrases for the wave, with a nylon guitar reply in the gaps.
const harmony={
  G:[43,50,54,59,62,69],D:[38,45,52,57,62,66],Bm:[35,42,50,54,57,62],
  A:[33,40,50,57,59,64],F:[42,49,52,57,61,66],Ds:[42,45,50,57,62,64],
  Em:[40,47,50,55,59,66],A9:[45,52,55,59,61,64],B9:[35,42,50,57,61,66],
  G6:[43,50,52,59,62,66],D9:[38,45,54,57,61,64],As:[45,50,52,57,62,69]
}
const path='G D9 Bm A G Ds Em A9 Bm Ds G A Em F G As G6 D B9 A G Ds Em A9 Bm F G D Em Ds G6 As'.split(' ')
const phrase=[
  '0.37:69 1.63:74 2.47:76','0.12:69 2.83:66','0.33:66 1.1:69 2.3:73 2.93:74','0.22:71 1.83:69',
  '0.11:62 1.57:69 2.73:71','0.25:69 2.1:66 3.49:64','0.15:62 1.49:59 3.07:64','0.06:61',
  '0.38:62 1.37:66 2.1:69 3.09:74','0.16:73 1.66:69 3.44:66','0.33:71 1.83:74 2.91:76','0.07:71 1.58:69',
  '0.29:67 1.28:71 2.44:76','0.12:73 1.34:69 2.3:66','0.22:62 1.72:66 2.96:69','1.23:64',
  '0.38:74 1.75:78 2.63:76','0.29:69 1.54:74 2.84:76','0.34:78 1.48:74 2.26:71 3.37:69','0.16:64 2.4:69',
  '0.22:71 1.13:74 2.12:78','0.06:76 1.75:74 2.88:69','0.12:67 1.34:71 2.83:66','0.18:64 2.63:61',
  '0.29:62 1.49:69 2.88:71','0.18:69 2.2:66','0.25:62 1.91:66 3.11:67','0.27:64 1.87:62',
  '0.33:59 2.63:64','0.08:66 2.13:69 3.41:66','0.34:62 2.41:59','0.21:57 2.36:62'
]
for(let i=0;i<bars;i++){
  const notes=harmony[path[i]],start=i*bar
  const lift=sin(Math.PI*i/bars)
  const density=.837+.217*lift+.051*sin(i*1.123)
  for(const [j,key] of notes.entries()){
    const amp=[.037,.025,.018,.021,.014,.0089][j]*density
    const pan=[.04,-.31,.63,.19,-.71,-.34][j]
    air(key,start-2.61+.53*random(),8.522+.91*random(),amp,pan)
    air(key,start-1.98+.68*random(),7.09+1.78*random(),amp*.61,-pan)
  }
  note('piano',notes[0],start+.107,(notes[0]<37?.334:.418)*density,5.48,-.06)
  note('piano',notes[1],start+.169,.244*density,5.29,-.22)
  note('piano',notes[3],start+.218,.169*density,4.21,.057)
  const voice=i>=8&&i<12?'guitar':'piano'
  for(const [j,token] of phrase[i].split(' ').entries()){
    const [pos,key]=token.split(':').map(Number)
    const velocity=(j===0?.571:.49)*density*(key>=74?.858:1)*(voice==='guitar'?.731:1)
    note(voice,key,start+pos*beat,velocity,j===0?4.61:3.61,voice==='guitar'?-.218:.084)
  }
  // Fingerpicked counterpoint with a delayed, softer upper octave.
  const picks=i%4===3?[[.79,1],[1.76,3],[2.43,2],[3.13,4],[3.687,3]]:
    i%3===1?[[.563,2],[1.02,3],[1.54,4],[2.25,2],[3.52,3]]:
    i<3?[[.89,2],[2.04,3],[3.14,4]]:[[.635,1],[1.117,3],[1.748,2],[2.628,4],[3.25,3]]
  if(i!==7&&i!==15&&i!==31){
    for(const [f,k] of picks){
      const vel=(.167+.137*random())*(i<6?.73:1)*(voice==='guitar'?.58:1)
      note('guitar',notes[k],start+f*beat,vel,2.37,-.35)
    }
  }else{
    note('guitar',notes[4],start+2.316,.277,3.22,-.347)
    note('piano',notes[5]+12,start+2.927,.107,2.28,.49)
  }
  if(i%4===2||i>=16&&i<23)note('piano',notes[4]+12,start+3.047,.161,3.668,.447)
}


// Scatter an orthogonal feedback network into eight unequal, low-passed
// delay lines. Prime the hall with the loop tail before printing sample 0.
function hall(buf,wet=.36){
  const n=buf.length/2
  const delays=[1579,1759,2221,2423,2657,2939,3167,3467]
  const lines=delays.map(d=>new Float32Array(d))
  const feedback=delays.map(d=>pow(.001,d/(rate*4.93)))
  const z=new Float64Array(8)
  const allpass=[263,367,451,589,601,787].map(d=>new Float32Array(d))
  const output=new Float32Array(buf.length)
  for(let t=0;t<n+rate*8;t++){
    const k=t-rate*8,j=2*((k+n*8)%n)
    const a=buf[j],b=buf[j+1]
    const pred=2*((k+n*8-1417)%n)
    let x=buf[pred],y=buf[pred+1]
    for(let i=0;i<allpass.length;i++){
      const line=allpass[i],w=t%line.length
      const s=i%2?y:x
      const u=s+.62*line[w]
      const v=line[w]-.62*u
      line[w]=u
      if(i%2)y=v;else x=v
    }
    let sum=0
    for(let i=0;i<8;i++){
      const v=lines[i][t%delays[i]]
      z[i]+=.36*(v-z[i])
      sum+=z[i]
    }
    for(let i=0;i<8;i++){
      const s=(i%2?x:y)*(i>=4?-.232:.232)
      lines[i][t%delays[i]]=s+feedback[i]*(sum*.25-z[i])
    }
    if(k<0)continue
    const l=z[0]+z[2]-z[5]+z[6]-z[1]+z[3]-z[7]
    const r=z[1]-z[0]+z[3]-z[7]-z[6]+z[4]+z[2]
    output[j]=a+wet*(.62*x+l*.636)
    output[j+1]=b+wet*(.62*y+r*.636)
  }
  return output
}
function encode(data,level,bits,name){
  const gain=floorGain(level)/rms(data)
  let peak=0
  for(let i=0;i<data.length;i++){
    const v=data[i]*gain
    data[i]=.872*tanh(v/.872)
    peak=max(peak,abs(data[i]))
  }
  const raw=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
  const print=join(masters,name+'.mp3')
  audio(['-f','f32le','-ar',String(rate),'-ac','2','-i','-','-codec:a','libmp3lame','-b:a',bits+'k','-id3v2_version','3','-metadata','title='+name,'-y',print],raw)
  writeFileSync(join(scratch,name+'-print.f32'),raw)
  console.log(print,round(data.length/rate/2*100)/100,'seconds',round(Math.log10(rms(data))*200)/10,'dB RMS',round(Math.log10(peak)*200)/10,'dB peak')
}
encode(hall(bus,.447),-19.7,192,'dusk')
// Crossfade the ends of a quiet stretch of the shore break recording.
// Never retrigger one-shot white noise when carving or landing.
const sea=decode('waves.mp3',2,['-af','highpass=f=92,lowpass=f=3670,lowpass=f=4420'],['-ss','8.010','-t','48.88'])
const cross=rate*2,loop=rate*46.08
const out=new Float32Array(loop*2)
for(let i=0;i<loop;i++){
  const f=smooth(i/cross)*TAU/4
  for(let c=0;c<2;c++){
    const a=sea[2*i+c],b=sea[2*(i+loop)+c]||0
    out[i*2+c]=a*sin(f)+b*cos(f)
  }
}
encode(out,-24,144,'break')
// A restrained swell on passage, with no high-frequency attack.
bus.fill(0)
for(const [i,key] of [50,57,62,69,74].entries()){
  air(key,.319*i,3.94-.17*i,.062-i*.006,[.1,.38,-.38,.5,-.5][i])
  note('piano',key+12,1.041+i*.19,.139-.018*i,2.965,.36-i*.16)
}
const bell=hall(bus.subarray(0,rate*2*8),.721)
for(let i=0;i<bell.length;i++)bell[i]*=smooth(i/(rate*2*.53))*smooth((bell.length-i)/(rate*2*1.79))
encode(bell,-24,160,'halo')

// Cues in a single stereo atlas. The guardian's voice follows a gently
// bending column of air, with separate throat, breath and reflected calls.
bus.fill(0)
function sing(at,span,pitch,end,gain,side){
  let phase=0
  const sound=decode('waves.mp3',1,['-af','highpass=f=153,lowpass=f=1120'],['-ss','19.24','-t','5.5'])
  const weight=.072/rms(sound)
  place(at,span,side,(t,f,i)=>{
    const curve=smooth((f-.17)/.79)
    const center=pitch+(end-pitch)*curve+.041*pitch*sin(TAU*.74*f)
    const hz=center*(1+.0073*sin(15.81*t)+.002*sin(30.6*t+1.1))
    phase+=TAU*hz/rate
    const env=sin(f*Math.PI)**1.84
    const voice=sin(phase)+(.263+.221*env)*sin(phase*2+.36*sin(t*3.7))
      +(.07+.081*env)*sin(phase*3+.69)+.027*sin(phase*4+.1)
    return gain*env*(voice+.13*sin(phase*.501)+weight*sound[i]*(1.4-.97*env))
  })
}
// At 0 s, breach. A second, more distant voice answers across the water.
sing(.046,2.146,135.51,111,.128,-.246)
sing(.306,2.822,69.1,56,.074,.25)
sing(1.44,2.163,216.7,149,.035,.46)
air(50,.34,3.87,.046,-.5)
air(57,.64,3.74,.027,.57)
// At 6 and 10 s, two differently voiced pairs of nylon harmonics.
for(const [i,key] of [69,74].entries()){
  const t=6+i*4
  note('guitar',key,t+.036,.392,1.13,-.21)
  note('piano',key+12,t+.097,.096,2.14,.31)
  note('guitar',i?81:76,t+.212,.166,1.991,.19)
  air(i?69:62,t+.03,1.828,.038,-.23)
}
// At 14 s, opening the moon gate. Echoes move outwards in fifths.
for(const [j,key] of [50,57,62,69,74,76,81].entries()){
  const t=14+.087+.153*j
  note(j%2?'piano':'guitar',key,t,.291-.017*j,2.96,.11*j-.4)
  air(key,t,3.11,.031-.002*j,.56-.16*j)
}
// At 20 s, the same voice breaks into the shorter, breathier mist.
sing(20.013,1.623,209,143.5,.046,.12)
sing(20.533,2.064,107,73.1,.041,-.31)
air(57,20.57,2.13,.029,.62)
// Leave a soft unresolved interval when the beast catches the runner.
sing(25.026,1.67,147,107,.049,.09)
note('piano',57,25.212,.153,2.43,.133)
air(50,25.077,2.51,.029,-.29)
const spirit=hall(bus.subarray(0,rate*2*30),.863)
for(const [t,n,level] of [[0,6,-25.2],[6,4,-27.7],[10,4,-27.7],[14,6,-25.1],[20,5,-28],[25,5,-30]]){
  const clip=spirit.subarray(t*rate*2,(t+n)*rate*2)
  const gain=floorGain(level)/rms(clip)
  for(let i=0;i<clip.length;i++)clip[i]*=gain*smooth(i/(rate*2*.039))*smooth((clip.length-i)/(rate*2*.817))
}
encode(spirit,20*Math.log10(rms(spirit)),160,'spirit')

// Barefoot contacts alternate sides. Keep the quiet granular release,
// remove the bright grit and trim leading silence before making the bank.
const feet=new Float32Array(rate*6)
for(let i=0;i<6;i++){
  const name='Fantozzi-Sand'+(i%2?'R':'L')+(1+Math.floor(i/2))+'.flac'
  const step=decode(name,1,['-af','highpass=f=79,lowpass=f=1810,lowpass=f=2980'])
  const start=max(0,step.findIndex(s=>abs(s)>.013)-635)
  const gain=.105/rms(step)
  const span=min(step.length-start,round(rate*.393))
  for(let k=0;k<span;k++){
    const a=gain*step[k+start]*smooth(k/526)*smooth((span-k)/3908)
    feet[i*rate+k*2]=a*(i%2?.92:1)
    feet[i*rate+k*2+1]=a*(i%2?1:.92)
  }
}
encode(feet,-23.64,128,'steps')

// Four short phrases from the same instruments and water recording.
// The lift and dive are left without a pitched attack. Replaying the
// wave faster or slower never forces an early cadence into the score.
bus.fill(0)
for(const [j,key] of [69,76,81].entries()){
  note(j===1?'piano':'guitar',key,.016+.097*j,.268-j*.038,1.73-.164*j,.26*j-.29)
  air(key-12,.059+.143*j,1.597,.021-.003*j,.34-.26*j)
}
function wash(t,duration,offset,low,high,pan){
  const buff=decode('waves.mp3',1,['-af','highpass=f=61,lowpass=f=1300,lowpass=f=2140'],['-ss',String(offset),'-t','6'])
  const level=.13/rms(buff)
  // Resample a swash continuously, weight its crest with a sine window.
  place(t,duration,pan,(s,q)=>{
    const f=rate*s*(low+(high-low)*q*.5)
    const i=Math.floor(f)
    return (buff[i]+(f-i)*(buff[i+1]-buff[i]))*level*pow(sin(q*Math.PI),2.6)
  })
}
wash(3.18,1.88,12.93,.731,.393,-.42)
wash(3.45,1.67,29.61,.682,.361,.284)
wash(5.72,1.19,17.45,.411,1.04,-.081)
wash(5.86,1.21,37.61,.52,.933,.341)
for(const [j,key] of [62,69,74,81].entries()){
  note(j<2?'piano':'guitar',key,7.561+.063*j,.246-.042*j,1.62+.087*j,.213*j-.341)
  air(key-12,7.529+.132*j,1.68,.028-.003*j,.36-.194*j)
}
const flight=hall(bus.subarray(0,rate*2*11),.64)
for(const [t,n,level] of [[0,3,-28.3],[3,2.5,-26.5],[5.5,2,-26.7],[7.5,3.5,-28.3]]){
  const part=flight.subarray(t*rate*2,(t+n)*rate*2)
  const gain=floorGain(level)/rms(part)
  for(let i=0;i<part.length;i++)part[i]*=gain*smooth(i/(rate*2*.028))*smooth((part.length-i)/(rate*2*.566))
}
encode(flight,20*Math.log10(rms(flight)),160,'rush')
