import { duskGLSL } from '../tide/sky'
import { canopyShade } from './canopy'

export const openSight=`
  // Remove only the part of a foreground object under the performer's
  // silhouette. Stable screen-space coverage keeps the depth buffer and
  // avoids a sudden camera jump as palms pass through the view.
  void openView(vec3 p,vec3 subject){
    if(cameraPosition.y<.0)return;
    vec3 dir=subject+vec3(.0,.951,.0)-cameraPosition;
    float reach=length(dir);
    vec3 ray=p-cameraPosition;
    if(dot(ray,ray)>pow(reach+1.21,2.))return;
    vec3 axis=dir/max(.001,reach);
    float d=dot(ray,axis);
    vec3 gap=ray-d*axis;
    float height=mix(.64,1.266,smoothstep(.1,3.11,d));
    float r=length(vec3(gap.xz,gap.y*.611));
    float opacity=(1.-smoothstep(.32*height,.873*height,r))*(1.-smoothstep(-.33,.473,d-reach));
    opacity=max(opacity,1.-smoothstep(.211,.743,length(ray)));
    float stipple=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    if(opacity>stipple)discard;
  }
`
export const maritime=`
  ${duskGLSL}
  ${canopyShade}
  ${openSight}
  uniform vec4 coveContact;
  void clearSight(vec3 p){openView(p,coveContact.xyz);}
  vec3 coastLight(vec3 color,vec3 p,float night){
    vec3 ray=p-cameraPosition;
    float distanceToEye=length(ray);
    ray/=max(.01,distanceToEye);
    vec3 dir=normalize(mix(sun,moon,night));
    float glow=pow(sat(dot(dir,ray)),5.);
    float far=smoothstep(108.,237.,distanceToEye);
    vec3 high=twilightAt(ray,night);
    vec3 fog=mix(vec3(.716,.493,.465),vec3(.049,.113,.178),night);
    vec3 scatter=mix(fog,high,.29+.429*glow);
    // Above the band of sea mist, keep the palms in silhouette. Limit
    // the light bleeding through land directly in front of the solar disc.
    float rise=smoothstep(.33,6.9,p.y);
    float transmission=1.-exp(-distanceToEye*(.0033+glow*.0048)*(1.-rise*.521));
    vec3 haze=mix(color,min(scatter,vec3(1.68,1.17,.91)),transmission*.884);
    return mix(haze,high,far);
  }
`
