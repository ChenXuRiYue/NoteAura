import * as THREE from "three";

export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

export function paperEdgeTexture() {
  return canvasTexture(128, 128, (ctx) => {
    const random = randomSource(810);
    ctx.fillStyle = "#d7c6a6";
    ctx.fillRect(0, 0, 128, 128);
    for (let x = 1; x < 128; x += 2) {
      ctx.strokeStyle = `rgba(86,59,32,${random() * 0.34})`;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + random() - 0.5, 128);
      ctx.stroke();
    }
  });
}

export function contactShadowTexture() {
  return canvasTexture(128, 32, (ctx) => {
    ctx.scale(4, 1);
    const shade = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
    shade.addColorStop(0, "#20160cce");
    shade.addColorStop(0.55, "#20160c80");
    shade.addColorStop(1, "#20160c00");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 32, 32);
  });
}

export function radialGlow() {
  return canvasTexture(128, 128, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.38, "#ffffff54");
    gradient.addColorStop(1, "#ffffff00");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });
}

export function lampGlows(positions: number[], size: number, strength: number) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    size, color: 0xffae5f, opacity: strength, transparent: true, depthWrite: false,
    map: radialGlow(), blending: THREE.AdditiveBlending, toneMapped: false,
  }));
}

// Several scales of periodic noise keep the close rocks rough without seams on the bank.
export function graniteTexture() {
  return canvasTexture(512, 512, (ctx) => {
    const random = randomSource(947);
    const raster = ctx.createImageData(512, 512);
    const values = new Float32Array(512 * 512);
    for (let n = 8; n <= 512; n *= 2) {
      const grid = Float32Array.from({ length: n * n }, () => random() - 0.5);
      const strength = 84 * Math.pow(8 / n, 0.19);
      for (let y = 0; y < 512; y++) {
        const v = y * n / 512, row = Math.floor(v), f = v - row;
        for (let x = 0; x < 512; x++) {
          const u = x * n / 512, i = Math.floor(u), j = (i + 1) % n;
          const a = row * n, b = (row + 1) % n * n;
          const left = grid[a + i] * (1 - f) + grid[b + i] * f;
          const right = grid[a + j] * (1 - f) + grid[b + j] * f;
          values[y * 512 + x] += strength * (left + (u - i) * (right - left));
        }
      }
    }
    values.forEach((value, i) => {
      const shade = 163 + value + Math.max(0, value - 50) * 1.2;
      raster.data[i * 4] = raster.data[i * 4 + 1] = raster.data[i * 4 + 2] = shade;
      raster.data[i * 4 + 3] = 255;
    });
    ctx.putImageData(raster, 0, 0);
  });
}
