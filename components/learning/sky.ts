import * as THREE from 'three';

// Shade the planets separately from the metre-scale model. A ray/sphere
// intersection keeps the horizon smooth even when it spans the whole window.
export function makeSky() {
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      size: { value: new THREE.Vector2() },
      mars: { value: null as THREE.Texture | null },
      slopes: { value: null as THREE.Texture | null },
      world: { value: null as THREE.Texture | null },
      night: { value: null as THREE.Texture | null },
      clouds: { value: null as THREE.Texture | null },
      globe: { value: new THREE.Vector3() },
      orientation: { value: new THREE.Vector2() },
      onEarth: { value: false },
      narrow: { value: false },
      travel: { value: 0 },
      nightfall: { value: 0 },
      downlook: { value: 0 },
      location: { value: new THREE.Vector2() },
    },
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord = uv;
        gl_Position = vec4(position.xy, 1., 1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform vec2 size,orientation,location;
      uniform vec3 globe;
      uniform bool onEarth,narrow;
      uniform float travel,nightfall,downlook;
      uniform sampler2D mars,slopes,world,night,clouds;
      const float PI = 3.14159265;

      vec3 rand(vec2 i) {
        vec3 p = fract(vec3(i.xyx)*vec3(.1031,.1030,.0973));
        p += dot(p,p.yxz+33.33);
        return fract((p.xxy+p.yxx)*p.zyx);
      }

      vec3 starLayer(vec2 pixel, float pitch) {
        vec2 p = pixel / pitch;
        vec3 r = rand(floor(p));
        vec2 d = (fract(p) - (.09 + .82*r.xy))*pitch;
        float strength = pow(r.z, 13.);
        float distance2 = dot(d,d);
        float flux = exp(-distance2/(.11+.2*strength))+.006*exp(-distance2/3.);
        return mix(vec3(.66,.79,1.), vec3(1.,.84,.62), r.x)*flux*strength;
      }

      vec3 earthView(vec3 sky) {
        vec2 disk = (coord*size-globe.xy)/globe.z;
        float r = length(disk);
        float edge = (1.-r)*globe.z;
        vec3 sun = normalize(vec3(.9,.65,.18));
        vec3 n = vec3(disk,sqrt(max(0.,1.-r*r)));
        float light = dot(n,sun);
        vec3 air = vec3(.11,.46,1.)*(.07+.93*smoothstep(-.4,.4,light));
        if (r>1.) return sky+air*(.5*exp(65.*(1.-r))+.07*exp(15.*(1.-r)));
        float c = cos(orientation.y), s = sin(orientation.y);
        vec3 local = vec3(n.x,n.y*c+n.z*s,n.z*c-n.y*s);
        vec2 uv = vec2(.5+(atan(local.x,local.z)+orientation.x)/(2.*PI),
                       .5+asin(clamp(local.y,-1.,1.))/PI);
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        vec3 land = textureGrad(world,uv,dx,dy).rgb;
        float cloud = textureGrad(clouds,uv,dx,dy).r;
        vec3 day = mix(land,vec3(.83,.88,1.),cloud*.86);
        vec3 cities = textureGrad(night,uv,dx,dy).rgb;
        vec3 color = day*(.018+1.22*max(0.,light)) + cities*.85*(1.-smoothstep(-.25,.1,light));
        color += air*(.65*pow(1.-n.z,4.)+.08*pow(1.-n.z,1.5));
        return mix(sky+air*.57,color,smoothstep(0.,1.,edge));
      }

      vec3 marsView(vec3 sky) {
        // Camera at a representative 290 km above a 3389.5 km mean radius.
        // The orbital motion advances longitude in radians, not screen UVs.
        const float distanceToCenter = 1.+290./3389.5;
        float roll = mix(narrow ? .43 : .48,0.,downlook);
        float dip = mix(narrow ? .25 : .242,PI*.5,downlook);
        vec3 down = vec3(sin(roll)*cos(dip),-cos(roll)*cos(dip),-sin(dip));
        vec2 target = narrow ? vec2(.5,.319) : vec2(.71,.51);
        vec2 film = (coord-mix(vec2(.5),target,downlook))*size/size.y;
        vec3 ray = normalize(vec3(film,-1.+downlook*.18));
        float along = dot(down,ray)*distanceToCenter;
        float miss = distanceToCenter*distanceToCenter - along*along - 1.;
        if (along<=0.) return sky;
        float clearance = miss*1695.;
        float dist = along-sqrt(max(-miss,0.));
        vec3 normal = normalize(ray*dist-down*distanceToCenter);
        vec3 sun = normalize(vec3(.84,.67,-.2));
        float incidence = dot(sun,normal);
        float sunward = smoothstep(-.19,.28,incidence);
        vec3 dust = mix(vec3(.52,.069,.014),vec3(1.,.46,.22),sunward);
        vec3 rim = dust*(.14+.86*sunward);
        vec3 halo = rim*(.98*exp(-max(0.,clearance)/11.) + .15*exp(-max(0.,clearance)/46.));
        halo = mix(halo,vec3(.02,.036,.075)*exp(-max(0.,clearance)/15.),nightfall);
        if (miss>0.) return sky+halo;

        // Rotate the surface normal into the local east/north/up frame,
        // then into map coordinates. North is up in both source maps.
        vec3 east = vec3(cos(roll),sin(roll),0.);
        vec3 north = cross(east,down);
        float f = dot(normal,north), up = dot(normal,-down);
        float latitude = radians(mix(-18.9,location.y,downlook));
        vec2 degreesEN = vec2(mix(282.5+travel,location.x,downlook)+degrees(atan(dot(east,normal),up*cos(latitude)-f*sin(latitude))),
                              degrees(asin(f*cos(latitude)+up*sin(latitude))));
        vec3 rock = texture2D(mars,degreesEN/vec2(360.,180.)+vec2(0.,.5)).rgb;
        vec2 tile = (degreesEN-vec2(270.,-20.))/vec2(32.,20.);
        vec2 fade = smoothstep(vec2(0.),vec2(.06),min(tile,1.-tile));
        float relief = mix(.50,texture2D(slopes,tile).r,fade.x*fade.y);
        float direct = .037+2.25*relief*relief;
        float haze = exp(-5.*max(0.,dot(normal,-ray)));
        vec3 color = rock*vec3(1.17,.77,.58)*direct*mix(smoothstep(-.19,.15,incidence),.92,downlook);
        color += vec3(.002,.0008,.0006);
        color = mix(color,rim*1.1,haze*.78);
        color = mix(color,vec3(.0018,.003,.006)+vec3(.02,.036,.075)*haze,nightfall);
        return mix(sky+halo,color,smoothstep(0.,.0009,-miss));
      }

      void main(){
        vec2 pixel = coord*size;
        vec3 space = vec3(.0014,.00175,.0026);
        space += starLayer(pixel,17.)*.35+starLayer(pixel+24.,47.)*.89;
        vec3 color = onEarth ? earthView(space) : marsView(space);
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (rand(gl_FragCoord.xy).r-.5)*.009;
      }`,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}
