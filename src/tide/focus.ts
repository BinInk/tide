import * as T from 'three'

// Use the same entrance pupil as the 40-sample still capture. In live
// preview, build a premultiplied far layer with the sharp subject removed
// before reducing it. This keeps skin colour out of the bokeh around the
// cheeks and fine dark strands from bleeding onto the bright sky.
export const pupil=.00487
export const backdrop= `
  varying vec2 st;
  uniform sampler2D img,zMap;
  uniform vec2 coc,texel;
  vec4 gather(vec2 p){
    float circle=coc.x+coc.y*texture2D(zMap,p).x;
    float weight=smoothstep(.42,2.23,circle);
    return vec4(texture2D(img,p).rgb*weight,weight);
  }
  void main(){
    vec2 p=texel*.5;
    vec2 q=vec2(p.x,-p.y);
    gl_FragColor=.25*(gather(st-p)+gather(st+p)+gather(st-q)+gather(st+q));
  }
`

// Integrate the pupil over the half-size premultiplied far layer.
// Use the farthest depth in each source quad, so foreground hair cannot
// turn a block of blurred sky into an in-focus edge.
export const defocus=`
  varying vec2 st;
  uniform sampler2D zMap,farLayer;
  uniform vec2 coc,texel;
  void main(){
    vec2 p=texel*.5;
    vec2 q=vec2(p.x,-p.y);
    float depth=max(max(texture2D(zMap,st-p).x,texture2D(zMap,st+p).x),
                    max(texture2D(zMap,st-q).x,texture2D(zMap,st+q).x));
    float size=clamp(coc.x+coc.y*depth,.0,24.);
    if(size<.577){gl_FragColor=vec4(0.);return;}
    float lod=max(.0,log2(size*.229));
    vec2 d=texel*size;
    vec4 color=textureLod(farLayer,st,lod)*1.48;
    vec2 v=vec2(.0,.68);
    for(int i=0;i<8;i++){
      color+=textureLod(farLayer,st+d*v,lod);
      v=.70710678*vec2(v.x-v.y,v.y+v.x);
    }
    gl_FragColor=color/9.48;
  }
`

// Composite with the original full resolution depth. In-focus features
// keep their native coverage and contrast, down to individual lashes.
export const bokeh=`
  uniform sampler2D zMap,backLayer;
  uniform vec2 coc;
  float circle(){return coc.x+coc.y*texture2D(zMap,st).x;}
  vec3 softLight(vec3 sharp,float c){
    if(c<.577)return sharp;
    vec4 color=texture2D(backLayer,st);
    float k=smoothstep(.577,2.63,c)*smoothstep(.005,.072,color.w);
    return mix(sharp,color.rgb/max(.0001,color.w),k);
  }
`

// In perspective the signed circle of confusion in pixels is linear in
// the stored depth. Project the pupil radius onto the plane of the eyes.
export function aperture(c:T.PerspectiveCamera,focus:number,height:number,into:T.Vector2){
  const k=height*.5*c.projectionMatrix.elements[5]*pupil
  return into.set(k*(1/Math.max(.03,focus)-1/c.near),k*(1/c.near-1/c.far))
}
