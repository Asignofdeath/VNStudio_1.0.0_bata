import createREGL from "regl";

const VERT = `
precision highp float;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = vec2(position.x * 0.5 + 0.5, 1.0 - (position.y * 0.5 + 0.5));
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
uniform sampler2D tex;
uniform vec2 resolution;
uniform float time;
uniform float preset;
uniform float mixAmount;
uniform float brightness;
uniform float contrast;
uniform float saturate;
uniform float hueRotate;
uniform float sepia;
uniform float grayscale;
uniform float grain;
uniform float chromaticAberration;
uniform float scanlineIntensity;
uniform float glitchIntensity;
uniform float staticSparkle;
uniform float threshold;
uniform float pixelSize;
uniform float warpAmount;
uniform float warpSpeed;
uniform float warpScale;
uniform float warpDirection;
uniform float warpStyle;
uniform float halftoneScale;
uniform float warmLift;
uniform float fisheyeAmount;
uniform float lensRadius;
uniform float lensFeather;
varying vec2 vUv;

const float PI = 3.14159265;

vec3 applyGrade(vec3 color) {
  color *= brightness;
  color = (color - 0.5) * contrast + 0.5;
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, saturate);
  if (abs(hueRotate) > 0.001) {
    float angle = hueRotate * PI / 180.0;
    float c = cos(angle);
    float s = sin(angle);
    mat3 rot = mat3(
      0.299 + 0.701 * c + 0.168 * s, 0.587 - 0.587 * c + 0.330 * s, 0.114 - 0.114 * c - 0.497 * s,
      0.299 - 0.299 * c - 0.328 * s, 0.587 + 0.413 * c + 0.035 * s, 0.114 - 0.114 * c + 0.292 * s,
      0.299 - 0.300 * c + 1.250 * s, 0.587 - 0.588 * c - 1.050 * s, 0.114 + 0.886 * c - 0.203 * s
    );
    color = rot * color;
  }
  if (sepia > 0.001) {
    vec3 sep = vec3(
      dot(color, vec3(0.393, 0.769, 0.189)),
      dot(color, vec3(0.349, 0.686, 0.168)),
      dot(color, vec3(0.272, 0.534, 0.131))
    );
    color = mix(color, sep, sepia);
  }
  if (grayscale > 0.001) {
    float g = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(g), grayscale);
  }
  return clamp(color, 0.0, 1.0);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

vec3 filmGrain(vec3 color, vec2 uv) {
  float n = hash(uv * resolution + time * 60.0) - 0.5;
  return color + n * grain;
}

vec3 crtEffect(vec3 color, vec2 uv) {
  float scan = sin((uv.y + time * 0.15) * resolution.y * 1.2) * 0.5 + 0.5;
  color *= 1.0 - scanlineIntensity * (1.0 - scan);
  vec2 dist = uv - 0.5;
  float vign = 1.0 - dot(dist, dist) * 1.6;
  color *= clamp(vign, 0.0, 1.0);
  color.r *= 1.0 + chromaticAberration * dist.x;
  color.b *= 1.0 - chromaticAberration * dist.x;
  return color;
}

vec3 glitchEffect(vec3 color, vec2 uv) {
  float block = floor(uv.y * 24.0 + time * 8.0);
  float shift = (hash(vec2(block, floor(time * 3.0))) - 0.5) * glitchIntensity * 0.08;
  vec2 rUv = uv + vec2(shift, 0.0);
  vec2 gUv = uv;
  vec2 bUv = uv - vec2(shift * 0.5, 0.0);
  vec3 shifted = vec3(
    texture2D(tex, rUv).r,
    texture2D(tex, gUv).g,
    texture2D(tex, bUv).b
  );
  float slice = step(0.92, hash(vec2(block, time)));
  return mix(color, shifted, glitchIntensity * slice);
}

vec3 tvStaticEffect(vec3 color, vec2 uv) {
  float n = hash(uv * resolution * 1.5 + time * 100.0);
  vec3 staticColor = vec3(n);

  float band = floor(uv.y * 12.0 + time * 3.0);
  float bandNoise = hash(vec2(band, floor(time * 4.0)));
  float bandShift = (bandNoise - 0.5) * glitchIntensity * 0.06;

  vec3 shifted = vec3(
    texture2D(tex, uv + vec2(bandShift, 0.0)).r,
    texture2D(tex, uv).g,
    texture2D(tex, uv - vec2(bandShift * 0.5, 0.0)).b
  );

  float signal = 0.25 + 0.75 * hash(vec2(floor(time * 2.0), 1.0));
  float staticMix = glitchIntensity * (0.5 + bandNoise * 0.5);

  vec3 noisy = mix(shifted, staticColor, staticMix * (1.0 - signal * 0.6));
  noisy = filmGrain(noisy, uv);

  vec2 cell = floor(uv * resolution / 3.0);
  float frame = floor(time * 24.0);
  float sparkleRand = hash(cell + vec2(frame, frame * 0.37));
  float threshold = 1.0 - staticSparkle * 0.12;
  float sparkle = step(threshold, sparkleRand);
  float bright = sparkle * (0.7 + 0.3 * hash(cell + frame + 13.0));
  float flash = step(0.985, hash(cell + vec2(frame * 1.7, 0.0))) * staticSparkle;
  noisy += vec3(bright + flash) * staticSparkle;

  float scan = sin((uv.y + time * 0.3) * resolution.y * 0.8) * 0.5 + 0.5;
  noisy *= 1.0 - scanlineIntensity * (1.0 - scan);

  return mix(color, noisy, mix(0.6, 1.0, glitchIntensity));
}

vec3 comicHalftone(vec3 color, vec2 uv) {
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  vec2 grid = fract(uv * resolution / max(halftoneScale, 1.0)) - 0.5;
  float dotMask = smoothstep(0.2, 0.0, length(grid));
  float ink = smoothstep(0.55, 0.35, luma);
  vec3 inkColor = vec3(ink * dotMask);
  return mix(color, inkColor, 0.85);
}

vec3 warmLut(vec3 color) {
  color.r += warmLift * 0.12;
  color.g += warmLift * 0.04;
  color.b -= warmLift * 0.06;
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, 1.0 + warmLift * 0.15);
  color = pow(color, vec3(0.95));
  return clamp(color, 0.0, 1.0);
}

vec3 bwThresholdEffect(vec3 color) {
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  float binary = step(threshold, luma);
  return vec3(binary);
}

vec3 invertEffect(vec3 color) {
  return vec3(1.0) - color;
}

vec3 pixelateEffect(vec2 uv) {
  float blockSize = max(pixelSize, 1.0);
  vec2 snapped = (floor(uv * resolution / blockSize) + 0.5) * blockSize / resolution;
  vec2 aberration = vec2(chromaticAberration, 0.0);
  vec3 sampled = vec3(
    texture2D(tex, snapped + aberration).r,
    texture2D(tex, snapped).g,
    texture2D(tex, snapped - aberration).b
  );
  return applyGrade(sampled);
}

vec3 warpEffect(vec2 uv) {
  float amount = warpAmount * 0.025;
  float speed = max(warpSpeed, 0.0);
  float style = clamp(warpStyle, 0.0, 1.0);
  float angle = warpDirection * PI / 180.0;
  float c = cos(angle);
  float s = sin(angle);
  vec2 flowDir = vec2(c, s);
  vec2 p = uv * warpScale;

  float nx = sin(p.y * 6.0 + time * speed * 2.0)
           + sin(p.y * 13.0 - time * speed * 1.4) * 0.5
           + sin(p.x * 4.0 + time * speed * 0.8) * 0.3;
  float ny = cos(p.x * 5.0 + time * speed * 1.6)
           + cos(p.x * 11.0 - time * speed * 1.1) * 0.5
           + cos(p.y * 4.5 + time * speed * 0.9) * 0.3;

  vec2 waveOffset = vec2(nx * c - ny * s, nx * s + ny * c) * amount;

  vec2 flowCell = floor(uv * resolution / max(warpScale * 2.0, 2.0));
  float n1 = hash(flowCell + time * speed * 0.35);
  float n2 = hash(flowCell + time * speed * 0.35 + 31.0);
  vec2 noiseVec = vec2(n1, n2) * 2.0 - 1.0;
  vec2 noiseFlow = vec2(noiseVec.x * c - noiseVec.y * s, noiseVec.x * s + noiseVec.y * c) * amount * 0.6;

  vec2 drift = flowDir * sin(dot(uv, flowDir) * warpScale * 4.0 - time * speed * 2.5) * amount * 0.5;
  vec2 linearWarp = waveOffset + noiseFlow * (1.0 - style * 0.8) + drift * (1.0 - style);

  vec2 center = vec2(0.5, 0.5);
  vec2 delta = uv - center;
  float dist = length(delta);
  vec2 radial = dist > 0.001 ? delta / dist : vec2(0.0);
  float ripple = sin(dist * warpScale * 3.0 - time * speed * 2.5);
  float ripple2 = sin(dist * warpScale * 5.5 - time * speed * 3.2) * 0.35;
  float falloff = 1.0 - smoothstep(0.35, 0.85, dist);
  vec2 radialWarp = radial * (ripple + ripple2) * amount * falloff;

  vec2 offset = mix(linearWarp, radialWarp, style);
  vec2 warped = clamp(uv + offset, 0.001, 0.999);
  vec2 aberration = vec2(chromaticAberration, 0.0);
  vec3 sampled = vec3(
    texture2D(tex, warped + aberration).r,
    texture2D(tex, warped).g,
    texture2D(tex, warped - aberration).b
  );
  return applyGrade(sampled);
}

vec3 camcorderEffect(vec2 uv) {
  float band = floor(uv.y * 64.0);
  float jitter = (hash(vec2(band, floor(time * 18.0))) - 0.5) * glitchIntensity * 0.004;
  vec2 sampleUv = clamp(uv + vec2(jitter, 0.0), 0.001, 0.999);
  vec2 aberration = vec2(chromaticAberration, 0.0);
  vec3 color = vec3(
    texture2D(tex, sampleUv + aberration).r,
    texture2D(tex, sampleUv).g,
    texture2D(tex, sampleUv - aberration).b
  );
  color = applyGrade(color);

  float flicker = 1.0 + (hash(vec2(floor(time * 12.0), 0.0)) - 0.5) * grain * 0.08;
  color *= flicker;

  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, 0.88);
  color *= vec3(0.98, 1.0, 0.96);
  color = (color - 0.5) * 1.06 + 0.5;

  vec2 dist = sampleUv - 0.5;
  float vign = 1.0 - dot(dist, dist) * 2.0;
  color *= clamp(vign, 0.0, 1.0);

  float scan = sin((sampleUv.y + time * 0.08) * resolution.y * 1.5) * 0.5 + 0.5;
  color *= 1.0 - scanlineIntensity * (1.0 - scan);

  color.r *= 1.0 + chromaticAberration * dist.x * 2.0;
  color.b *= 1.0 - chromaticAberration * dist.x * 2.0;

  return filmGrain(clamp(color, 0.0, 1.0), sampleUv);
}

vec2 fisheyeUv(vec2 uv) {
  vec2 center = vec2(0.5);
  vec2 d = uv - center;
  d.x *= resolution.x / resolution.y;
  float r = length(d);
  float k = fisheyeAmount * 0.85;
  float rSrc = r * (1.0 - k * r * r);
  vec2 dir = r > 0.0001 ? d / r : vec2(0.0);
  vec2 src = dir * rSrc;
  src.x /= resolution.x / resolution.y;
  return clamp(center + src, 0.001, 0.999);
}

float lensMask(vec2 uv) {
  vec2 d = uv - vec2(0.5);
  d.x *= resolution.x / resolution.y;
  float r = length(d);
  return 1.0 - smoothstep(lensRadius - lensFeather, lensRadius, r);
}

vec3 recorderEffect(vec2 uv) {
  float mask = lensMask(uv);
  if (mask < 0.001) return vec3(0.0);

  vec2 sampleUv = fisheyeUv(uv);
  vec2 aspectDelta = (sampleUv - vec2(0.5)) * vec2(resolution.x / resolution.y, 1.0);
  float r = length(aspectDelta);
  float edgeAberr = chromaticAberration * (1.0 + r * 4.0);
  vec2 aberration = vec2(edgeAberr, 0.0);
  vec3 color = vec3(
    texture2D(tex, sampleUv + aberration).r,
    texture2D(tex, sampleUv).g,
    texture2D(tex, sampleUv - aberration).b
  );
  color = applyGrade(color);

  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, 0.80);
  color = (color - 0.5) * 1.15 + 0.47;

  color *= mask;
  return filmGrain(clamp(color, 0.0, 1.0), sampleUv);
}

void main() {
  vec2 uv = vUv;
  vec2 aberration = vec2(chromaticAberration, 0.0);
  vec3 base = vec3(
    texture2D(tex, uv + aberration).r,
    texture2D(tex, uv).g,
    texture2D(tex, uv - aberration).b
  );
  vec3 graded = applyGrade(base);
  vec3 styled = graded;

  if (preset > 0.5 && preset < 1.5) {
    styled = filmGrain(graded, uv);
  } else if (preset < 2.5) {
    styled = filmGrain(crtEffect(graded, uv), uv);
  } else if (preset < 3.5) {
    styled = glitchEffect(graded, uv);
  } else if (preset < 4.5) {
    styled = comicHalftone(graded, uv);
  } else if (preset < 5.5) {
    styled = warmLut(filmGrain(graded, uv * 0.5 + 0.25));
  } else if (preset < 6.5) {
    styled = tvStaticEffect(graded, uv);
  } else if (preset < 7.5) {
    styled = bwThresholdEffect(graded);
  } else if (preset < 8.5) {
    styled = invertEffect(graded);
  } else if (preset < 9.5) {
    styled = pixelateEffect(uv);
  } else if (preset < 10.5) {
    styled = warpEffect(uv);
  } else if (preset < 11.5) {
    styled = camcorderEffect(uv);
  } else if (preset < 12.5) {
    styled = recorderEffect(uv);
  }

  vec3 outColor = mix(base, styled, mixAmount);
  gl_FragColor = vec4(outColor, 1.0);
}
`;

function isElementVisible(el) {
  if (!el || el.hidden) return false;
  const style = el.ownerDocument?.defaultView?.getComputedStyle(el);
  if (!style || style.display === "none" || style.visibility === "hidden") return false;
  if (Number.parseFloat(style.opacity || "1") <= 0.001) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function parseObjectPositionAxis(token, fallback = 0.5) {
  const raw = String(token || "").trim().toLowerCase();
  if (!raw) return fallback;
  if (raw.endsWith("%")) {
    const n = Number.parseFloat(raw);
    return Number.isFinite(n) ? n / 100 : fallback;
  }
  if (raw === "left" || raw === "top") return 0;
  if (raw === "right" || raw === "bottom") return 1;
  if (raw === "center") return 0.5;
  return fallback;
}

function parseObjectPosition(value) {
  const parts = String(value || "50% 50%").trim().split(/\s+/);
  const x = parseObjectPositionAxis(parts[0], 0.5);
  const yToken = parts.length > 1 ? parts[1] : parts[0];
  const y = parseObjectPositionAxis(yToken, 0.5);
  return { x, y };
}

function getMediaSourceSize(node) {
  if (node instanceof HTMLImageElement) {
    return { w: node.naturalWidth, h: node.naturalHeight };
  }
  if (node instanceof HTMLVideoElement) {
    return { w: node.videoWidth, h: node.videoHeight };
  }
  if (node instanceof HTMLCanvasElement) {
    return { w: node.width, h: node.height };
  }
  return { w: 0, h: 0 };
}

function isMediaReady(node) {
  if (node instanceof HTMLImageElement) {
    return node.complete && node.naturalWidth > 0;
  }
  if (node instanceof HTMLVideoElement) {
    return node.readyState >= 2 && node.videoWidth > 0;
  }
  if (node instanceof HTMLCanvasElement) {
    return node.width > 0 && node.height > 0;
  }
  return false;
}

function drawMediaElement(ctx, node, dx, dy, dw, dh) {
  if (!isMediaReady(node)) return false;

  const { w: sw, h: sh } = getMediaSourceSize(node);
  if (!sw || !sh || dw <= 0 || dh <= 0) return false;

  const view = node.ownerDocument?.defaultView;
  const style = view ? view.getComputedStyle(node) : null;
  const fit = String(style?.objectFit || "fill").trim().toLowerCase();
  const position = parseObjectPosition(style?.objectPosition || "50% 50%");

  try {
    if (fit === "cover") {
      const ir = sw / sh;
      const dr = dw / dh;
      let sx = 0;
      let sy = 0;
      let sWidth = sw;
      let sHeight = sh;
      if (ir > dr) {
        sHeight = sh;
        sWidth = sh * dr;
        sx = (sw - sWidth) * position.x;
      } else {
        sWidth = sw;
        sHeight = sw / dr;
        sy = (sh - sHeight) * position.y;
      }
      ctx.drawImage(node, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
      return true;
    }

    if (fit === "contain") {
      const scale = Math.min(dw / sw, dh / sh);
      const rw = sw * scale;
      const rh = sh * scale;
      const x = dx + (dw - rw) * position.x;
      const y = dy + (dh - rh) * position.y;
      ctx.drawImage(node, 0, 0, sw, sh, x, y, rw, rh);
      return true;
    }

    if (fit === "none") {
      const x = dx + (dw - sw) * position.x;
      const y = dy + (dh - sh) * position.y;
      ctx.drawImage(node, 0, 0, sw, sh, x, y, sw, sh);
      return true;
    }

    if (fit === "scale-down") {
      if (sw <= dw && sh <= dh) {
        const x = dx + (dw - sw) * position.x;
        const y = dy + (dh - sh) * position.y;
        ctx.drawImage(node, 0, 0, sw, sh, x, y, sw, sh);
        return true;
      }
      const scale = Math.min(dw / sw, dh / sh);
      const rw = sw * scale;
      const rh = sh * scale;
      const x = dx + (dw - rw) * position.x;
      const y = dy + (dh - rh) * position.y;
      ctx.drawImage(node, 0, 0, sw, sh, x, y, rw, rh);
      return true;
    }

    ctx.drawImage(node, dx, dy, dw, dh);
    return true;
  } catch {
    try {
      ctx.drawImage(node, dx, dy, dw, dh);
      return true;
    } catch {
      return false;
    }
  }
}

function layoutToBufferRect(rootEl, nodeRect, bufW, bufH) {
  const layoutW = rootEl.clientWidth || bufW;
  const layoutH = rootEl.clientHeight || bufH;
  if (layoutW <= 0 || layoutH <= 0) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }

  const rootRect = rootEl.getBoundingClientRect();
  const viewW = rootRect.width || layoutW;
  const viewH = rootRect.height || layoutH;
  const scaleX = layoutW / viewW;
  const scaleY = layoutH / viewH;

  const relLeft = (nodeRect.left - rootRect.left) * scaleX;
  const relTop = (nodeRect.top - rootRect.top) * scaleY;
  const relW = nodeRect.width * scaleX;
  const relH = nodeRect.height * scaleY;

  return {
    x: (relLeft / layoutW) * bufW,
    y: (relTop / layoutH) * bufH,
    w: (relW / layoutW) * bufW,
    h: (relH / layoutH) * bufH,
  };
}

function readZIndex(node) {
  const view = node?.ownerDocument?.defaultView;
  const style = view ? view.getComputedStyle(node) : null;
  const z = Number.parseInt(style?.zIndex ?? "", 10);
  return Number.isFinite(z) ? z : 0;
}

function collectForegroundLayers(sceneStack) {
  if (!sceneStack) return [];

  const selectors = ["#sprite-layer", "#image-layer", "#scene-banner"];
  const layers = [];

  for (const selector of selectors) {
    const container = sceneStack.querySelector(selector);
    if (!container) continue;
    container.querySelectorAll("img, canvas, video").forEach((node) => {
      if (!isElementVisible(node)) return;
      layers.push({
        node,
        rect: node.getBoundingClientRect(),
        z: readZIndex(node),
        order: layers.length,
      });
    });
  }

  layers.sort((a, b) => (a.z - b.z) || (a.order - b.order));
  return layers;
}

function compositeForegroundLayers(rootEl, layers, ctx, width, height) {
  ctx.clearRect(0, 0, width, height);

  let drewMedia = false;
  for (const layer of layers) {
    const mapped = layoutToBufferRect(rootEl, layer.rect, width, height);
    if (mapped.w <= 0 || mapped.h <= 0) continue;
    if (drawMediaElement(ctx, layer.node, mapped.x, mapped.y, mapped.w, mapped.h)) {
      drewMedia = true;
    }
  }
  return drewMedia;
}

function hasLoadingForeground(sceneStack) {
  return collectForegroundLayers(sceneStack).some(
    (layer) => layer.node instanceof HTMLImageElement && !isMediaReady(layer.node),
  );
}

function collectSceneLayers(sceneStack) {
  if (!sceneStack) return [];

  const layers = [];
  sceneStack.querySelectorAll("img, canvas, video").forEach((node) => {
    if (!isElementVisible(node)) return;
    layers.push({
      node,
      rect: node.getBoundingClientRect(),
      z: readZIndex(node),
      order: layers.length,
    });
  });

  layers.sort((a, b) => (a.z - b.z) || (a.order - b.order));
  return layers;
}

function compositeLayers(rootEl, layers, ctx, width, height) {
  ctx.clearRect(0, 0, width, height);

  let drewMedia = false;
  for (const layer of layers) {
    const mapped = layoutToBufferRect(rootEl, layer.rect, width, height);
    if (mapped.w <= 0 || mapped.h <= 0) continue;
    if (drawMediaElement(ctx, layer.node, mapped.x, mapped.y, mapped.w, mapped.h)) {
      drewMedia = true;
    }
  }
  return drewMedia;
}

function bindCaptureRetries(root, onRetry) {
  if (!root || typeof onRetry !== "function") return;
  root.querySelectorAll("img").forEach((img) => {
    if (img.complete && img.naturalWidth > 0) return;
    img.addEventListener("load", onRetry, { once: true });
    img.addEventListener("error", onRetry, { once: true });
  });
}

function syncCanvasLayout(targetCanvas, w, h, parent) {
  targetCanvas.style.position = "absolute";
  targetCanvas.style.pointerEvents = "none";
  targetCanvas.style.zIndex = "15";
  const pw = parent?.clientWidth || w;
  const ph = parent?.clientHeight || h;
  const aspectMatch = Math.abs(pw / ph - w / h) < 0.01;
  if (aspectMatch) {
    targetCanvas.style.left = "0";
    targetCanvas.style.top = "0";
    targetCanvas.style.width = `${w}px`;
    targetCanvas.style.height = `${h}px`;
    targetCanvas.style.transform = "";
    return;
  }
  const coverScale = Math.max(pw / w, ph / h);
  targetCanvas.style.left = "50%";
  targetCanvas.style.top = "50%";
  targetCanvas.style.width = `${w * coverScale}px`;
  targetCanvas.style.height = `${h * coverScale}px`;
  targetCanvas.style.transform = "translate(-50%, -50%)";
}

function presetToShaderId(preset) {
  const map = {
    none: 0,
    film_grain: 1,
    crt: 2,
    glitch: 3,
    comic_halftone: 4,
    lut_warm: 5,
    tv_static: 6,
    bw_threshold: 7,
    invert: 8,
    pixelate: 9,
    warp: 10,
    camcorder: 11,
    recorder: 12,
  };
  return map[preset] ?? 0;
}

function needsAnimation(preset) {
  return preset === "crt" || preset === "glitch" || preset === "film_grain" || preset === "tv_static" || preset === "warp" || preset === "camcorder";
}

function create(options = {}) {
  const width = options.width || 1920;
  const height = options.height || 1080;
  const rootWindow = options.window || null;

  let canvas = options.canvas || null;
  let regl = null;
  let draw = null;
  let texture = null;
  let captureCanvas = null;
  let captureCtx = null;
  let raf = null;
  let running = false;
  let sceneStack = null;
  let currentState = null;
  let captureParent = null;
  let displayed = false;
  let captureDoc = null;

  function getSceneWindow() {
    return sceneStack?.ownerDocument?.defaultView
      || canvas?.ownerDocument?.defaultView
      || rootWindow
      || (typeof window !== "undefined" ? window : null);
  }

  function getSceneDocument() {
    return sceneStack?.ownerDocument || canvas?.ownerDocument || getSceneWindow()?.document || document;
  }

  function requestFrame(cb) {
    const win = getSceneWindow();
    if (win?.requestAnimationFrame) return win.requestAnimationFrame(cb);
    return requestAnimationFrame(cb);
  }

  function cancelFrame(id) {
    const win = getSceneWindow();
    if (win?.cancelAnimationFrame) return win.cancelAnimationFrame(id);
    return cancelAnimationFrame(id);
  }

  function ensureCaptureCanvas() {
    const doc = getSceneDocument();
    if (!captureCanvas || captureDoc !== doc) {
      captureCanvas = doc.createElement("canvas");
      captureCanvas.width = width;
      captureCanvas.height = height;
      captureCtx = captureCanvas.getContext("2d", { alpha: false });
      captureDoc = doc;
    }
    return captureCtx;
  }

  function ensureGl() {
    if (regl) return true;
    if (!canvas) return false;
    try {
      regl = createREGL({
        canvas,
        attributes: {
          alpha: false,
          antialias: false,
          preserveDrawingBuffer: true,
        },
        pixelRatio: 1,
      });
    } catch {
      return false;
    }

    const positions = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];

    draw = regl({
      vert: VERT,
      frag: FRAG,
      attributes: { position: positions },
      uniforms: {
        tex: regl.prop("tex"),
        resolution: regl.prop("resolution"),
        time: regl.prop("time"),
        preset: regl.prop("preset"),
        mixAmount: regl.prop("mixAmount"),
        brightness: regl.prop("brightness"),
        contrast: regl.prop("contrast"),
        saturate: regl.prop("saturate"),
        hueRotate: regl.prop("hueRotate"),
        sepia: regl.prop("sepia"),
        grayscale: regl.prop("grayscale"),
        grain: regl.prop("grain"),
        chromaticAberration: regl.prop("chromaticAberration"),
        scanlineIntensity: regl.prop("scanlineIntensity"),
        glitchIntensity: regl.prop("glitchIntensity"),
        staticSparkle: regl.prop("staticSparkle"),
        threshold: regl.prop("threshold"),
        pixelSize: regl.prop("pixelSize"),
        warpAmount: regl.prop("warpAmount"),
        warpSpeed: regl.prop("warpSpeed"),
        warpScale: regl.prop("warpScale"),
        warpDirection: regl.prop("warpDirection"),
        warpStyle: regl.prop("warpStyle"),
        halftoneScale: regl.prop("halftoneScale"),
        warmLift: regl.prop("warmLift"),
        fisheyeAmount: regl.prop("fisheyeAmount"),
        lensRadius: regl.prop("lensRadius"),
        lensFeather: regl.prop("lensFeather"),
      },
      count: 4,
      primitive: "triangle strip",
      depth: { enable: false },
    });

    texture = regl.texture({
      width,
      height,
      mag: "linear",
      min: "linear",
    });
    return true;
  }

  function ensureCanvas(parent, id = "postfx-layer") {
    if (!parent) return null;
    if (canvas?.isConnected && canvas.parentElement === parent) {
      syncCanvasLayout(canvas, width, height, parent);
      return canvas;
    }
    let existing = parent.querySelector(`#${id}`);
    if (existing) {
      canvas = existing;
      syncCanvasLayout(canvas, width, height, parent);
      regl = null;
      draw = null;
      texture = null;
      return canvas;
    }
    const doc = parent.ownerDocument;
    canvas = doc.createElement("canvas");
    canvas.id = id;
    canvas.className = "postfx-layer";
    canvas.width = width;
    canvas.height = height;
    canvas.hidden = true;
    syncCanvasLayout(canvas, width, height, parent);
    const gradeOverlay = parent.querySelector("#scene-grade-overlay");
    if (gradeOverlay) parent.insertBefore(canvas, gradeOverlay);
    else parent.appendChild(canvas);
    regl = null;
    draw = null;
    texture = null;
    return canvas;
  }

  function setDisplayed(next) {
    displayed = !!next;
    if (canvas) canvas.hidden = !displayed;
  }

  function hide() {
    stop();
    setDisplayed(false);
    sceneStack = null;
    captureParent = null;
    currentState = null;
  }

  function stop() {
    running = false;
    if (raf != null) {
      cancelFrame(raf);
      raf = null;
    }
  }

  function buildUniforms(state, timeSec) {
    const core = state.core;
    const mixed = core.mixPostfxParams(state.postfx.params, state.intensity);
    const grade = state.gradeEnabled
      ? core.mixGradeParams(state.gradeParams, state.intensity)
      : core.NEUTRAL_GRADE_PARAMS;

    return {
      tex: texture,
      resolution: [width, height],
      time: timeSec,
      preset: presetToShaderId(state.postfx.preset),
      mixAmount: mixed.mix,
      brightness: grade.brightness,
      contrast: grade.contrast,
      saturate: grade.saturate,
      hueRotate: grade.hueRotate,
      sepia: grade.sepia,
      grayscale: grade.grayscale,
      grain: mixed.grain,
      chromaticAberration: mixed.chromaticAberration,
      scanlineIntensity: mixed.scanlineIntensity,
      glitchIntensity: mixed.glitchIntensity,
      staticSparkle: mixed.staticSparkle,
      threshold: mixed.threshold,
      pixelSize: mixed.pixelSize,
      warpAmount: mixed.warpAmount,
      warpSpeed: mixed.warpSpeed,
      warpScale: mixed.warpScale,
      warpDirection: mixed.warpDirection,
      warpStyle: mixed.warpStyle,
      halftoneScale: mixed.halftoneScale,
      warmLift: mixed.warmLift,
      fisheyeAmount: mixed.fisheyeAmount,
      lensRadius: mixed.lensRadius,
      lensFeather: mixed.lensFeather,
    };
  }

  function renderOnce(timeSec) {
    if (!sceneStack || !currentState) {
      setDisplayed(false);
      return { captured: false, continueRaf: false };
    }
    const ctx = ensureCaptureCanvas();
    if (!ctx || !ensureGl()) {
      setDisplayed(false);
      return { captured: false, continueRaf: false };
    }

    const layers = collectSceneLayers(sceneStack);
    const captured = compositeLayers(sceneStack, layers, ctx, width, height);
    if (!captured) {
      setDisplayed(false);
      return { captured: false, continueRaf: false };
    }
    texture({ data: captureCanvas });

    syncCanvasLayout(canvas, width, height, captureParent || sceneStack.parentElement);
    setDisplayed(true);
    draw(buildUniforms(currentState, timeSec));
    return { captured, continueRaf: false };
  }

  function tick(now) {
    if (!running) return;
    const { captured, continueRaf } = renderOnce(now / 1000);
    const animate = currentState ? needsAnimation(currentState.postfx.preset) : false;
    if (captured && !animate && !continueRaf) {
      stop();
      return;
    }
    raf = requestFrame(tick);
  }

  function scheduleRetry() {
    if (!sceneStack || !currentState) return;
    if (!running) {
      running = true;
      raf = requestFrame(tick);
    }
  }

  function apply(nextSceneStack, postfxModule, intensity, coreApi, gradeModule) {
    sceneStack = nextSceneStack;
    const postfx = coreApi.normalizePostfxModule(postfxModule);
    const mix = coreApi.mixPostfxParams(postfx.params, intensity);
    const active = postfx.enabled && postfx.preset !== "none" && mix.mix > 1e-4;

    if (!active || !sceneStack) {
      hide();
      return false;
    }

    captureParent = sceneStack.parentElement;
    if (!ensureCanvas(captureParent) || !ensureGl()) {
      hide();
      return false;
    }

    currentState = {
      core: coreApi,
      postfx,
      intensity,
      gradeEnabled: !!gradeModule?.enabled,
      gradeParams: gradeModule?.params || coreApi.NEUTRAL_GRADE_PARAMS,
    };

    bindCaptureRetries(sceneStack, scheduleRetry);
    renderOnce(performance.now() / 1000);

    if (!running) {
      running = true;
      raf = requestFrame(tick);
    }

    return displayed;
  }

  function isDisplayed() {
    return displayed;
  }

  function destroy() {
    hide();
    if (regl) {
      regl.destroy();
      regl = null;
    }
    draw = null;
    texture = null;
    canvas = null;
    captureCanvas = null;
    captureCtx = null;
    captureDoc = null;
  }

  function resize() {
    if (canvas) {
      canvas.width = width;
      canvas.height = height;
    }
    if (captureCanvas) {
      captureCanvas.width = width;
      captureCanvas.height = height;
    }
    if (texture) {
      texture.resize(width, height);
    }
    if (captureParent && canvas) {
      syncCanvasLayout(canvas, width, height, captureParent);
    }
  }

  return {
    ensureCanvas,
    apply,
    hide,
    stop,
    destroy,
    resize,
    isDisplayed,
    collectSceneLayers,
    compositeLayers,
    collectForegroundLayers,
    compositeForegroundLayers,
  };
}

export {
  create,
  collectSceneLayers,
  compositeLayers,
  collectForegroundLayers,
  compositeForegroundLayers,
  layoutToBufferRect,
};
