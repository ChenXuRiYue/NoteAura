import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

export function loadTextures(redraw: () => void) {
  const loader = new THREE.TextureLoader();
  function load(url: string) {
    const texture = loader.load(url, redraw);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  }
  return {
    panorama: load(new URL("./assets/dusk.webp", import.meta.url).href),
    wall: load(new URL("./assets/stone.webp", import.meta.url).href),
    wood: load(new URL("./assets/walnut.webp", import.meta.url).href),
    leather: load(new URL("./assets/hide.webp", import.meta.url).href),
  };
}

export type Textures = ReturnType<typeof loadTextures>;

// Mirror the half panorama at the sides, so the horizon is continuous through a full turn.
export function addSky(scene: THREE.Scene, panorama: THREE.Texture) {
  panorama.wrapS = THREE.MirroredRepeatWrapping;
  panorama.wrapT = THREE.ClampToEdgeWrapping;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: { panorama: { value: panorama } },
      side: THREE.BackSide, depthWrite: false,
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = position;
          vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
          gl_Position = clip.xyww;
        }`,
      fragmentShader: `
        uniform sampler2D panorama;
        varying vec3 direction;
        void main() {
          vec3 d = normalize(direction);
          // Mirror before sampling to keep derivatives continuous across the rear meridian.
          float u = .50 + atan(d.x, max(abs(d.z), .00001)) / 3.141593;
          float v = .25 + asin(d.y) * 1.42;
          vec3 sky = texture2D(panorama, vec2(u, v)).rgb;
          gl_FragColor = vec4(mix(sky, vec3(.013,.044,.106), smoothstep(.91,1.45,v)), 1.);
          #include <colorspace_fragment>
        }`,
    }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
}

// One low-resolution planar reflection spans the pond. Roughness blurs
// the image vertically and the glaze fades when looking straight down.
export function createGlaze(supportsFloat: boolean) {
  const glaze = new Reflector(new THREE.PlaneGeometry(470, 470), {
    textureWidth: 1024, textureHeight: 576, multisample: 0, clipBias: 0.002,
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
          vec2 p = (cameraPosition - eye).xz;
          // Suppress sub-pixel frequencies, including views along the bridge.
          float footprint = max(fwidth(p.x), fwidth(p.y));
          float fine = 1. - smoothstep(.018, .094, footprint);
          float broad = 1. - smoothstep(.045, .23, footprint);
          float wave = sin(4.3*p.x + 69.*p.y + time + sin(6.*p.x - time))
                     + sin(111.*p.y + 3.8*p.x - .73*time + 2.*sin(4.*p.y));
          wave = wave * fine + broad * sin(7.*p.x - 26.*p.y + .5*time + sin(14.*p.y));
          vec2 wind = normalize(eye.xz + .0001);
          float swell = sin(6.2*p.x + 2.5*p.y + .48*time) + sin(1.8*p.x - 8.3*p.y + .37*time);
          uv.y += .0044 * wave + broad * .0026 * swell;
          uv.x += .0017 * fine * sin(18.*p.x + 35.*p.y + time) + .0007 * broad * wind.x * swell;
          vec2 dy = vec2(.0003,.0012);
          vec3 reflected = texture2D(tDiffuse, uv).rgb * .24;
          for (int i = 1; i < 4; i++) {
            vec2 off = float(i) * dy;
            reflected += (texture2D(tDiffuse, uv+off).rgb + texture2D(tDiffuse, uv-off).rgb) * .126;
          }
          float fresnel = 1. - abs(normalize(eye).y);
          // Keep the amber highlight of the silk shade visible through the ripples.
          float gold = smoothstep(.63, .95, reflected.r) * (1. - smoothstep(.46, .83, reflected.b));
          reflected *= vec3(.58,.64,.58) + gold * vec3(2.05, .52, .025);
          gl_FragColor = vec4(mix(vec3(.011,.038,.05), reflected, .12 + .48 * fresnel * fresnel), .98);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.042,.088,.132), smoothstep(12., 125., length(eye)));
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
  material.transparent = true;
  material.depthWrite = false;
  glaze.rotation.x = -Math.PI / 2;
  glaze.position.y = -0.24;
  glaze.renderOrder = 1;
  return glaze;
}
