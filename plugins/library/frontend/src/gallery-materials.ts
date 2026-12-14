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

export function runnerTexture() {
  return canvasTexture(512, 1024, (ctx) => {
    ctx.fillStyle = "#3e5050";
    ctx.fillRect(0, 0, 512, 1024);
    ctx.fillStyle = "#516767";
    ctx.fillRect(34, 30, 444, 964);
    for (const [inset, color, width] of [[7, "#b79b70", 3], [13, "#678381", 2], [27, "#c2a073", 2], [37, "#a6895e", 1]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.strokeRect(inset, inset, 512 - inset * 2, 1024 - inset * 2);
    }
    ctx.strokeStyle = "#ceb58950";
    ctx.lineWidth = 1.5;
    for (let y = 83; y < 980; y += 86) {
      for (let x = 86; x <= 430; x += 85) {
        ctx.beginPath();
        ctx.moveTo(x, y - 28);
        ctx.quadraticCurveTo(x + 12, y - 8, x + 24, y);
        ctx.quadraticCurveTo(x + 10, y + 10, x, y + 28);
        ctx.quadraticCurveTo(x - 10, y + 10, x - 24, y);
        ctx.quadraticCurveTo(x - 12, y - 8, x, y - 28);
        ctx.stroke();
      }
    }
    for (let x = 0; x < 512; x += 2) {
      ctx.fillStyle = x % 4 === 0 ? "#0e1e2238" : "#cdddca15";
      ctx.fillRect(x, 0, 1, 1024);
    }
    for (let y = 0; y < 1024; y += 3) {
      ctx.fillStyle = "#d9d9c71c";
      ctx.fillRect(0, y, 512, 1);
    }
  });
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
