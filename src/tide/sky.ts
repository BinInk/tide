import * as T from 'three'
import { Assets, v3 } from '../world/graphics'
import { localCount } from '../sea/sets'
import { Canopy } from '../cove/canopy'
import { SunShade } from './shade'
import { capillary } from './surface'
import { Passage, portalGLSL } from './passage'

// This projection is shared by the horizon, the wave face, the board finish
// and the mirrored light on the surfer. The solar disc lies at (600,456).
export const duskGLSL=`
uniform sampler2D mountains,west,moonlit,stars;
uniform vec3 moon;
uniform vec3 sun;
uniform vec2 bearing;
${portalGLSL}
const vec3 evening=vec3(1.,.615,.288);
const vec3 skylight=vec3(.573,.598,.92);
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
vec3 twilightAt(vec3 ray,float night) {
  float a=atan(ray.x,-ray.z)-bearing.x;
  a-=6.2831853*floor(a*.15915494+.5);
  float h=asin(clamp(ray.y,-1.,1.));
  float v=.249+(h-bearing.y)/.914;
  float back=a+(a>0.?-3.141593:3.141593);
  float f=smoothstep(.939,1.114,abs(a));
  // The high cloud deck drifts more slowly than the sea mist.
  float veil=smoothstep(.59,.947,v);
  float u=.5+a/2.286+.0042*sin(clockTime*.048+v*3.3)*veil;
  vec2 farUV=vec2(.5+back/4.448+veil*.006*sin(.036*clockTime),v+.009);
  vec3 c=vec3(0.);
  if(night<.9999){
    vec3 east=f>=1.?vec3(0.):texture2D(mountains,vec2(u,v)).rgb;
    vec3 reverse=f<=0.?vec3(0.):texture2D(west,farUV).rgb;
    c=mix(east,reverse,f)*(1.-night);
  }
  if(night>.0001){
    vec3 east=f>=1.?vec3(0.):texture2D(moonlit,vec2(u,v)).rgb;
    vec3 rear=f<=0.?vec3(0.):texture2D(stars,farUV).rgb;
    vec3 nightSky=mix(east,rear,f);
    float star=smoothstep(.125,.431,nightSky.b)*smoothstep(.51,.81,v);
    nightSky*=1.+star*.121*sin(613.*a+746.*h+clockTime*2.6);
    c+=nightSky*night*.708;
  }
  float sky=smoothstep(.836,1.288,v);
  c=mix(c,mix(vec3(.012,.022,.103),vec3(.001,.003,.016),night),sky);
  c=mix(c,mix(vec3(.021,.216,.267),vec3(.001,.021,.049),night),1.-smoothstep(-.15,.135,v));
  float angle=dot(ray-sun,ray-sun);
  // Put back the dynamic range of the solar disk for specular reflection.
  c+=(1.-night)*vec3(1.,.803,.54)*(11.*exp(-angle*5900.)+1.03*exp(-angle*512.));
  c+=(1.-night)*vec3(1.,.438,.135)*(.33*exp(-angle*53.)+.071*exp(-angle*5.));
  float lunar=dot(ray-moon,ray-moon);
  c+=night*vec3(.41,.786,1.)*(1.76*exp(-lunar*9480.)+.13*exp(-lunar*380.));
  return c;
}
vec3 twilight(vec3 ray){return twilightAt(ray,realms.w);}
`
export class TideSky {
  readonly shade=new SunShade()
  readonly canopy=new Canopy()
  readonly light=v3()
  readonly moon=v3()
  readonly gates=new Passage()
  readonly bearing=new T.Vector2()
  readonly clock={value:0}
  readonly uniforms
  constructor(scene:T.Scene,assets:Assets) {
    const rows=()=>({value:Array.from({length:localCount},()=>new T.Vector4())})
    this.uniforms={sweepCount:{value:0},sets:rows(),sizes:rows(),slopes:rows(),openSea:{value:0},
      rideLight:{value:new T.Vector4(0,1,0,0)},ember:{value:0},rollBase:{value:new T.Vector4()},rollSize:{value:new T.Vector4(1,1,0,0)},tideSeed:{value:0},nose:{value:new T.Vector4()},beastWake:{value:new T.Vector4()},...this.gates.uniforms,...this.shade.uniforms,...this.canopy.uniforms,ripples:{value:capillary()},contact:{value:new T.Vector4()},surge:{value:0},moonlit:{value:assets.maps.moonrise},stars:{value:assets.maps.stardrift},moon:{value:this.moon},mountains:{value:assets.maps.teahupoo},west:{value:assets.maps.afterglow},
      bearing:{value:this.bearing},sun:{value:this.light},clockTime:this.clock,tideOffset:{value:0},reefBand:{value:0},channel:{value:new T.Vector2()},shoulder:{value:0},coasts:{value:Array.from({length:5},()=>new T.Vector4(900,900,1,1))}}
    const sky=new T.Mesh(new T.SphereGeometry(420,40,24),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:this.uniforms,
      vertexShader:`
        varying vec3 dir;
        void main(){
          dir=position;
          vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position=p.xyww;
        }
      `,
      fragmentShader:`
        varying vec3 dir;
        ${duskGLSL}
        void main(){
          vec3 ray=normalize(dir);
          vec3 c=twilightAt(ray,nightAt(cameraPosition+ray*530.));
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }
      `
    }))
    sky.renderOrder=89;sky.frustumCulled=false
    scene.add(sky)
    this.gates.attach(scene,this.uniforms)
    this.set(0,0)
  }
  set(s:number,time:number,tideOffset=0){
    this.uniforms.tideOffset.value=tideOffset
    const az=.187-.135*Math.sin(.004*s)
    this.bearing.set(az,0)
    this.clock.value=time
    const angle=az+(600/2172-.5)*2.286,altitude=.914*(1-456/724-.249)
    const k=Math.cos(altitude)
    this.light.set(k*Math.sin(angle),Math.sin(altitude),-k*Math.cos(angle))
    const m=az+(576/2172-.5)*2.286,h=.914*(1-428/724-.249)
    this.moon.set(Math.cos(h)*Math.sin(m),Math.sin(h),-Math.cos(h)*Math.cos(m))
  }
}
