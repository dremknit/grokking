import { VERT, FRAG } from "./shaders";
import { cyclicB, STAGE, type RGB } from "../../core/palette";

export interface HeroData { p: number; T: number; pred: Uint8Array; pc: Uint8Array; mask: Uint8Array }
export interface HeroFrame { i0: number; i1: number; t: number; time: number; shimmer: number; cellPx: number; mesh: number }
export interface HeroRenderer { kind: "webgl2" | "canvas2d"; draw(f: HeroFrame, w: number, h: number): void }

const stageRgb = [1, 3, 5].map(i => parseInt(STAGE.slice(i, i + 2), 16)) as RGB;
const hash = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

export function cyclicTable(p: number): RGB[] { return Array.from({ length: p }, (_, i) => cyclicB(i / p)); }

export function createWebGL(canvas: HTMLCanvasElement, d: HeroData): HeroRenderer | null {
  const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a_pos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const tex = (unit: number, target: number, upload: () => void) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t);
    upload();
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, k, gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const { p, T } = d;
  tex(0, gl.TEXTURE_2D_ARRAY, () => gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, p, p, T, 0, gl.RED, gl.UNSIGNED_BYTE, d.pred));
  tex(1, gl.TEXTURE_2D_ARRAY, () => gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, p, p, T, 0, gl.RED, gl.UNSIGNED_BYTE, d.pc));
  tex(2, gl.TEXTURE_2D, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, p, p, 0, gl.RED, gl.UNSIGNED_BYTE, d.mask));
  const cyc = new Uint8Array(p * 4); cyclicTable(p).forEach((c, i) => cyc.set([...c, 255], i * 4));
  tex(3, gl.TEXTURE_2D, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, p, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, cyc));
  const u = (n: string) => gl.getUniformLocation(prog, n);
  gl.uniform1i(u("u_pred"), 0); gl.uniform1i(u("u_pc"), 1); gl.uniform1i(u("u_mask"), 2); gl.uniform1i(u("u_cyc"), 3);
  gl.uniform1i(u("u_p"), p); gl.uniform3f(u("u_stage"), stageRgb[0] / 255, stageRgb[1] / 255, stageRgb[2] / 255);
  const U = { i0: u("u_i0"), i1: u("u_i1"), t: u("u_t"), time: u("u_time"), sh: u("u_shimmer"), cell: u("u_cellPx"), size: u("u_size"), mesh: u("u_mesh") };
  return {
    kind: "webgl2",
    draw(f, w, h) {
      gl.viewport(0, 0, w, h);
      gl.uniform1i(U.i0, f.i0); gl.uniform1i(U.i1, f.i1); gl.uniform1f(U.t, f.t);
      gl.uniform1f(U.time, f.time); gl.uniform1f(U.sh, f.shimmer); gl.uniform1f(U.cell, f.cellPx); gl.uniform1f(U.mesh, f.mesh); gl.uniform2f(U.size, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

/** Same encoding on Canvas2D (no inset, no shimmer): used when WebGL2 is unavailable. */
export function createCanvas2D(canvas: HTMLCanvasElement, d: HeroData): HeroRenderer {
  const ctx = canvas.getContext("2d")!;
  const { p } = d, n = p * p;
  const off = document.createElement("canvas"); off.width = p; off.height = p;
  const octx = off.getContext("2d")!, img = octx.createImageData(p, p);
  const cyc = cyclicTable(p);
  const hs = Float32Array.from({ length: n }, (_, i) => hash(i % p, Math.floor(i / p)));
  return {
    kind: "canvas2d",
    draw(f, w, h) {
      const b0 = f.i0 * n, b1 = f.i1 * n;
      for (let i = 0; i < n; i++) {
        const pc = (d.pc[b0 + i] + (d.pc[b1 + i] - d.pc[b0 + i]) * f.t) / 255;
        const hh = hs[i] * 0.85, wv = Math.min(1, Math.max(0, (f.t - hh) / 0.15));
        const c0 = cyc[d.pred[b0 + i]], c1 = cyc[d.pred[b1 + i]];
        const lit = Math.min(1, 0.2 + 0.8 * Math.pow(pc, 0.6));
        for (let k = 0; k < 3; k++) {
          const c = c0[k] + (c1[k] - c0[k]) * wv;
          img.data[i * 4 + k] = stageRgb[k] + (c - stageRgb[k]) * lit;
        }
        img.data[i * 4 + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, w, h);
    },
  };
}
