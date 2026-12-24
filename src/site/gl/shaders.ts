/** The most app icons one row picture can hold. */
export const ICONS = 5;

/** One lane: a long quad in the rotated frame that can turn around its own axis. */
export const laneVert = /* glsl */ `#version 300 es
in vec2 aPos;
uniform vec2 uView;
uniform vec2 uRot;
uniform vec2 uRow;   // centre along v, height
uniform float uLen;  // half length along u
uniform vec2 uFlip;  // cos, sin
uniform float uDepth; // how strongly a turning lane comes towards you
uniform float uBleed;
out vec2 vQ;         // u in px, v in 0..1 of the lane height
vec2 rot(vec2 p) { return vec2(p.x * uRot.x - p.y * uRot.y, p.x * uRot.y + p.y * uRot.x); }
void main() {
  // The lower edge runs a pixel under the next lane, so neighbours never show a seam.
  float y = aPos.y * uRow.y + (aPos.y > 0.0 ? uBleed : 0.0);
  float w = 1.0 - (y / uRow.y) * uFlip.y * uDepth;
  vec2 c = rot(vec2(0.0, uRow.x));
  vec2 o = rot(vec2(aPos.x * uLen, y * uFlip.x));
  vec2 half_ = uView * 0.5;
  gl_Position = vec4((c * w + o) / half_ * vec2(1.0, -1.0), 0.0, w);
  vQ = vec2(aPos.x * uLen, y / uRow.y + 0.5);
}`;

export const laneFrag = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 vQ;
uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform sampler2DArray uIcons; // the app icons of all rows, one layer each
uniform vec4 uMapA;  // u scale, u shift, mirror (-1 on the back face), roll offset
uniform vec4 uMapB;
uniform vec2 uHasB;  // 0: one text, 1: b pushes a out, 2: b fades in; how far it has faded in
uniform float uOnceA; // 1: the text is shown a single time
uniform float uOnceB;
uniform vec3 uBgA;
uniform vec3 uBgB;
uniform vec3 uFgA;
uniform vec3 uFgB;
uniform vec2 uIconA[${ICONS}]; // where an icon starts along the text, and its layer
uniform vec2 uIconB[${ICONS}];
uniform vec3 uIconBoxA; // width of an icon along the text, its top and its height
uniform vec3 uIconBoxB;
uniform vec2 uToneA; // strength and brightness of the icons
uniform vec2 uToneB;
uniform float uPunch; // their contrast
uniform float uShade;
out vec4 o;
float ink(sampler2D t, vec4 m, float once, vec2 q) {
  float u = q.x * m.x + m.y;
  float v = (m.z < 0.0 ? 1.0 - q.y : q.y) + m.w;
  float inside = step(0.0, v) * step(v, 1.0) * max(1.0 - once, step(0.0, u) * step(u, 1.0));
  return texture(t, vec2(u, clamp(v, 0.0, 1.0)), -0.3).r * inside;
}
// The icon at this point, its colour already multiplied by its alpha: that keeps the edge clean on any row.
vec4 icon(vec2 list[${ICONS}], vec3 box, vec4 m, vec2 dx, vec2 dy) {
  if (box.x <= 0.0) return vec4(0.0);
  float u = fract(vQ.x * m.x + m.y);
  float v = (m.z < 0.0 ? 1.0 - vQ.y : vQ.y) + m.w;
  vec3 at = vec3(-1.0, (v - box.y) / box.z, 0.0);
  for (int i = 0; i < ${ICONS}; i++) {
    float x = (u - list[i].x) / box.x;
    if (x > 0.0 && x < 1.0) at.xz = vec2(x, list[i].y);
  }
  if (at.x < 0.0 || at.y <= 0.0 || at.y >= 1.0) return vec4(0.0);
  vec2 k = vec2(m.x / box.x, m.z / box.z) * 0.8;
  return textureGrad(uIcons, at, dx * k, dy * k);
}
vec3 paint(vec3 row, vec4 c, vec2 tone) {
  vec3 rgb = clamp((c.rgb - c.a * 0.5) * uPunch + c.a * 0.5, 0.0, c.a) * tone.y;
  return mix(row, row * (1.0 - c.a) + rgb, tone.x);
}
void main() {
  float e = vQ.y / max(fwidth(vQ.y), 1e-5);
  float edge = clamp(e + 0.5, 0.0, 1.0);
  vec2 dx = dFdx(vQ), dy = dFdy(vQ);
  vec3 col = paint(mix(uBgA, uFgA, ink(uTexA, uMapA, uOnceA, vQ)), icon(uIconA, uIconBoxA, uMapA, dx, dy), uToneA);
  if (uHasB.x > 0.5) {
    vec3 next = paint(mix(uBgB, uFgB, ink(uTexB, uMapB, uOnceB, vQ)), icon(uIconB, uIconBoxB, uMapB, dx, dy), uToneB);
    // Rolling text: the incoming face pushes the old one up and out of the lane.
    float at = vQ.y + uMapB.w;
    col = mix(col, next, uHasB.x > 1.5 ? uHasB.y : clamp(at / max(fwidth(vQ.y), 1e-5) + 0.5, 0.0, 1.0));
  }
  o = vec4(col * uShade, edge);
}`;

export const quadVert = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos + 0.5; gl_Position = vec4(aPos * 2.0, 0.0, 1.0); }`;

export const copyFrag = /* glsl */ `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 o;
void main() { o = vec4(texture(uTex, vUv).rgb, 1.0); }`;

/** Dual-filter blur: cheap on phones, no visible steps even at a large radius. */
export const downFrag = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uHalf;
out vec4 o;
void main() {
  vec3 s = texture(uTex, vUv).rgb * 4.0;
  s += texture(uTex, vUv - uHalf).rgb;
  s += texture(uTex, vUv + uHalf).rgb;
  s += texture(uTex, vUv + vec2(uHalf.x, -uHalf.y)).rgb;
  s += texture(uTex, vUv - vec2(uHalf.x, -uHalf.y)).rgb;
  o = vec4(s / 8.0, 1.0);
}`;

export const upFrag = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uHalf;
out vec4 o;
void main() {
  vec3 s = texture(uTex, vUv + vec2(-uHalf.x * 2.0, 0.0)).rgb;
  s += texture(uTex, vUv + vec2(-uHalf.x, uHalf.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2(0.0, uHalf.y * 2.0)).rgb;
  s += texture(uTex, vUv + uHalf).rgb * 2.0;
  s += texture(uTex, vUv + vec2(uHalf.x * 2.0, 0.0)).rgb;
  s += texture(uTex, vUv + vec2(uHalf.x, -uHalf.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2(0.0, -uHalf.y * 2.0)).rgb;
  s += texture(uTex, vUv - uHalf).rgb * 2.0;
  o = vec4(s / 12.0, 1.0);
}`;

export const glassVert = /* glsl */ `#version 300 es
in vec2 aPos;
uniform vec2 uView;
uniform vec4 uQuad;  // x, y, w, h in css px
out vec2 vP;
void main() {
  vP = uQuad.xy + (aPos + 0.5) * uQuad.zw;
  gl_Position = vec4(vP / uView * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

/**
 * Softness of the blurred copies of the rows, as a standard deviation in css px, the
 * same measure as CSS blur(). The first is the sharp picture. Measured on screen.
 */
export const SIGMA = [0, 0.9, 3, 6.5, 13, 28, 56];

/** Where the glass is. Up to three pieces flow together. */
const outlines = /* glsl */ `
uniform int uCount;
uniform vec4 uBox[3];    // middle, half size
uniform vec3 uShape[3];  // corner size, corner exponent, corner size deep inside
uniform float uMerge;
uniform float uAlpha;

// Distance to the edge (negative inside) and the direction outwards of a box with continuous corners.
vec3 outline(vec2 d, vec2 h, float r, float n) {
  vec2 side = vec2(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0);
  vec2 q = abs(d) - h + r;
  if (q.x <= 0.0 || q.y <= 0.0) return q.x > q.y ? vec3(q.x - r, side.x, 0.0) : vec3(q.y - r, 0.0, side.y);
  float l = pow(pow(q.x, n) + pow(q.y, n), 1.0 / n);
  vec2 g = pow(q / l, vec2(n - 1.0));
  float k = length(g);
  return vec3((l - r) / k, g / k * side);
}

float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }`;

/** What the glass throws on the rows: one wide and soft shadow, and a tight one where it touches them. */
export const shadowFrag = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vP;
uniform vec4 uShadow;    // drop, softness, strength, contact strength
out vec4 o;
${outlines}

float away(vec2 p) {
  float d = outline(p - uBox[0].xy, uBox[0].zw, uShape[0].x, uShape[0].y).x;
  for (int i = 1; i < uCount; i++) {
    float e = outline(p - uBox[i].xy, uBox[i].zw, uShape[i].x, uShape[i].y).x;
    float h = clamp(0.5 + 0.5 * (e - d) / uMerge, 0.0, 1.0);
    d = mix(e, d, h) - uMerge * h * (1.0 - h);
  }
  return d;
}

void main() {
  float d = away(vP);
  // The glass itself covers the rest.
  if (d < -2.0) { o = vec4(0.0); return; }
  float wide = 1.0 - smoothstep(-uShadow.y, uShadow.y, away(vP - vec2(0.0, uShadow.x)));
  float tight = exp(-max(d, 0.0) / 2.5);
  float shade = (wide * wide * uShadow.z + tight * uShadow.w) * uAlpha;
  o = vec4(0.0, 0.0, 0.0, clamp(shade + grain(gl_FragCoord.xy) / 255.0, 0.0, 1.0));
}`;

/**
 * Liquid Glass, after the parts Apple's own filter is made of.
 *
 * 1. The whole face is a lens: it magnifies, bulges and can ripple.
 * 2. The edge is a rounded rim that bends light much harder, so it shows a
 *    squeezed, mirrored strip of what lies further inside.
 * 3. The blur depends on the distance from the edge: soft behind the text,
 *    sharper on the rim.
 * 4. Light: a thin line on the sides that face the light and on the opposite side,
 *    and a glow under the finger. The shadow on the rows is drawn before, see above.
 * 5. It is a prism: the edge bends every colour a little further than the one before, so
 *    bright things get a rainbow there. The light itself is a spot where it comes in, and
 *    a rainbow where it goes out.
 */
export const glassFrag = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vP;
uniform vec2 uView;
uniform float uPx;       // one device pixel in css px
uniform sampler2D uSharp;
uniform sampler2D uSoft1;
uniform sampler2D uSoft2;
uniform sampler2D uSoft3;
uniform sampler2D uSoft4;
uniform sampler2D uSoft5;
uniform sampler2D uSoft6;
uniform vec4 uWarp;      // 1 / magnify, bulge, where it bends, twist
uniform vec3 uWave;      // height, frequency, time
uniform vec4 uTouch;     // x, y, radius, depth
uniform vec4 uEdge;      // width, bend, shape, reflection
uniform vec3 uBlur;      // middle, edge, width of the sharper edge
uniform vec2 uBody;      // contrast, tint
uniform vec4 uLight;     // direction, how tight it is, far side
uniform vec4 uRim;       // strength, width, gloss, dark inner edge
uniform vec4 uGlow;      // x, y, radius, strength
uniform vec4 uPrism;     // how far the colours part, their strength, the light spot, its size
out vec4 o;
${outlines}

const float SIGMA[7] = float[7](${SIGMA.map((v) => v.toFixed(2)).join(', ')});

struct Slab {
  float depth; // how far inside the edge, negative outside
  vec2 n;      // direction to the nearest edge
  float t;     // 0 on the flat face, 1 on the edge
  vec2 at;     // the point behind the face that is seen here
};

Slab slab(vec2 p, int i) {
  vec2 d = p - uBox[i].xy;
  vec2 h = uBox[i].zw;
  vec3 s = uShape[i];
  vec3 a = outline(d, h, s.x, s.y);
  // Deep inside a rounder outline takes over, so a wide edge has no creases in its corners.
  vec3 b = outline(d, h, s.z, 2.0);
  float deep = smoothstep(0.0, 1.0, -a.x / max(s.x, 1.0));
  float depth = mix(-a.x, -b.x, deep);
  vec2 n = normalize(mix(a.yz, b.yz, deep) + vec2(1e-5, 0.0));

  vec2 u = abs(d) / h;
  float r = min(pow(pow(u.x, 3.0) + pow(u.y, 3.0), 1.0 / 3.0), 1.0);
  float k = uWarp.x * (1.0 - uWarp.y * (1.0 - pow(max(r, 1e-4), uWarp.z)));
  float turn = uWarp.w * (1.0 - r * r);
  vec2 e = d * k;
  if (turn != 0.0) e = vec2(e.x * cos(turn) - e.y * sin(turn), e.x * sin(turn) + e.y * cos(turn));
  if (uWave.x > 0.0) {
    // Folding a wave into itself a few times gives the slow, uneven swell of a liquid.
    vec2 w = d * uWave.y;
    vec2 q = w;
    for (int j = 1; j < 4; j++) {
      float f = float(j);
      q.x += sin(q.y * (0.7 + 0.45 * f) + uWave.z * 0.8 + f * 1.7) / f;
      q.y += cos(q.x * (0.6 + 0.5 * f) + uWave.z * 0.65 + f * 2.3) / f;
    }
    e += (q - w) * 0.55 * uWave.x;
  }
  return Slab(-a.x, n, clamp(1.0 - depth / max(uEdge.x, 0.001), 0.0, 1.0), uBox[i].xy + e);
}

Slab join(Slab a, Slab b) {
  float h = clamp(0.5 + 0.5 * (a.depth - b.depth) / uMerge, 0.0, 1.0);
  return Slab(mix(b.depth, a.depth, h) + uMerge * h * (1.0 - h), mix(b.n, a.n, h), mix(b.t, a.t, h), mix(b.at, a.at, h));
}

vec3 copy(int i, vec2 uv) {
  if (i == 0) return texture(uSharp, uv).rgb;
  if (i == 1) return texture(uSoft1, uv).rgb;
  if (i == 2) return texture(uSoft2, uv).rgb;
  if (i == 3) return texture(uSoft3, uv).rgb;
  if (i == 4) return texture(uSoft4, uv).rgb;
  if (i == 5) return texture(uSoft5, uv).rgb;
  return texture(uSoft6, uv).rgb;
}

// The rows around a point, blurred by sigma px.
vec3 rows(vec2 p, float sigma) {
  vec2 uv = vec2(p.x, uView.y - p.y) / uView;
  int i = 0;
  for (int j = 1; j < 6; j++) if (sigma >= SIGMA[j]) i = j;
  float a = SIGMA[i] * SIGMA[i];
  float b = SIGMA[i + 1] * SIGMA[i + 1];
  return mix(copy(i, uv), copy(i + 1, uv), clamp((sigma * sigma - a) / (b - a), 0.0, 1.0));
}

// The colours in white light, from red to violet. Together they are white again.
vec3 colour(float t) {
  return vec3(1.0 - smoothstep(0.2, 0.62, t) + 0.5 * smoothstep(0.78, 1.0, t), smoothstep(0.08, 0.42, t) * (1.0 - smoothstep(0.55, 0.92, t)), smoothstep(0.46, 0.8, t));
}

// The rows through a prism: each colour comes from another place along the way.
vec3 parted(vec2 p, vec2 way, float sigma) {
  float n = clamp(ceil(length(way) / 2.5), 4.0, 10.0);
  float soft = max(sigma, min(length(way) * 0.3, 7.0));
  vec3 sum = vec3(0.0);
  vec3 all = vec3(0.0);
  for (float i = 0.5; i < n; i++) {
    float t = (i + grain(gl_FragCoord.xy) * 0.5) / n;
    vec3 c = colour(t);
    sum += rows(p + way * (t * 2.0 - 1.0), soft) * c;
    all += c;
  }
  return sum / all;
}

void main() {
  Slab g = slab(vP, 0);
  if (uCount > 1) g = join(g, slab(vP, 1));
  if (uCount > 2) g = join(g, slab(vP, 2));

  // Where the edge squeezes many rows into few pixels it needs a matching blur, or it would flicker.
  float bent = 1.0 - pow(max(1.0 - pow(g.t, uEdge.z), 0.0), 1.0 / uEdge.z);
  vec2 n = normalize(g.n + vec2(1e-5, 0.0));
  vec2 at = g.at - n * bent * uEdge.y;
  vec2 near = vP - uTouch.xy;
  at -= near * uTouch.w * exp(-dot(near, near) / (uTouch.z * uTouch.z));
  float squeeze = max(length(dFdx(at)), length(dFdy(at)));

  float body = clamp(0.5 + g.depth / uPx, 0.0, 1.0);
  if (body <= 0.0) { o = vec4(0.0); return; }

  float sigma = mix(uBlur.y, uBlur.x, smoothstep(0.0, 1.0, g.depth / max(uBlur.z, 0.001)));
  sigma = max(sigma, 0.5 * (squeeze - uPx));
  vec3 col = rows(at, sigma);
  vec3 fire = vec3(0.0);
  // The edge is the prism. The face bends light too, but it has the text on it, so it hardly gets any colours.
  vec2 way = ((g.at - vP) * 0.08 - n * g.t * g.t * uEdge.y) * uPrism.x;
  if (dot(way, way) > 0.1) {
    vec3 c = parted(at, way, sigma);
    fire = c - col;
    fire -= uBody.y > 0.0 ? max(max(fire.r, fire.g), fire.b) : min(min(fire.r, fire.g), fire.b);
    col = c;
  }

  if (uEdge.w > 0.0) {
    vec3 mirror = rows(vP + n * (g.depth * 2.2 + 3.0), max(uBlur.y, 2.5));
    col = mix(col, mirror, uEdge.w * g.t * g.t * g.t);
  }

  col = mix(vec3(0.5), col, uBody.x);
  col = mix(col, vec3(step(0.0, uBody.y)), abs(uBody.y));

  // Light: the side facing it is bright, and the far side catches the light that went through.
  float facing = dot(n, uLight.xy);
  vec3 face = clamp(facing + vec3(-0.3, 0.0, 0.3) * uPrism.y * (n.x * uLight.y - n.y * uLight.x), -1.0, 1.0);
  vec3 lit = pow(max(face, 0.0), vec3(uLight.z)) + uLight.w * pow(max(-face, 0.0), vec3(uLight.z));
  float line = smoothstep(0.0, uPx, g.depth) * (1.0 - smoothstep(uRim.y * 0.5, uRim.y * 0.5 + max(uRim.y * 0.6, uPx), g.depth));
  float bevel = g.t * g.t * g.t;
  float dark = uRim.w * (1.0 - min(lit.g, 1.0));
  col *= 1.0 - dark * (line * 0.9 + bevel * 0.45);
  // The tint takes the brightness of the rows. Their colours are light, so they stay.
  col += sign(fire) * (1.0 - exp(-abs(fire) * 3.0)) * uPrism.y;
  vec3 bright = uRim.x * line * (0.12 + lit) + uRim.z * bevel * lit * 0.6;

  // The light stays at the edge, also when the edge is very wide.
  float deep = g.depth / max(min(uEdge.x, uPrism.w * 0.42), 1.0);
  if (uPrism.y > 0.0) {
    float gone = pow(max(-facing, 0.0), 3.0);
    float u = deep / mix(0.3, 1.1, gone);
    float beam = smoothstep(0.0, 0.3, u) * (1.0 - smoothstep(0.35, 1.0, u));
    bright += mix(colour(clamp(1.0 - u, 0.0, 1.0)), vec3(1.0), 0.25) * beam * beam * gone * uLight.w * uPrism.y;
  }
  if (uPrism.z > 0.0) {
    vec2 from = (vP - uBox[0].xy) / uPrism.w;
    float off = dot(from, vec2(-uLight.y, uLight.x));
    float run = exp(-off * off);
    vec3 core = (deep - vec3(0.29, 0.32, 0.35)) / 0.17;
    core = exp(-core * core - vec3(3.0, 3.4, 3.8) * off * off);
    bright += uPrism.z * smoothstep(0.0, 1.0, dot(from, uLight.xy)) * (1.5 * core + 0.4 * run * exp(-2.4 * deep));
  }

  // Touch: the glass lights up from the inside, under the finger.
  vec2 t = (vP - uGlow.xy) / max(uGlow.z, 1.0);
  bright += uGlow.w * exp(-dot(t, t) * 2.2) * (0.5 + 0.5 * g.t);
  col = 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(bright, 0.0, 1.0));

  col = clamp(col + grain(gl_FragCoord.xy) / 255.0, 0.0, 1.0);
  float a = body * uAlpha;
  o = vec4(col * a, a);
}`;
