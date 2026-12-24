import { copyFrag, downFrag, glassFrag, glassVert, laneFrag, laneVert, quadVert, shadowFrag, SIGMA, upFrag } from './shaders';

/** 0..1 display values */
export type RGB = [number, number, number];

/** Side of an app icon as the rows keep it, in px, and the most icons they keep. */
export const ICON = 192;
export const MOST_ICONS = 128;

export interface Strip {
  /** null once it was let go */
  tex: WebGLTexture | null;
  /** where each app icon starts along the text and which one it is; width, top and height are the same for all */
  icons: { at: Float32Array; box: [number, number, number] } | null;
  /** width / height of one repeat */
  aspect: number;
  /** where the middle of the first phrase is, 0..1 */
  mid: number;
  /** from where to where each phrase goes, 0..1 */
  spans: [number, number][];
  /** what it was drawn for */
  key: string;
  bytes: number;
  used: number;
}

export interface Face {
  strip: Strip;
  bg: RGB;
  fg: RGB;
  /** strength and brightness of the app icons */
  tone: [number, number];
  /** shown a single time instead of repeating */
  once: boolean;
  /** how far the text has run, in lane heights */
  shift: number;
  /** u (px) of the first phrase at shift 0; it stays put when the lane grows */
  anchor: number;
}

/** Everything the lane shader needs for one lane in one frame. */
export interface LaneDraw {
  v: number;
  height: number;
  angle: number;
  a: Face;
  b: Face | null;
  /** 0..1, how far face b has rolled in, or faded in */
  roll: number;
  fade: boolean;
  shade: number;
}

export interface GlassShape {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  /** 2 = round, higher = continuous corner */
  corner: number;
}

/** What one piece of glass does with light. Lengths are css px. */
export interface Lens {
  /** the whole face: 1 / magnify, bulge, where it bends, twist */
  warp: [number, number, number, number];
  /** height, frequency, time */
  wave: [number, number, number];
  /** a small lens under the pointer: x, y, radius, depth */
  touch: [number, number, number, number];
  /** width, bend, shape, reflection */
  edge: [number, number, number, number];
  /** middle, edge, width of the sharper edge */
  blur: [number, number, number];
  /** contrast, tint */
  body: [number, number];
  /** how tight the light is, and its strength on the far side */
  light: [number, number];
  /** strength, width, gloss, dark inner edge */
  rim: [number, number, number, number];
  /** how far the colours of the light part, their strength, the light spot and its size */
  prism: [number, number, number, number];
  /** drop, softness, strength, contact strength */
  shadow: [number, number, number, number];
}

export interface GlassDraw extends Lens {
  shapes: GlassShape[];
  merge: number;
  alpha: number;
  glow: { x: number; y: number; r: number; k: number };
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

/**
 * Blurred copies of the rows, each about twice as soft as the one before. Every one
 * starts from a level of the blur chain and is smoothed on its way back up.
 */
const SOFT = [
  [0, 0],
  [1, 0],
  [2, 0],
  [3, 1],
  [4, 2],
  [5, 3],
] as const;
const LEVELS = 6;

type Program = { id: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };

/**
 * Draws one frame in three steps: lanes into a texture, a blur chain of that
 * texture (only as soft as it is needed, only around the glass), then lanes plus glass on screen.
 */
export class Stage {
  canvas!: HTMLCanvasElement;
  gl!: WebGL2RenderingContext;
  width = 1;
  height = 1;
  scale = 1;
  /** The browser took the graphics away. It does that when the computer sleeps, when the memory gets short, or when too many pages want them. */
  lost = false;
  /** when that was, by performance.now() */
  lostAt = 0;
  onRestore: (() => void) | null = null;

  /** The texts that the present graphics hold. After a loss there are none. */
  private held = new WeakSet<WebGLTexture>();
  private lane!: Program;
  private copy!: Program;
  private down!: Program;
  private up!: Program;
  private glass!: Program;
  private shadow!: Program;
  private quad!: WebGLBuffer;
  private vao!: WebGLVertexArrayObject;
  private icons: WebGLTexture | null = null;
  private room = 0;
  /** contrast of the app icons, 1 is as they are */
  punch = 1;
  private scene: Target | null = null;
  private chain: Target[] = [];
  private soft: Target[][] = [];
  private aniso = 0;
  maxTexture = 4096;

  constructor(canvas: HTMLCanvasElement) {
    this.take(canvas);
  }

  /** Not every browser gives the graphics back. A new canvas gets new ones, and takes the place of the old one. */
  renew() {
    const old = this.canvas;
    this.take(old.cloneNode() as HTMLCanvasElement);
    old.replaceWith(this.canvas);
    this.revive();
  }

  private take(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
      preserveDrawingBuffer: false,
    });
    if (!gl || gl.isContextLost()) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.setup();
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (canvas === this.canvas) this.lose();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (canvas !== this.canvas) return;
      this.gl = gl;
      this.setup();
      this.revive();
    });
  }

  private lose() {
    if (!this.lost) this.lostAt = performance.now();
    this.lost = true;
  }

  /** Nothing that was drawn before is there any more. */
  private revive() {
    this.scene = null;
    this.chain = [];
    this.soft = [];
    this.lost = false;
    this.resize(this.width, this.height, this.scale);
    this.onRestore?.();
  }

  private setup() {
    const gl = this.gl;
    this.lane = this.program(laneVert, laneFrag);
    this.copy = this.program(quadVert, copyFrag);
    this.down = this.program(quadVert, downFrag);
    this.up = this.program(quadVert, upFrag);
    this.glass = this.program(glassVert, glassFrag);
    this.shadow = this.program(glassVert, shadowFrag);
    this.quad = gl.createBuffer()!;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    this.aniso = ext ? Math.min(4, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number) : 0;
    this.maxTexture = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192);
    this.held = new WeakSet();
    this.icons = null;
    this.room = 0;
    this.makeRoom(16);
  }

  private program(vs: string, fs: string): Program {
    const gl = this.gl;
    const id = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(id, sh);
    }
    gl.bindAttribLocation(id, 0, 'aPos');
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = (gl.getAttachedShaders(id) ?? []).map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`Shader failed: ${gl.getProgramInfoLog(id)}\n${logs}`);
    }
    const u: Program['u'] = {};
    const n = (gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number) ?? 0;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(id, i)!.name;
      u[name.replace('[0]', '')] = gl.getUniformLocation(id, name);
    }
    return { id, u };
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  }

  private drop(t: Target | null) {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fb);
    this.gl.deleteTexture(t.tex);
  }

  resize(width: number, height: number, scale: number) {
    this.width = width;
    this.height = height;
    this.scale = scale;
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.scene && this.scene.w === w && this.scene.h === h) return;
    [this.scene, ...this.chain, ...this.soft.flat()].forEach((t) => this.drop(t));
    this.scene = this.target(w, h);
    // Blur sizes follow css pixels, so glass looks the same on every screen density.
    const level = (i: number) => this.target(Math.max(2, Math.ceil(width / 2 ** (i + 1))), Math.max(2, Math.ceil(height / 2 ** (i + 1))));
    this.chain = Array.from({ length: LEVELS }, (_, i) => level(i));
    this.soft = SOFT.map(([from, to]) => Array.from({ length: from - to }, (_, i) => level(from - 1 - i)));
  }

  /**
   * Makes sure that this many app icons fit. They are small pictures that all rows share, so a
   * row only has to know where its icons are. Growing throws the pictures away and returns true.
   */
  makeRoom(count: number): boolean {
    if (count <= this.room) return false;
    const gl = this.gl;
    if (this.icons) gl.deleteTexture(this.icons);
    this.room = Math.min(MOST_ICONS, Math.ceil(count / 16) * 16);
    this.icons = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.icons);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(ICON)) + 1, gl.RGBA8, ICON, ICON, this.room);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return true;
  }

  putIcon(layer: number, source: HTMLCanvasElement) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.icons);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, ICON, ICON, 1, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  /** Uploads white-on-black text as a one-channel texture that repeats sideways. */
  upload({ canvas: source, icons, mid, spans }: { canvas: HTMLCanvasElement } & Pick<Strip, 'icons' | 'mid' | 'spans'>, key: string): Strip {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso > 1) gl.texParameterf(gl.TEXTURE_2D, 0x84fe, this.aniso);
    if (tex) this.held.add(tex);
    return { tex, icons, mid, spans, key, aspect: source.width / source.height, bytes: source.width * source.height * 1.33, used: 0 };
  }

  free(strip: Strip) {
    if (strip.tex && this.held.has(strip.tex)) this.gl.deleteTexture(strip.tex);
    strip.tex = null;
  }

  render(lanes: LaneDraw[], angle: number, clear: RGB, glasses: GlassDraw[], light: [number, number]) {
    const gl = this.gl;
    // Some phones take the graphics away without a word.
    if (gl.isContextLost()) this.lose();
    if (this.lost || !this.scene) return;
    gl.bindVertexArray(this.vao);

    // 1. lanes
    const scene = this.scene;
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
    gl.viewport(0, 0, scene.w, scene.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(clear[0], clear[1], clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    const L = this.lane;
    gl.useProgram(L.id);
    gl.uniform2f(L.u.uView, this.width, this.height);
    gl.uniform2f(L.u.uRot, Math.cos(angle), Math.sin(angle));
    gl.uniform1f(L.u.uLen, Math.hypot(this.width, this.height) * 1.3);
    gl.uniform1f(L.u.uDepth, 0.24);
    gl.uniform1f(L.u.uBleed, 1.25 / this.scale);
    gl.uniform1i(L.u.uTexA, 0);
    gl.uniform1i(L.u.uTexB, 1);
    gl.uniform1i(L.u.uIcons, 2);
    gl.uniform1f(L.u.uPunch, this.punch);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.icons);
    for (const d of lanes) {
      const s = Math.sin(d.angle);
      const c = Math.cos(d.angle);
      const flipped = c < 0;
      const both = d.b !== null && d.roll > 0 && d.angle === 0;
      const rolling = both && !d.fade;
      // Past the first quarter turn the new face is on both sides, so a lane can go round more than once.
      const front = d.angle > Math.PI / 2 && d.b ? d.b : d.a;
      gl.uniform2f(L.u.uRow, d.v, d.height);
      gl.uniform2f(L.u.uFlip, c, s);
      gl.uniform1f(L.u.uShade, d.shade);
      this.face(L, 'A', 0, front, d.height, flipped ? -1 : 1, rolling ? d.roll : 0);
      if (both) this.face(L, 'B', 1, d.b!, d.height, 1, rolling ? d.roll - 1 : 0);
      gl.uniform2f(L.u.uHasB, both ? (rolling ? 1 : 2) : 0, d.roll);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);

    const live = glasses.filter((g) => g.alpha > 0.002 && g.shapes.length > 0);

    // 2. blur, only where the glass will look at it
    if (live.length) this.blur(live);

    // 3. lanes on screen, glass on top
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.copy.id);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.tex);
    gl.uniform1i(this.copy.u.uTex, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (live.length === 0) return;

    // All shadows come first: boxes next to each other darken the rows, never one another.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const S = this.shadow;
    gl.useProgram(S.id);
    gl.uniform2f(S.u.uView, this.width, this.height);
    for (const g of live) {
      if (!g.shadow[2] && !g.shadow[3]) continue;
      gl.uniform4fv(S.u.uShadow, g.shadow);
      this.cover(S, g, Math.abs(g.shadow[0]) + g.shadow[1] + 12);
    }

    const G = this.glass;
    gl.useProgram(G.id);
    gl.uniform1i(G.u.uSharp, 0);
    this.soft.forEach((steps, i) => {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.bindTexture(gl.TEXTURE_2D, (steps[steps.length - 1] ?? this.chain[SOFT[i][0]]).tex);
      gl.uniform1i(G.u[`uSoft${i + 1}`], i + 1);
    });
    gl.uniform2f(G.u.uView, this.width, this.height);
    gl.uniform1f(G.u.uPx, 1 / this.scale);
    for (const g of live) this.drawGlass(G, g, light);
    gl.disable(gl.BLEND);
  }

  private face(L: Program, k: 'A' | 'B', unit: number, f: Face, height: number, mirror: number, roll: number) {
    const gl = this.gl;
    const s = f.strip;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    const per = 1 / (s.aspect * height);
    // Kept between 0 and 1, so a lane is as exact after a day as in its first second.
    const at = s.mid + f.shift / s.aspect - f.anchor * per;
    gl.uniform4f(L.u[`uMap${k}`], per, f.once ? at : at - Math.floor(at), mirror, roll);
    gl.uniform1f(L.u[`uOnce${k}`], f.once ? 1 : 0);
    gl.uniform3f(L.u[`uBg${k}`], f.bg[0], f.bg[1], f.bg[2]);
    gl.uniform3f(L.u[`uFg${k}`], f.fg[0], f.fg[1], f.fg[2]);
    gl.uniform3fv(L.u[`uIconBox${k}`], s.icons?.box ?? [0, 0, 0]);
    if (!s.icons) return;
    gl.uniform2fv(L.u[`uIcon${k}`], s.icons.at);
    gl.uniform2fv(L.u[`uTone${k}`], f.tone);
  }

  private blur(live: GlassDraw[]) {
    const gl = this.gl;
    let x0 = this.width;
    let y0 = this.height;
    let x1 = 0;
    let y1 = 0;
    let most = 0;
    for (const g of live) {
      // The colours of the rainbow are soft, see parted() in the shader.
      const sigma = Math.max(g.blur[0], g.blur[1], Math.min(Math.abs(g.edge[1]) * g.prism[0] * 0.3, 7));
      most = Math.max(most, sigma);
      for (const s of g.shapes) {
        // Light reaches the glass from this far outside of it.
        const out = Math.max(0, g.warp[0] * (1 + Math.max(0, -g.warp[1])) - 1) * 0.5;
        const pad = sigma * 3 + g.wave[0] * 1.5 + Math.max(0, -g.edge[1]) * (1 + g.prism[0]) + g.edge[0] * (g.edge[3] ? 1.3 : 0) + 24;
        x0 = Math.min(x0, s.x - s.w * out - pad);
        y0 = Math.min(y0, s.y - s.h * out - pad);
        x1 = Math.max(x1, s.x + s.w * (1 + out) + pad);
        y1 = Math.max(y1, s.y + s.h * (1 + out) + pad);
      }
    }
    x0 = Math.max(0, x0) / this.width;
    y0 = Math.max(0, y0) / this.height;
    x1 = Math.min(this.width, x1) / this.width;
    y1 = Math.min(this.height, y1) / this.height;
    // Softer copies than the glass asks for are left out. The edge always needs the first ones.
    const top = Math.max(2, SIGMA.findIndex((v) => v >= most) >= 0 ? SIGMA.findIndex((v) => v >= most) : SIGMA.length - 1);
    gl.enable(gl.SCISSOR_TEST);
    gl.activeTexture(gl.TEXTURE0);
    const pass = (p: Program, from: Target, to: Target, spread: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
      gl.viewport(0, 0, to.w, to.h);
      const sx = Math.floor(x0 * to.w);
      const sy = Math.floor((1 - y1) * to.h);
      gl.scissor(sx, sy, Math.ceil(x1 * to.w) - sx + 1, Math.ceil((1 - y0) * to.h) - sy + 1);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      gl.uniform2f(p.u.uHalf, (0.5 * spread) / from.w, (0.5 * spread) / from.h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    gl.useProgram(this.down.id);
    gl.uniform1i(this.down.u.uTex, 0);
    const step = this.scene!.w / this.chain[0].w;
    this.chain.slice(0, top).forEach((to, i) => pass(this.down, i ? this.chain[i - 1] : this.scene!, to, i ? 1 : Math.max(1, step / 2)));
    gl.useProgram(this.up.id);
    gl.uniform1i(this.up.u.uTex, 0);
    this.soft.slice(0, top).forEach((steps, k) => {
      let from = this.chain[SOFT[k][0]];
      for (const to of steps) {
        pass(this.up, from, to, 1);
        from = to;
      }
    });
    gl.disable(gl.SCISSOR_TEST);
  }

  private drawGlass(G: Program, g: GlassDraw, light: [number, number]) {
    const gl = this.gl;
    const { u } = G;
    gl.uniform4fv(u.uWarp, g.warp);
    gl.uniform3fv(u.uWave, g.wave);
    gl.uniform4fv(u.uTouch, g.touch);
    gl.uniform4fv(u.uEdge, g.edge);
    gl.uniform3fv(u.uBlur, g.blur);
    gl.uniform2fv(u.uBody, g.body);
    gl.uniform4f(u.uLight, light[0], light[1], g.light[0], g.light[1]);
    gl.uniform4fv(u.uRim, g.rim);
    gl.uniform4fv(u.uPrism, g.prism);
    gl.uniform4f(u.uGlow, g.glow.x, g.glow.y, g.glow.r, g.glow.k);
    this.cover(G, g, g.merge + 2);
  }

  /** Draws the part of the screen that a piece of glass takes, and `pad` px around it. */
  private cover({ u }: Program, g: GlassDraw, pad: number) {
    const gl = this.gl;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const box = new Float32Array(12);
    const shape = new Float32Array(9);
    g.shapes.forEach((s, i) => {
      x0 = Math.min(x0, s.x);
      y0 = Math.min(y0, s.y);
      x1 = Math.max(x1, s.x + s.w);
      y1 = Math.max(y1, s.y + s.h);
      const half = Math.min(s.w, s.h) / 2;
      const [size, power] = corner(Math.min(s.radius, half), s.corner, half);
      box.set([s.x + s.w / 2, s.y + s.h / 2, s.w / 2, s.h / 2], i * 4);
      shape.set([size, power, Math.min(half, Math.max(size, g.edge[0]))], i * 3);
    });
    gl.uniform4f(u.uQuad, x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2);
    gl.uniform1i(u.uCount, g.shapes.length);
    gl.uniform4fv(u.uBox, box);
    gl.uniform3fv(u.uShape, shape);
    gl.uniform1f(u.uMerge, Math.max(g.merge, 0.001));
    gl.uniform1f(u.uAlpha, g.alpha);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

/**
 * A smoother corner has to start earlier to look as round as a circle of the same
 * radius. Returns its size and exponent, both within what the shape has room for.
 */
function corner(radius: number, power: number, half: number): [number, number] {
  if (radius < 0.5) return [0.5, 2];
  const size = (0.29289 * radius) / (1 - 2 ** (-1 / power));
  if (size <= half) return [size, power];
  return [half, -1 / Math.log2(1 - (0.29289 * radius) / half)];
}
