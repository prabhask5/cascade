// The sea of Cascade. Order of drawing: sun and clouds (shape), then for each sheet from far to near: the sheet, and
// the boats that lie on it (mesh). All of it but the front sheet goes into a picture of its own, `under`, which the
// front sheet, that is glass, bends.
// Blending everywhere: one, one minus source alpha (colours are multiplied by their alpha).
#include <metal_stdlib>
using namespace metal;

constant int N = 72;                                  // heights in a row

struct View { float2 size; float4 eye; float zoom; }; // points; eye.xyz, 760 in front

static float4 cam(float3 p, constant View &v) {
  float s = v.eye.z / (v.eye.z - p.z);
  float2 q = ((p.xy - v.size * .5 - v.eye.xy) * s + v.eye.xy) * v.zoom;
  float w = 1;
  return float4(q / (v.size * .5), .5 - p.z / 4000., w);   // Metal's depth runs from 0 to 1
}
static float hs(float2 p) { p = fract(p * float2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
static float ns(float2 p) {
  float2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hs(i), hs(i + float2(1, 0)), f.x), mix(hs(i + float2(0, 1)), hs(i + float2(1, 1)), f.x), f.y);
}
static float grain(float2 p) { return (hs(floor(p * 1.5)) - .5) * .022 + (ns(p * float2(.35, .05)) - .5) * .02 + (ns(p * .06) - .5) * .02; }

// ── a sheet of water ──
struct Sheet {
  float4 box;             // left, bottom, right, top
  float z, row, front;    // front: the row of the sheet before it, or -1
  float glass, ppx, time; // ppx: pixels for a point
  float x0, xw;           // where the row of heights begins, and how wide it is
  float4 colr, edge, shade, deep;
};
struct SheetOut { float4 pos [[position]]; float2 w; };

static float col(constant float *ht, float i, float r) { return ht[clamp(int(i), 0, N - 1) + int(r) * N]; }
static float height(constant float *ht, constant Sheet &s, float x, float r) {
  float u = clamp((x - s.x0) / s.xw, 0., 1.) * float(N - 1), i = floor(u), f = u - i;
  float a = col(ht, i - 1, r), b = col(ht, i, r), c = col(ht, i + 1, r), d = col(ht, i + 2, r);
  return b + .5 * f * (c - a + f * (2. * a - 5. * b + 4. * c - d + f * (3. * (b - c) + d - a)));
}

vertex SheetOut sheet_v(uint id [[vertex_id]], constant View &v [[buffer(0)]], constant Sheet &s [[buffer(1)]]) {
  float2 a = float2(id & 1, id >> 1);                 // a strip of four
  float2 w = mix(s.box.xy, s.box.zw, a);
  return { cam(float3(w, s.z), v), w };
}
fragment float4 sheet_f(SheetOut in [[stage_in]], constant Sheet &s [[buffer(1)]], constant float2 &pixels [[buffer(2)]],
                        constant float *ht [[buffer(3)]], texture2d<float> under [[texture(1)]]) {
  constexpr sampler lin(filter::linear, address::clamp_to_edge);
  float2 w = in.w;
  float h = height(ht, s, w.x, s.row);
  float sl = (height(ht, s, w.x + 2, s.row) - height(ht, s, w.x - 2, s.row)) / 4.;
  float d = (h - w.y) / sqrt(1. + sl * sl);
  if (s.glass < .5) d += (ns(float2(w.x * .7, s.row * 9.)) - .5) * .7;     // cut by hand
  float a = clamp(d * s.ppx + .5, 0., 1.);
  if (a <= 0.) discard_fragment();
  if (s.glass > .5) {
    float2 uv = in.pos.xy / pixels;
    float rim = exp(-d * .16);
    float2 n = float2(-sl, 1.) * rim;
    float rip = sin(w.x * .09 + w.y * .13 + s.time * 1.3) * cos(w.x * .05 - w.y * .11 - s.time) * .0035;
    float2 off = n * float2(.016, .022) + float2(rip, -rip * .7);           // y runs down here
    float3 c = 0;
    for (int i = 0; i < 5; i++) { float k = float(i) - 2.; c += under.sample(lin, uv + off + float2(k * .0016, -k * .0011)).rgb; }
    c /= 5.;
    c = mix(c, s.deep.rgb, clamp(.14 + d * .0030, 0., .5));
    c += s.edge.rgb * (.55 * exp(-d * .75) + .12 * exp(-d * .09));
    c += s.edge.rgb * .05 * smoothstep(.55, 1., ns(float2(w.x * .05 + s.time * .2, w.y * .16 + s.time * .35)));
    return float4(c * a, a);
  }
  float3 c = s.colr.rgb + grain(w + s.row * 37.);
  c += (s.edge.rgb - s.colr.rgb) * (.55 * smoothstep(2.1, .9, d) + .13 * exp(-d * .07));
  c *= 1. - .10 * clamp((d - 20.) / 260., 0., 1.);
  if (s.front >= 0.) {                                                       // the shadow of the sheet before it
    float hf = height(ht, s, w.x + 3, s.front);
    float sf = (height(ht, s, w.x + 5, s.front) - height(ht, s, w.x + 1, s.front)) / 4.;
    float q = max((w.y - hf) / sqrt(1. + sf * sf), 0.);
    c = mix(c, s.shade.rgb, .34 * exp(-q / 11.) + .16 * exp(-q / 3.5));
  }
  return float4(c * a, a);
}

// ── sun, cloud, bubble, and their soft shadows ──
struct Shape { float4 box; float z, rot, kind, r; float ppx, alpha, soft, pad; float4 colr, edge, shade; };
struct ShapeOut { float4 pos [[position]]; float2 w; };
vertex ShapeOut shape_v(uint id [[vertex_id]], constant View &v [[buffer(0)]], constant Shape &o [[buffer(1)]]) {
  float2 a = float2(id & 1, id >> 1), c = (o.box.xy + o.box.zw) * .5, h = (o.box.zw - o.box.xy) * .5, w = (a * 2. - 1.) * h;
  float s = sin(o.rot), k = cos(o.rot);
  return { cam(float3(c + float2(k * w.x - s * w.y, s * w.x + k * w.y), o.z), v), w };
}
static float sd(float2 p, constant Shape &o) {
  float r = o.r;
  if (o.kind < .5) return length(p) - r;                                     // 0 a disc
  if (o.kind < 1.5) {                                                        // 1 a cloud
    float d = length(p - float2(-r * .9, -r * .1)) - r * .55;
    d = min(d, length(p - float2(-.1 * r, r * .22)) - r * .8);
    d = min(d, length(p - float2(r * .85, 0.)) - r * .62);
    float2 q = abs(p - float2(0., -r * .36)) - float2(r * 1.1, r * .29);
    return min(d, length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r * .02);
  }
  return abs(length(p) - r) - 1.6;                                           // 2 a bubble
}
fragment float4 shape_f(ShapeOut in [[stage_in]], constant Shape &o [[buffer(1)]]) {
  float2 w = in.w;
  float d = sd(w, o) + (ns(w * .7) - .5) * .6;
  if (o.soft > 0.) { float a = o.alpha * (1. - smoothstep(-o.soft, o.soft, d)); return float4(o.shade.rgb * a, a); }
  float a = clamp(.5 - d * o.ppx, 0., 1.) * o.alpha;
  float3 c = o.colr.rgb + grain(w);
  c += (o.edge.rgb - o.colr.rgb) * .6 * smoothstep(-2., -.7, d) * smoothstep(-o.r, o.r, w.y + o.r * .4);
  return float4(c * a, a);
}

// ── the boat, and every cut-out of paper ──
struct Corner { packed_float3 pos, colour; };
struct Mesh { float4 at; float4 tint; float2 flat; float lit, amb; };         // tint.a > 0: a shadow; flat.x: all at z flat.y
struct MeshOut { float4 pos [[position]]; float3 p, colour; };
vertex MeshOut mesh_v(uint id [[vertex_id]], const device Corner *c [[buffer(0)]], constant View &v [[buffer(1)]], constant Mesh &m [[buffer(2)]]) {
  float3 p = float3(c[id].pos) + m.at.xyz;
  if (m.flat.x > .5) p.z = m.flat.y;
  return { cam(p, v), float3(c[id].pos), float3(c[id].colour) };
}
fragment float4 mesh_f(MeshOut in [[stage_in]], constant Mesh &m [[buffer(2)]]) {
  if (m.tint.a > 0.) return float4(m.tint.rgb * m.tint.a, m.tint.a);
  float3 n = normalize(cross(dfdx(in.p), dfdy(in.p)));                       // flat: one light for a triangle
  float k = dot(n.z < 0. ? -n : n, normalize(float3(-.55, .62, .75)));
  float3 c = in.colour;
  c += grain(in.p.xy * 1.7) * .9;
  c *= mix(1., mix(m.amb, 1.03, smoothstep(.42, .97, k)), m.lit);
  return float4(c, 1.);
}

// ── what was drawn so far, laid down as it is ──
struct Laid { float4 pos [[position]]; float2 uv; };
vertex Laid laid_v(uint id [[vertex_id]]) {
  float2 a = float2(id & 1, id >> 1);
  return { float4(a * 2. - 1., 0., 1.), float2(a.x, 1. - a.y) };
}
fragment float4 laid_f(Laid in [[stage_in]], texture2d<float> under [[texture(1)]]) {
  constexpr sampler near(filter::nearest);
  return under.sample(near, in.uv);
}
