import * as T from 'three'
import { fbm } from '../core/math'
import { maritime } from './atmosphere'
import { directLight } from '../tide/shade'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

const {sign,pow,abs}=Math
export function basalt(style:number){
  const raw=new T.IcosahedronGeometry(1,style===2?1:5)
  raw.deleteAttribute('uv');raw.deleteAttribute('normal')
  const g=mergeVertices(raw)
  raw.dispose()
  const p=g.getAttribute('position')
  const shape=(x:number)=>sign(x)*pow(abs(x),.71+.106*style)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const a=fbm(3.114*x+y*1.84+style,2.624*z+y,3)
    const b=fbm(2.286*x+style,3.04*y+.84*z,3)
    const w=1.+.136*a-.083*b-.094*y
    p.setXYZ(i,w*shape(x)+.139*y+.064*z,shape(y)*(.973+.155*b)+.073*a,shape(z)*w-.018*a*y)
  }
  g.computeVertexNormals()
  return g
}
export const geology=(uniforms:Record<string,T.IUniform>)=>new T.ShaderMaterial({
  uniforms,vertexShader:`
    varying vec3 wp,n,paint;
    void main(){
      mat4 model=modelMatrix*instanceMatrix;
      vec3 scale=vec3(dot(model[0].xyz,model[0].xyz),dot(model[1].xyz,model[1].xyz),dot(model[2].xyz,model[2].xyz));
      wp=(model*vec4(position,1.)).xyz;
      n=normalize(mat3(model)*(normal/scale));
      paint=instanceColor;
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    }
  `,
  fragmentShader:`
    ${maritime}
    ${directLight}
    uniform sampler2D stoneColor,stoneNormals;
    varying vec3 wp,n,paint;
    void main(){
      clearSight(wp);
      vec3 v=normalize(cameraPosition-wp);
      vec3 normal=normalize(n);
      vec3 axis=pow(abs(normal),vec3(3.41));
      axis/=axis.x+axis.y+axis.z;
      float night=nightAt(wp);
      vec3 sunRay=normalize(mix(sun,moon,night));
      vec3 key=normalize(vec3(sunRay.x,.541,sunRay.z));
      vec3 p=wp*.187;
      vec3 surface=texture2D(stoneColor,p.zy).rgb*axis.x+texture2D(stoneColor,p.xz).rgb*axis.y+
        texture2D(stoneColor,p.xy).rgb*axis.z;
      vec2 a=texture2D(stoneNormals,p.zy).xy-.5,b=texture2D(stoneNormals,p.xz).xy-.5,c=texture2D(stoneNormals,p.xy).xy-.5;
      vec3 grain=vec3(0.,a.y,a.x)*axis.x+vec3(b.x,0.,b.y)*axis.y+vec3(c,0.)*axis.z;
      normal=normalize(normal+grain*.932);
      float y=wp.y+surface.r*.34;
      float moist=1.-smoothstep(.13,.84,y);
      float moss=smoothstep(.433,.744,normal.y+.571*surface.r)*smoothstep(.441,2.06,y)*smoothstep(.031,.103,surface.g-surface.b);
      float value=dot(surface,vec3(.571,.291,.138));
      vec3 stone=vec3(.081,.063,.073)*(.189+value*4.797);
      vec3 green=surface*vec3(.821,1.523,.919);
      vec3 base=mix(stone,green,moss)*paint;
      base*=1.-.484*moist;
      vec3 bright=vec3(1.928,1.031,.584)*sat(.213+dot(normal,key));
      float light=1.-.893*max(shadeTree(wp,normal),shadeAt(wp,normal,1.44));
      vec3 ambient=mix(vec3(.193,.216,.337),vec3(.651,.697,.863),normal.y*.5+.5);
      vec3 color=base*(ambient+bright*light);
      float sheen=pow(1.-sat(dot(normal,v)),3.);
      color+=vec3(.41,.57,.64)*sheen*(.071+.397*moist);
      float sunward=pow(sat(dot(normal,normalize(key+v))),27.);
      color+=vec3(1.14,.737,.512)*sunward*light*(.13+moist*.671);
      color=mix(color,color*vec3(.054,.142,.279)+vec3(.081,.136,.371)*(sheen+.72*sunward)*light*.318,night);
      color*=.57+.43*smoothstep(-.072,.324,y);
      gl_FragColor=vec4(coastLight(color,wp,night),1.);
      #include <colorspace_fragment>
    }
  `
})
