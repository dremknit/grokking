export const VERT = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

export const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray u_pred, u_pc;
uniform sampler2D u_mask, u_cyc;
uniform int u_i0, u_i1, u_p;
uniform float u_t, u_time, u_shimmer, u_cellPx, u_mesh;
uniform vec2 u_size;
uniform vec3 u_stage;
out vec4 o;
float hash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, u_size.y - gl_FragCoord.y);
  vec2 g = px / u_size * float(u_p);
  ivec2 cell = clamp(ivec2(floor(g)), ivec2(0), ivec2(u_p - 1));   // x = b (across), y = a (down)
  float isTrain = texelFetch(u_mask, cell, 0).r;
  vec2 local = fract(g) * u_cellPx;
  bool inset = isTrain < 0.5 && u_cellPx >= 4.0 &&
      (local.x < 1.0 || local.y < 1.0 || local.x > u_cellPx - 1.0 || local.y > u_cellPx - 1.0);
  int p0 = int(texelFetch(u_pred, ivec3(cell, u_i0), 0).r * 255.0 + 0.5);
  int p1 = int(texelFetch(u_pred, ivec3(cell, u_i1), 0).r * 255.0 + 0.5);
  float pc = mix(texelFetch(u_pc, ivec3(cell, u_i0), 0).r, texelFetch(u_pc, ivec3(cell, u_i1), 0).r, u_t);
  float h = hash(vec2(cell));
  float w = smoothstep(h * 0.85, h * 0.85 + 0.15, u_t);       // each cell flips hue at its own moment
  vec3 col = mix(texelFetch(u_cyc, ivec2(p0, 0), 0).rgb, texelFetch(u_cyc, ivec2(p1, 0), 0).rgb, w);
  float lit = 0.2 + 0.8 * pow(pc, 0.6);
  lit *= 1.0 + u_shimmer * sin(u_time * 0.0007 + h * 6.2832);
  vec3 c = mix(u_stage, col, clamp(lit, 0.0, 1.0));
  o = vec4(inset ? mix(c, u_stage, u_mesh) : c, 1.0);
}`;
