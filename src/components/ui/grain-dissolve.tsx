'use client';

import { useEffect, useRef } from 'react';

/*
 * Grain Dissolve: a photo printed in fine grains, like a stipple, each grain a WebGL point. The grains gather out
 * of a dust cloud on arrival, blow away from the pointer in a swirl and drift back home on soft springs, and a
 * press sends a shockwave through the print. The physics runs on the CPU in typed arrays and stops when settled.
 */

type Props = {
  /** The photo. A bright subject on a dark ground reads best. */
  src: string;
  /** What the photo shows, for screen readers. */
  alt: string;
  /** Grain colour in mono; ignored in photo mode. */
  color?: string;
  /** mono prints the photo's light in one colour; photo keeps its own colours. */
  mode?: 'mono' | 'photo';
  /** How densely the grains are packed, 0.5 to 2. */
  density?: number;
  /** How hard the pointer blows the grains, 0 to 2. */
  force?: number;
  /**
   * The point of the photo to keep in the middle of the box, as fractions of its width and height ([0.5, 0.5] is
   * the centre).
   */
  focus?: [number, number];
  className?: string;
};

const VS = `#version 300 es
in vec2 aPos;
in vec4 aCol;
in float aSize;
in float aDelay;
uniform vec2 uRes;
uniform float uTime;
uniform float uDpr;
out vec4 vCol;
void main() {
  vec2 p = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  gl_PointSize = aSize * uDpr;
  vCol = vec4(aCol.rgb, aCol.a * smoothstep(aDelay, aDelay + 0.6, uTime));
}`;

const FS = `#version 300 es
precision mediump float;
in vec4 vCol;
out vec4 outColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  outColor = vec4(vCol.rgb, vCol.a * smoothstep(0.5, 0.15, d));
}`;

const hex = (c: string) => {
  const h = c.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function GrainDissolve({
  src,
  alt,
  color = '#f3efe8',
  mode = 'mono',
  density = 1,
  force = 1,
  focus = [0.5, 0.5],
  className = '',
}: Props) {
  const [fx, fy] = focus;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLImageElement>(null);
  const settings = useRef({ force });

  useEffect(() => {
    settings.current = { force };
  }, [force]);

  useEffect(() => {
    const el = box.current!;
    const cv = canvas.current!;
    const gl = cv.getContext('webgl2', { premultipliedAlpha: false, antialias: false });
    if (!gl) {
      if (fallback.current) fallback.current.style.opacity = '1';
      return;
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const shader = (type: number, code: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const loc = (n: string) => gl.getAttribLocation(prog, n);
    const uRes = gl.getUniformLocation(prog, 'uRes'),
      uTime = gl.getUniformLocation(prog, 'uTime'),
      uDpr = gl.getUniformLocation(prog, 'uDpr');
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const posBuf = gl.createBuffer(),
      colBuf = gl.createBuffer(),
      sizeBuf = gl.createBuffer(),
      delayBuf = gl.createBuffer();
    const attach = (buf: WebGLBuffer | null, name: string, size: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc(name));
      gl.vertexAttribPointer(loc(name), size, gl.FLOAT, false, 0, 0);
    };
    attach(posBuf, 'aPos', 2);
    attach(colBuf, 'aCol', 4);
    attach(sizeBuf, 'aSize', 1);
    attach(delayBuf, 'aDelay', 1);
    gl.enable(gl.BLEND);
    if (mode === 'mono') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    let w = 0,
      h = 0,
      dpr = 1,
      n = 0;
    let pos = new Float32Array(0),
      vel = new Float32Array(0),
      home = new Float32Array(0),
      delay = new Float32Array(0);
    let img: HTMLImageElement | null = null;
    const pointer = { x: -1e4, y: -1e4, px: -1e4, py: -1e4, speed: 0, last: 0, inside: false };
    let t0 = 0,
      time = 0,
      visible = false,
      running = false,
      started = false,
      raf = 0,
      last = 0;

    const build = () => {
      if (!img || !img.naturalWidth) return;
      const rect = el.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      if (!w || !h) return;
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      gl.viewport(0, 0, cv.width, cv.height);

      let data: Uint8ClampedArray;
      const c = document.createElement('canvas');
      c.width = Math.ceil(w);
      c.height = Math.ceil(h);
      try {
        const g = c.getContext('2d', { willReadFrequently: true })!;
        const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        g.drawImage(
          img,
          w / 2 - img.naturalWidth * s * fx,
          h / 2 - img.naturalHeight * s * fy,
          img.naturalWidth * s,
          img.naturalHeight * s
        );
        data = g.getImageData(0, 0, c.width, c.height).data;
      } catch {
        if (fallback.current) fallback.current.style.opacity = '1';
        return;
      }

      const hist = new Uint32Array(256);
      for (let k = 0; k < data.length; k += 16) {
        hist[Math.round(0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2])]++;
      }
      const total = hist.reduce((a, b) => a + b, 0);
      let lo = 0,
        hi = 255,
        acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc < total * 0.04) lo = v;
        if (acc < total * 0.985) hi = v;
      }
      const span = Math.max(24, hi - lo);

      const areaScale = w * h > 0 ? Math.sqrt((w * h) / (380 * 500)) : 1;
      const effectiveDensity = Math.min(density, areaScale > 1.2 ? density * 0.75 : density);
      const gap = Math.max(2.2, 2.3 / Math.sqrt(Math.max(0.3, effectiveDensity)));
      const ink = hex(color);
      const P: number[] = [],
        C: number[] = [],
        S: number[] = [],
        D: number[] = [];
      for (let y = gap / 2; y < h; y += gap) {
        for (let x = gap / 2; x < w; x += gap) {
          const jx = Math.min(c.width - 1, Math.max(0, x + (Math.random() - 0.5) * gap)),
            jy = Math.min(c.height - 1, Math.max(0, y + (Math.random() - 0.5) * gap));
          const k = (Math.floor(jy) * c.width + Math.floor(jx)) * 4;
          const r = data[k] / 255,
            gg = data[k + 1] / 255,
            b = data[k + 2] / 255;
          const lum = Math.min(
            1,
            Math.max(0, ((0.2126 * r + 0.7152 * gg + 0.0722 * b) * 255 - lo) / span)
          );
          if (Math.random() > Math.pow(lum, 1.15) * 0.97 + 0.015) continue;
          P.push(jx, jy);
          if (mode === 'mono') C.push(ink[0], ink[1], ink[2], 0.4 + 0.6 * lum);
          else C.push(r, gg, b, 0.9);
          S.push(1.2 + lum * 1.3 + Math.random() * 0.7);
          D.push((jx / w) * 0.9 + Math.random() * 0.45);
        }
      }
      n = P.length / 2;
      home = new Float32Array(P);
      delay = new Float32Array(D);
      vel = new Float32Array(n * 2);
      pos = new Float32Array(P);
      if (!reduced && !started) {
        for (let i = 0; i < n; i++) {
          pos[i * 2] -= w * (0.12 + Math.random() * 0.4);
          pos[i * 2 + 1] += (Math.random() - 0.5) * h * 0.22;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(C), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, sizeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, delayBuf);
      gl.bufferData(gl.ARRAY_BUFFER, reduced || started ? new Float32Array(n) : delay, gl.STATIC_DRAW);
      draw();
    };

    const draw = () => {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, w, h);
      gl.uniform1f(uTime, reduced ? 99 : time);
      gl.uniform1f(uDpr, dpr);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.POINTS, 0, n);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      time = (now - t0) / 1000;
      const rect = el.getBoundingClientRect();
      const mx = pointer.x - rect.left,
        my = pointer.y - rect.top;
      pointer.speed *= Math.exp(-dt * 5);
      const R = Math.min(w, h) * 0.14 * (1 + Math.min(1, pointer.speed / 2500));
      const R2 = R * R;
      const push = 5200 * settings.current.force * (0.4 + Math.min(1.6, pointer.speed / 1200));
      const k = 16,
        c = 6.2;
      let energy = 0;
      for (let i = 0; i < n; i++) {
        if (time < delay[i] && !reduced) continue;
        const ix = i * 2,
          iy = ix + 1;
        let ax = (home[ix] - pos[ix]) * k - vel[ix] * c;
        let ay = (home[iy] - pos[iy]) * k - vel[iy] * c;
        if (pointer.inside) {
          const dx = pos[ix] - mx,
            dy = pos[iy] - my;
          const d2 = dx * dx + dy * dy;
          if (d2 < R2 && d2 > 0.01) {
            const d = Math.sqrt(d2),
              f = push * (1 - d / R) * (1 - d / R);
            ax += (dx / d) * f - (dy / d) * f * 0.55;
            ay += (dy / d) * f + (dx / d) * f * 0.55;
          }
        }
        const off = Math.abs(home[ix] - pos[ix]) + Math.abs(home[iy] - pos[iy]);
        if (off > 2) {
          ax += (Math.random() - 0.5) * Math.min(600, off * 9);
          ay += (Math.random() - 0.5) * Math.min(600, off * 9);
        }
        vel[ix] += ax * dt;
        vel[iy] += ay * dt;
        pos[ix] += vel[ix] * dt;
        pos[iy] += vel[iy] * dt;
        energy = Math.max(energy, Math.abs(vel[ix]) + Math.abs(vel[iy]), off * 4);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
      draw();
      const arriving = time < 2.2;
      if (visible && (energy > 1.2 || arriving || now - pointer.last < 150)) raf = requestAnimationFrame(frame);
      else running = false;
    };

    const wake = () => {
      if (running || !visible || !n || reduced) return;
      if (started && time >= 2.2 && settings.current.force <= 0) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const d = Math.hypot(e.clientX - pointer.px, e.clientY - pointer.py);
      pointer.speed = Math.max(pointer.speed * 0.7, (d / Math.max(8, now - pointer.last)) * 1000);
      pointer.x = pointer.px = e.clientX;
      pointer.y = pointer.py = e.clientY;
      pointer.last = now;
      const r = el.getBoundingClientRect();
      pointer.inside = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
      if (pointer.inside && settings.current.force > 0) wake();
    };

    const onDown = (e: PointerEvent) => {
      if (reduced || settings.current.force <= 0) return;
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left,
        my = e.clientY - r.top;
      if (mx < 0 || my < 0 || mx > w || my > h) return;
      const reach = Math.min(w, h) * 0.45;
      for (let i = 0; i < n; i++) {
        const dx = pos[i * 2] - mx,
          dy = pos[i * 2 + 1] - my;
        const d = Math.hypot(dx, dy);
        if (d > reach || d < 0.1) continue;
        const f = 900 * (1 - d / reach) * (0.6 + Math.random() * 0.8);
        vel[i * 2] += (dx / d) * f;
        vel[i * 2 + 1] += (dy / d) * f;
      }
      pointer.last = performance.now();
      wake();
    };

    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget || e.pointerType !== 'mouse') pointer.inside = false;
    };

    const io = new IntersectionObserver(
      ([en]) => {
        visible = en.isIntersecting;
        if (visible && !started && n) {
          started = true;
          t0 = performance.now();
        }
        if (visible) wake();
        else {
          cancelAnimationFrame(raf);
          running = false;
        }
      },
      { threshold: 0.15 }
    );
    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const was = started;
        build();
        if (was) {
          gl.bindBuffer(gl.ARRAY_BUFFER, delayBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(n), gl.STATIC_DRAW);
          draw();
        }
      }, 120);
    });

    img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      build();
      io.observe(el);
      ro.observe(el);
    };
    img.onerror = () => {
      if (fallback.current) fallback.current.style.opacity = '1';
    };
    img.src = src;

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('pointerout', onOut);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerout', onOut);
      if (img) img.onload = null;
      gl.deleteProgram(prog);
      [posBuf, colBuf, sizeBuf, delayBuf].forEach((b) => gl.deleteBuffer(b));
    };
  }, [src, color, mode, density, fx, fy]);

  return (
    <div ref={box} role="img" aria-label={alt} className={`relative size-full overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={fallback}
        src={src}
        alt=""
        className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-500"
        style={{ objectPosition: `${fx * 100}% ${fy * 100}%` }}
      />
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </div>
  );
}

export default GrainDissolve;
