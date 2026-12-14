import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

import { randomSource } from "./gallery-materials";
import type { PalaceMap } from "./maps";

const views = {
  lantern: new URL("./assets/dusk.webp", import.meta.url).href,
  moon: new URL("./assets/milky-way.webp", import.meta.url).href,
  daylight: new URL("./assets/alps.webp", import.meta.url).href,
  classic: new URL("./assets/grove.webp", import.meta.url).href,
};

export function loadTextures(map: PalaceMap, redraw: () => void) {
  const loader = new THREE.TextureLoader();
  function load(url: string) {
    const texture = loader.load(url, redraw);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  }
  return {
    panorama: load(views[map.id]),
    wall: load(new URL("./assets/stone.webp", import.meta.url).href),
    wood: load(new URL("./assets/walnut.webp", import.meta.url).href),
    leather: load(new URL("./assets/hide.webp", import.meta.url).href),
    floor: map.id === "moon" || map.id === "lantern" ? null : load(new URL("./assets/parquet.webp", import.meta.url).href),
    moon: map.id === "moon" ? load(new URL("./assets/luna.webp", import.meta.url).href) : null,
  };
}

export type Textures = ReturnType<typeof loadTextures>;

// The panorama stays at infinity, including in the reflected camera. Windows,
// mullions and skylights are real openings with parallax as you walk past.
export function addSky(scene: THREE.Scene, panorama: THREE.Texture) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32).rotateY(Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { panorama: { value: panorama } },
      side: THREE.BackSide, depthWrite: false,
      vertexShader: `
        varying vec2 skyUv;
        void main() {
          skyUv = uv;
          vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
          gl_Position = clip.xyww;
        }`,
      fragmentShader: `
        uniform sampler2D panorama;
        varying vec2 skyUv;
        void main() {
          gl_FragColor = texture2D(panorama, skyUv);
          #include <colorspace_fragment>
        }`,
    }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
}

// Only the two animated spaces have drifting motes. They move inside a short
// volume around the viewer and fade before wrapping in depth.
export function addMotes(scene: THREE.Scene) {
  const rand = randomSource(703);
  const position = new Float32Array(320 * 3);
  for (let i = 0; i < position.length; i += 3) {
    position[i] = (rand() - 0.5) * 7.3;
    position[i + 1] = rand() * 5.65;
    position[i + 2] = rand() * 26;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { time }, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float time;
      varying float light;
      void main() {
        vec3 p = position;
        float phase = p.z + time * .36;
        p.z += 26. * floor((cameraPosition.z - p.z) / 26. + .5);
        p.xy += vec2(sin(phase+p.x),cos(phase+p.y*6.)) * .21;
        vec4 mv = viewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * mv;
        float d = length(mv.xyz);
        light = (.48 + .42 * sin(phase*2.7)) * smoothstep(.78,2.,d) * (1.-smoothstep(6.,13.,d));
        gl_PointSize = clamp(27. / d, 1., 11.);
      }`,
    fragmentShader: `
      varying float light;
      void main() {
        float falloff = 1. - smoothstep(.0,.5,length(gl_PointCoord-.5));
        gl_FragColor = vec4(1.,.61,.21,light*falloff*falloff);
        #include <colorspace_fragment>
      }`,
  });
  const motes = new THREE.Points(geometry, material);
  motes.frustumCulled = false;
  scene.add(motes);
  return time;
}

// The repeating architecture lets us project the transoms and roof lights in
// world space. This keeps penumbras stable across cabinet, book and floor meshes
// without adding a bank of shadow-casting lights per section.
const lightField = `
  varying vec3 galleryPosition;
  float pane(float distanceFromCenter, float halfWidth, float softness) {
    return 1. - smoothstep(halfWidth - softness, halfWidth + softness, abs(distanceFromCenter));
  }
  vec3 roomLight(vec3 p) {
    float x = abs(p.x);
    float z = abs(mod(p.z + 2., 4.) - 2.);
    float edge = smoothstep(2.4, 3.89, x);
    float foot = (1. - smoothstep(0., .45, p.y)) * edge;
    vec3 gain = vec3(1. - .67 * foot);
    #ifdef LANTERN
      float pier = exp(-9. * (x-1.53)*(x-1.53) - 5. * pow(abs(mod(p.z+3.25,4.)-2.),2.));
      float lamp = exp(-1.5 * z*z - .75 * (p.y-2.65)*(p.y-2.65));
      gain *= vec3(.62,.67,.91) + lamp * vec3(2.2,1.25,.67) * edge + vec3(6.,3.8,1.8) * pier * pane(p.y,.1,.4);
    #elif defined(MOON)
      float lamp = exp(-2.2 * z * z - 1.6 * (p.y-2.67)*(p.y-2.67)) * edge;
      gain *= vec3(.55, .67, .92) + lamp * vec3(3.3, 2.35, 1.65);
      gain += vec3(.2,.35,.62) * exp(-.28 * x * x);
    #else
      float d = 4.3 - p.x;
      float sunZ = mod(p.z + .42 * d, 4.) - 2.;
      float sunY = p.y + d * .72 - 4.06;
      float s = .025 + .018 * d;
      #ifdef DAYLIGHT
        float roofX = p.x + (5.16 - p.y) * .32;
        float roofZ = mod(p.z + .44 * (5.16 - p.y), 4.) - 2.;
        float sky = pane(roofX, 1.41, .085) * pane(roofZ, 1.86, .075);
        sky *= 1. - pane(roofX, .04, .065);
        float sun = pane(sunY, .52, s) * pane(sunZ, 1.35, s);
        gain *= vec3(.76,.81,.9) + vec3(1.6,1.35,.96) * (sky + sun * (1. - pane(sunZ,.05,s)));
      #else
        float fan = length(vec2(sunZ, max(0.,sunY) * 1.12));
        float sun = pane(fan, .78, s) * smoothstep(-.56-s, -.56+s, sunY);
        sun *= (1. - .88 * pane(sunZ, .045, s)) * (1. - .86 * pane(sunY, .04, s));
        gain *= vec3(.82,.76,.70) + vec3(4.2,2.85,1.5) * sun;
        float overhead = exp(-.65 * x*x - .83 * (z-1.95)*(z-1.95));
        gain += vec3(1.,.62,.29) * overhead * (1. + 13. * smoothstep(4.2,4.84,p.y));
      #endif
    #endif
    // Shelf lips shade the rear of each recess. A warm strip grazes the bindings.
    if (x > 3.4 && p.y < 3.0 && p.y > .27) {
      vec3 outside = gain;
      float level = mod(p.y - .34, .65);
      float recess = smoothstep(3.72, 4.25, x);
      float seam = smoothstep(.0,.062,level) * (1. - smoothstep(.5,.606,level));
      float wash = exp(-2.2 * (.57-level)) * smoothstep(3.48,3.8,x) * (1. - smoothstep(.55,.65,level));
      gain *= (1. - .76 * recess) * (.44 + .56 * seam);
      #if defined(MOON) || defined(LANTERN)
        gain += vec3(2.12,1.29,.70) * wash;
      #else
        gain += vec3(.86,.61,.31) * wash;
      #endif
      float section = mod(-p.z, 8.);
      float offset = min(abs(section-2.03), abs(section-5.82));
      gain = mix(outside, gain, pane(offset,1.295,.1) * smoothstep(3.46,3.8,x));
    }
    return gain;
  }
`;

export function lightSurfaces(root: THREE.Object3D, map: PalaceMap) {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const material = part.material;
    if (!(material instanceof THREE.MeshStandardMaterial) || material.userData.lit) return;
    material.userData.lit = true;
    material.defines = { ...material.defines, [map.id.toUpperCase()]: 1 };
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec3 galleryPosition;\n" + shader.vertexShader.replace(
        "#include <project_vertex>", `
        #include <project_vertex>
        vec4 local = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        galleryPosition = (modelMatrix * local).xyz;`,
      );
      shader.fragmentShader = lightField + shader.fragmentShader.replace(
        "#include <opaque_fragment>", `
        outgoingLight = (outgoingLight - totalEmissiveRadiance) * roomLight(galleryPosition) + totalEmissiveRadiance;
        #include <opaque_fragment>`,
      );
    };
  });
}

// One low-resolution planar reflection spans all loaded bays. Roughness blurs
// the image vertically and the glaze fades when looking straight down.
export function createGlaze(water: boolean, supportsFloat: boolean) {
  const glaze = new Reflector(new THREE.PlaneGeometry(water ? 60 : 8.8, 1), {
    textureWidth: 640, textureHeight: 384, multisample: 0, clipBias: 0.002,
    shader: {
      uniforms: { time: { value: 0 }, color: { value: null }, textureMatrix: { value: null }, tDiffuse: { value: null } },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 projected;
        varying vec3 eye;
        void main() {
          projected = textureMatrix * vec4(position, 1.);
          eye = cameraPosition - (modelMatrix * vec4(position, 1.)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float time;
        varying vec4 projected;
        varying vec3 eye;
        void main() {
          vec2 uv = projected.xy / projected.w;
          #ifdef WATER
            vec2 p = (cameraPosition - eye).xz;
            float wave = sin(8.2*p.x + 37.*p.y + time) + sin(53.*p.y + 2.8*p.x - .73*time);
            wave += sin(7.*p.x - 26.*p.y + .5*time + sin(14.*p.y));
            uv.y += wave * .0035;
            uv.x += .0017 * sin(18.*p.x + 35.*p.y + time);
          #endif
          vec2 dy = vec2(.001,.004);
          vec3 reflected = texture2D(tDiffuse, uv).rgb * .24;
          for (int i = 1; i < 4; i++) {
            vec2 off = float(i) * dy;
            reflected += (texture2D(tDiffuse, uv+off).rgb + texture2D(tDiffuse, uv-off).rgb) * .126;
          }
          float fresnel = 1. - abs(normalize(eye).y);
          #ifdef WATER
            gl_FragColor = vec4(mix(vec3(.033,.035,.064), reflected, .48 + .44 * fresnel), .96);
          #else
            gl_FragColor = vec4(reflected, .07 + .42 * fresnel * fresnel);
          #endif
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  if (!supportsFloat) glaze.getRenderTarget().texture.type = THREE.UnsignedByteType;
  // While only the sky is moving, reuse the blurred reflection between updates.
  // Camera changes, texture arrivals and book motion always request a fresh pass.
  const reflect = glaze.onBeforeRender.bind(glaze);
  let lastReflection = -Infinity;
  glaze.onBeforeRender = (...args) => {
    const now = performance.now();
    if (!glaze.forceUpdate && now - lastReflection < 160) return;
    lastReflection = now;
    reflect(...args);
  };
  const material = glaze.material as THREE.ShaderMaterial;
  if (water) material.defines.WATER = 1;
  material.transparent = true;
  material.depthWrite = false;
  glaze.rotation.x = -Math.PI / 2;
  glaze.position.y = 0.004;
  glaze.renderOrder = 1;
  return glaze;
}
