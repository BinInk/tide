// A controller recording. Times are seconds of real playback. No camera
// transforms or game state are written directly by the recording.
export function controls(t:number, previous=t-1/60) {
  const sat=(x:number)=>Math.min(1,Math.max(0,x))
  function ease(x:number){const f=sat(x);return f*f*(3-2*f)}
  const push=(start:number,end:number,w=.16)=>ease((t-start)/w)*ease((end-t)/w)
  let steer=-.657*push(.66,1.41)+.68*push(1.96,2.7)-.42*push(3.21,3.78)
  steer+=.409*push(4.18,4.78)-.45*push(5.12,5.77)+.231*push(6.27,6.93)
  steer+=.83*push(7.28,8.21)-.832*push(9.32,10.47)+.39*push(10.97,11.95)
  steer+=.29*push(12.5,13.29)-.41*push(13.56,14.36)+.25*push(14.81,15.54)
  steer+=.21*push(18.25,18.88)-.56*push(19.55,20.4)+.63*push(21.22,21.86)
  steer-=.77*push(22.27,23.13)-.57*push(23.72,24.38)
  steer+=-.21*push(26.27,27.08)+.23*push(28.31,28.82)
  steer+=-.31*push(30.18,31.03)+.89*push(31.47,32.73)-.77*push(34.12,35.14)
  steer+=.746*push(35.68,36.51)-.19*push(37.28,38.08)
  steer+=-.317*push(40.58,41.51)+.371*push(42.14,42.94)-.43*push(43.56,44.16)
  steer+=.45*push(46.17,46.87)-.24*push(47.64,48.22)+.22*push(50.75,51.46)
  steer+=-.39*push(52.08,52.71)+.504*push(53.38,54.1)-.633*push(54.62,55.44)
  steer+=.863*push(55.88,56.92)-.498*push(58.98,59.79)+.31*push(60.33,61.04)
  steer+=-.208*push(62.15,62.7)+.248*push(63.2,63.98)-.13*push(64.88,65.4)
  steer+=-.578*push(67.09,67.84)+.516*push(70.28,71.12)-.697*push(72.1,73.06)
  steer+=.55*push(73.69,74.7)-.257*push(75.44,76.18)+.38*push(77.1,77.67)
  const gas=.39+.61*ease(t/1.77)-.19*push(20.18,23.5,.67)-.25*push(51.5,54.14,.654)-.29*push(67.2,70.36,.642)
  const slow=t>=7.79&&t<9.32||t>=15.21&&t<16.71||t>=32.11&&t<33.67||t>=56.72&&t<58.49
  const look=-.63*push(10.11,12.33,.74)-.71*push(20.67,23.31,.69)+.74*push(32.05,33.67,.71)-.47*push(53.5,55.43,.73)-.712*push(67.4,70.96,.94)
  // Crossing a cue is independent of refresh rate, even during focus.
  const jump=[7.72,32.01,56.65].some(a=>{
    const cue=Math.round(a*60)/60-.000001
    return previous<cue&&t>=cue
  })
  const view=t>25.57&&t<29.93||t>47.65&&t<52.437?2:t>62.081&&t<65.85||t>3.6&&t<6.3||t>12.52&&t<14.17||t>23.76&&t<=25.57?1:0
  return {steer,gas,jump,brake:0,slow,look,view}
}
