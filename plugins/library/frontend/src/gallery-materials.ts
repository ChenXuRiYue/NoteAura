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

function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function woodGrain(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number) {
  const random = randomSource(seed);
  for (let i = 0; i < height * 2; i++) {
    const x = random() * width;
    const y = random() * height;
    const length = width * (0.15 + random());
    const bend = 1 + random() * height / 15;
    const opacity = 0.035 + random() * 0.2;
    ctx.strokeStyle = i % 4 === 0 ? `rgba(239,185,119,${opacity})` : `rgba(47,23,15,${opacity})`;
    ctx.lineWidth = 0.35 + random() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + length * 0.26, y + bend, x + length * 0.62, y - bend, x + length, y + bend * 0.3);
    ctx.stroke();
  }
}

export function walnutTexture(light = false) {
  return canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = light ? "#e6c49a" : "#83583c";
    ctx.fillRect(0, 0, 512, 256);
    // Draw across the tile edges so wrapped strips have no blank border.
    ctx.translate(-512, 0);
    woodGrain(ctx, 1024, 256, 123);
  });
}

export function floorTexture(light = false) {
  return canvasTexture(1024, 1024, (ctx) => {
    const random = randomSource(327);
    ctx.fillStyle = light ? "#89725b" : "#31251e";
    ctx.fillRect(0, 0, 1024, 1024);
    for (let row = 0; row < 24; row++) {
      for (let column = -1; column < 5; column++) {
        const x = column * 242 + (row * 80) % 242;
        const y = row * 43;
        const lightness = Math.round((light ? 60 : 25) + random() * 13);
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.rect(0, 0, 240, 41);
        ctx.clip();
        ctx.fillStyle = `hsl(${21 + random() * 8} 33% ${lightness}%)`;
        ctx.fillRect(0, 0, 240, 41);
        const bevel = ctx.createLinearGradient(0, 0, 0, 41);
        bevel.addColorStop(0, "#e9c79a48");
        bevel.addColorStop(0.055, "#e9c79a00");
        bevel.addColorStop(0.9, "#2a191100");
        bevel.addColorStop(1, light ? "#5b3f344a" : "#2a1911a0");
        ctx.fillStyle = bevel;
        ctx.fillRect(0, 0, 240, 41);
        woodGrain(ctx, 240, 41, row * 11 + column + 1);
        ctx.restore();
      }
    }
  });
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

export function cabinetInteriorTexture(light = false) {
  return canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = light ? "#bc9974" : "#705039";
    ctx.fillRect(0, 0, 256, 128);
    woodGrain(ctx, 256, 128, 532);
    const shade = ctx.createLinearGradient(0, 0, 0, 128);
    shade.addColorStop(0, light ? "#3c281980" : "#160e0bf2");
    shade.addColorStop(0.36, light ? "#49382940" : "#24191195");
    shade.addColorStop(0.79, "#2d211630");
    shade.addColorStop(1, light ? "#33251d63" : "#100c0ad9");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 256, 128);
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

export function windowLightTexture() {
  return canvasTexture(256, 384, (ctx) => {
    function panes() {
      for (const x of [25, 134]) {
        ctx.fillRect(x, 125, 97, 111);
        ctx.fillRect(x, 249, 97, 106);
      }
      ctx.beginPath();
      ctx.ellipse(128, 119, 103, 91, 0, Math.PI, 2 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.clearRect(122, 18, 12, 104);
    }
    ctx.fillStyle = "#ffd59891";
    ctx.filter = "blur(9px)";
    panes();
    ctx.fillStyle = "#ffdab765";
    ctx.filter = "blur(2px)";
    panes();
  });
}
