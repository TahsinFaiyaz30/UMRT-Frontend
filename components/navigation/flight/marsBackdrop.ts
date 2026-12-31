import * as THREE from 'three';

/** Analytic 3D sphere + atmospheric optical depth. The box is only a ray
 * bound: the visible planet has no polygonal horizon at low altitude. */
export function createMarsBackdrop(radius: number) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: true,
    uniforms: {
      uEye: { value: new THREE.Vector3() }, uMap: { value: null },
      uSunColor: { value: new THREE.Color() }, uSunDirection: { value: new THREE.Vector3(0, 1, 0) },
      uHazeColor: { value: new THREE.Color() }, uDirectIntensity: { value: 0 },
      uAmbientIntensity: { value: 0 }, uSunGlow: { value: 1 },
      uEyeAltitude: { value: 150000 }, uSoilOrigin: { value: new THREE.Vector2() },
      uSoilNormalOrigin: { value: new THREE.Vector2() },
      uRelief: { value: null }, uHasRelief: { value: 0 },
      uSoil: { value: null }, uHasSoil: { value: 0 }, uRadius: { value: radius },
      uSoilNormal: { value: null }, uHasSoilNormal: { value: 0 },
      uSoilTransform: { value: new THREE.Matrix3() }, uSoilNormalTransform: { value: new THREE.Matrix3() },
      uSoilNormalScale: { value: new THREE.Vector2() },
      uReveal: { value: 0 }, uAltitude: { value: 150000 }, uDownrange: { value: 0 },
    },
    vertexShader: `varying vec3 vBound;
      void main(){vBound=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec3 vBound;
      uniform vec3 uEye;
      uniform vec3 uSunColor,uSunDirection,uHazeColor;
      uniform float uDirectIntensity,uAmbientIntensity,uSunGlow;
      uniform sampler2D uMap,uSoil,uRelief,uSoilNormal;
      uniform float uHasSoil,uHasRelief,uHasSoilNormal,uRadius,uReveal,uAltitude,uDownrange,uEyeAltitude;
      uniform mat3 uSoilTransform,uSoilNormalTransform;
      uniform vec2 uSoilNormalScale,uSoilOrigin,uSoilNormalOrigin;
      uniform mat4 modelMatrix,projectionMatrix;
      float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
      float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float relief(vec3 p){
        // Fade each illustrative soil octave before it becomes sub-pixel.
        // This keeps derivative-based slopes from sparkling during descent.
        float footprint=max(length(dFdx(p)),length(dFdy(p)));
        vec4 resolved=1.-smoothstep(vec4(.25),vec4(.75),footprint*vec4(1.,2.03,4.11,8.23));
        return .5+dot(vec4(noise3(p),noise3(p*2.03),noise3(p*4.11),noise3(p*8.23))-.5,
          resolved*vec4(.52,.26,.13,.065));
      }
      vec3 soilNormal(vec3 p,vec3 n,vec2 uv,vec3 mapNormal){
        // The borrowed Home normal map follows its own repeat and rotation.
        vec3 dx=dFdx(p),dy=dFdy(p),px=cross(dy,n),py=cross(n,dx);
        vec2 ux=dFdx(uv),uy=dFdy(uv);
        vec3 tangent=px*ux.x+py*uy.x,bitangent=px*ux.y+py*uy.y;
        float scale=inversesqrt(max(max(dot(tangent,tangent),dot(bitangent,bitangent)),1e-12));
        return normalize(mat3(tangent*scale,bitangent*scale,n)*mapNormal);
      }
      vec3 terrainNormal(vec3 p,vec3 n,float height){
        // Screen derivatives resolve terrain slopes without three extra noise
        // evaluations per fragment or a second displaced planetary mesh.
        vec3 dx=dFdx(p),dy=dFdy(p),r1=cross(dy,n),r2=cross(n,dx);
        float det=dot(dx,r1);
        vec3 gradient=(r1*dFdx(height)+r2*dFdy(height))*sign(det);
        return normalize(abs(det)*n-gradient);
      }
      vec2 sphere(vec3 o,vec3 d,float r){
        // Preserve metre-scale altitude beside a 3,389 km radius. Subtracting
        // two nearly equal squared radii in fragment precision quantized the
        // soil hit positions into the speckled grid visible during descent.
        float eyeDelta=uEyeAltitude/uRadius,shell=r-1.;
        float b=dot(o,d),c=(eyeDelta-shell)*(2.+eyeDelta+shell);
        float h=b*b-c;if(h<0.)return vec2(-1.);float s=sqrt(h);
        float nearT=c/max(-b+s,1e-8);return vec2(nearT,-b+s);}
      void main(){
        vec3 ray=normalize(vBound-uEye);
        vec2 air=sphere(uEye,ray,1.+90000./uRadius);
        if(air.y<=0.)discard;
        vec2 ground=sphere(uEye,ray,1.);
        float groundB=dot(uEye,ray),groundH=groundB*groundB-dot(uEye,uEye)+1.;
        float coverage=smoothstep(-fwidth(groundH),fwidth(groundH),groundH);
        bool hit=ground.x>0.&&ground.y>0.;
        float begin=max(0.,air.x),end=hit?ground.x:air.y;
        float stepLength=max(0.,end-begin)/12.;
        float density=0.;
        for(int i=0;i<12;i++){
          vec3 q=uEye+ray*(begin+(float(i)+.5)*stepLength);
          float h=max(0.,(length(q)-1.)*uRadius);
          density+=exp(-h/11100.);
        }
        float optical=density*stepLength*uRadius*.000014;
        float haze=1.-exp(-optical);
        float localAtmosphere=1.-smoothstep(8000.,70000.,uAltitude);
        vec3 sun=normalize(mix(normalize(vec3(-.7,.22,.5)),uSunDirection,localAtmosphere));
        vec3 worldRay=normalize(mat3(modelMatrix)*ray);
        float forward=pow(max(0.,dot(worldRay,sun)),12.);
        // Dust-scattered daylight for the separate loading backdrop; it has
        // no ownership of the homepage's lighting or terrain palette.
        vec3 scatter=uHazeColor*(1.+forward*.08*uSunGlow);
        // Two broad, drifting dust strata in the loading backdrop. Keep the
        // real mapped planet clear from orbit, then let thick suspended dust
        // obscure the illustrative local surface before the live terrain shot.
        // This is part of the existing draw: no extra canvas, map or buffer.
        float cloudLayer=1.-smoothstep(2500.,16000.,uAltitude);
        float cloudDistance=hit?min(ground.x*uRadius,9000.):9000.;
        vec3 cloudPoint=worldRay*cloudDistance*.00065;
        cloudPoint+=vec3(uDownrange*.00007,uAltitude*.00022,uDownrange*.000035);
        float clouds=noise3(cloudPoint)*.7+noise3(cloudPoint*2.1+vec3(7.3,2.8,4.1))*.3;
        float cloudOptical=cloudLayer*mix(1.8,3.6,smoothstep(.2,.8,clouds));
        vec3 cloudColor=scatter*mix(.85,1.12,clouds);
        vec3 color=vec3(0.); float alpha=haze*.65;
        if(hit){
          vec3 point=uEye+ray*ground.x,n=normalize(point);
          // Same longitude and north-up UV convention as the existing Mars
          // sphere and its flipped ImageBitmap upload.
          vec2 uv=vec2(atan(n.z,-n.x)/6.2831853,1.-acos(clamp(n.y,-1.,1.))/3.14159265);
          // Longitude wraps at the date line. Correct its derivative before
          // mip selection so crossing that seam cannot smear a whole map.
          vec2 uvDx=dFdx(uv),uvDy=dFdy(uv);
          uvDx.x-=floor(uvDx.x+.5);uvDy.x-=floor(uvDy.x+.5);
          vec3 albedo=textureGrad(uMap,uv,uvDx,uvDy).rgb;
          // A global texel covers kilometres. Reveal illustrative roughness
          // when that texel grows across the screen, even high above entry;
          // altitude alone cannot detect a magnified orbital tracking shot.
          vec3 p=n*uRadius;
          vec2 mapSize=vec2(textureSize(uMap,0));
          float mapFootprint=max(length(uvDx*mapSize),length(uvDy*mapSize));
          float magnified=1.-smoothstep(.25,.9,mapFootprint);
          float surfaceDetail=1.-smoothstep(1500.,18000.,uAltitude);
          float detail=max(surfaceDetail,magnified);
          float broad=.5,ridges=.5,height=0.;
          // These filtered, sub-map scales only perturb light response. They
          // cannot replace mapped basins/craters, recolour them or change the
          // sphere's silhouette. Mean-zero heights also keep LOD blends flat.
          if(detail>0.) {
            broad=relief(p*.00045);ridges=relief(p*.007);
            height=((broad-.5)*180.+(ridges-.5)*20.)*detail;
          }
          if(uHasSoil>.5 && surfaceDetail>0.){
            // Match the material's actual colour space and metre-scale repeat.
            // A coarser second sample preserves variation when fine sand falls
            // below a pixel at altitude; both borrow the same destination map.
            vec2 soilUv=uSoilOrigin+(uSoilTransform*vec3((ray*(ground.x*uRadius)).xz/112.,0.)).xy;
            vec3 soil=texture2D(uSoil,soilUv).rgb;
            vec3 strata=texture2D(uSoil,p.xz*.0008).rgb;
            vec3 base=mix(soil,strata,.35)*mix(vec3(.63,.55,.46),vec3(.83,.73,.60),broad);
            albedo=mix(albedo,base,(1.-smoothstep(500.,14000.,uAltitude))*.88);
          }
          // Derivatives of a camera-relative hit retain sub-metre precision.
          vec3 hitOffset=ray*(ground.x*uRadius);
          vec3 localNormal=terrainNormal(hitOffset,n,height);
          if(uHasRelief>.5){
            vec3 measured=normalize(textureGrad(uRelief,uv,uvDx,uvDy).xyz*2.-1.);
            // Keep measured broad slopes, but let resolved local roughness
            // carry close shading instead of enlarging one MOLA normal cell.
            measured.xy*=mix(1.,.55,magnified);
            vec3 east=normalize(vec3(n.z,0.,-n.x)),north=cross(n,east);
            localNormal=normalize(east*measured.x+north*measured.y+localNormal*measured.z);
          }
          if(uHasSoilNormal>.5){
            // Fine material shading only: the measured global geography and
            // spherical silhouette remain unchanged.
            vec2 soilUv=uSoilNormalOrigin+(uSoilNormalTransform*vec3(hitOffset.xz/112.,0.)).xy;
            vec3 micro=texture2D(uSoilNormal,soilUv).xyz*2.-1.;
            micro.xy*=uSoilNormalScale*(1.-smoothstep(250.,6000.,uAltitude));
            localNormal=soilNormal(hitOffset,localNormal,soilUv,micro);
          }
          vec3 normal=normalize(mat3(modelMatrix)*localNormal);
          float diffuse=max(0.,dot(normal,sun));
          vec3 illuminant=mix(vec3(1.),uSunColor,localAtmosphere);
          color=albedo*illuminant*(mix(3.25,uAmbientIntensity,localAtmosphere)*.09
            +diffuse*mix(3.25,uDirectIntensity,localAtmosphere)*.52);
          alpha=mix(haze*.65,1.,coverage);
          // Stable relative hit coordinates retain depth precision beside a
          // metre-size spacecraft and a multi-million-metre planetary radius.
          vec3 viewHit=mat3(viewMatrix)*worldRay*(ground.x*uRadius);
          vec4 clip=projectionMatrix*vec4(viewHit,1.);
          gl_FragDepth=clip.z/clip.w*.5+.5;
        }else{gl_FragDepth=1.;}
        alpha=1.-(1.-alpha)*exp(-cloudOptical);
        gl_FragColor=vec4(color,alpha*uReveal);
        #include <tonemapping_fragment>
        // Like Three's material fog, composite shared linear fog colors after
        // tone mapping. Landing's sky uses the identical color without a
        // second exposure transform, avoiding a hue jump at the scene handoff.
        gl_FragColor.rgb=hit?mix(gl_FragColor.rgb,scatter,min(.82,haze*.72)):scatter;
        gl_FragColor.rgb=mix(scatter,gl_FragColor.rgb,hit?coverage:0.);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,cloudColor,1.-exp(-cloudOptical));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.08, 2.08, 2.08), material);
  mesh.name = 'Analytic Mars and continuous atmosphere'; mesh.scale.setScalar(radius);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  const uvOrigin = new THREE.Vector3();
  mesh.onBeforeRender = (_, __, camera) => {
    camera.getWorldPosition(material.uniforms.uEye.value);
    mesh.worldToLocal(material.uniforms.uEye.value);
    const eye = material.uniforms.uEye.value as THREE.Vector3;
    material.uniforms.uEyeAltitude.value = (eye.length() - 1) * radius;
    // Reduce *after* each map's repeat/rotation, so wrapping the origin is
    // invisible even for non-integer repeats. Keep fractional UVs in doubles
    // until this point instead of sending planetary-scale floats to the GPU.
    uvOrigin.set(eye.x * radius / 112, eye.z * radius / 112, 1).applyMatrix3(material.uniforms.uSoilTransform.value);
    material.uniforms.uSoilOrigin.value.set(THREE.MathUtils.euclideanModulo(uvOrigin.x, 1), THREE.MathUtils.euclideanModulo(uvOrigin.y, 1));
    uvOrigin.set(eye.x * radius / 112, eye.z * radius / 112, 1).applyMatrix3(material.uniforms.uSoilNormalTransform.value);
    material.uniforms.uSoilNormalOrigin.value.set(THREE.MathUtils.euclideanModulo(uvOrigin.x, 1), THREE.MathUtils.euclideanModulo(uvOrigin.y, 1));
  };
  return { mesh, material };
}
