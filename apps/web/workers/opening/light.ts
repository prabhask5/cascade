// The film drawn by the graphics chip: every point of the canvas is worked out from the numbers of the
// moment, once, with no shape, no blur and no picture. The whole of a large screen is a small part of a
// frame that way, where a canvas's own shadows took several.
import type { Colours } from "./moment";
import { SHADOW } from "./moment";
import type { Show } from "./paint";

const CORNERS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const POINT = `
precision highp float;
uniform float H, hole, blur, up;
uniform vec3 sky, sunny, water[4], hull[4], shade, sun;
uniform vec4 sheet[4], boat;
uniform float k;

vec4 over(vec4 c, vec3 colour, float a) { return vec4(colour * a, a) + c * (1. - a); }
// How much of a blurred half is seen at this distance from its edge, in spreads.
float soft(float d) {
  float x = abs(d) * .70710678;
  float q = 1. + x * (.278393 + x * (.230389 + x * (.000972 + x * .078108)));
  q *= q;
  float e = 1. - 1. / (q * q);
  return .5 + .5 * (d < 0. ? -e : e);
}
vec4 water_(vec4 c, vec2 at, vec4 s, vec3 colour) {
  // s: where its edge is, how long a wave is, how high, and where the first one begins.
  float reach = s.z + 1.5 * blur + up + 2.;
  if (at.y < s.x - reach) return c;
  if (at.y > s.x + s.z + 2.) return vec4(colour, 1.);
  float wave = (at.x - s.w) / s.y;
  float n = floor(wave);
  float f = wave - n;
  float high = (mod(n, 2.) < .5 ? -3.2 : 3.2) * s.z;
  float slope = high * (1. - 2. * f) / s.y;
  float d = (at.y - s.x - high * f * (1. - f)) / sqrt(1. + slope * slope);
  float lift = up / sqrt(1. + slope * slope);
  c = over(c, shade, ${SHADOW.part.toFixed(6)} * soft((d + lift) / (blur * .5)));
  return over(c, colour, clamp(d + .5, 0., 1.));
}
// The distance from the line through a and b, inside at the right of whoever goes from a to b.
float edge(vec2 at, vec2 a, vec2 b) { vec2 v = b - a; return dot(at - a, vec2(-v.y, v.x)) / length(v); }
float part(float d) { return clamp(d * k + .5, 0., 1.); }
vec4 sail(vec4 c, vec2 at) {
  vec2 v = at - boat.xy;
  if (dot(v, v) > 1700. * k * k) return c;
  vec2 q = vec2(boat.z * v.x + boat.w * v.y, boat.z * v.y - boat.w * v.x) / k + vec2(0., 36.);
  vec2 m = vec2(abs(q.x), q.y);
  // Where two sides meet, a point has the part that is inside of both.
  float half_ = part(q.x);
  float cloth = part(edge(q, vec2(0., 3.), vec2(14., 27.))) * part(edge(q, vec2(-14., 27.), vec2(0., 3.)));
  cloth *= part(27. - q.y);
  c = over(c, hull[0], cloth);
  c = over(c, hull[1], cloth * half_);
  // Its lower corners are round, in eight pieces: a curve from (17, 42) by (16, 44) to (14, 44). It bends
  // outward from the side a little, so a point is held to the one or to the other.
  float wood = 44. - q.y;
  if (dot(m - vec2(17., 42.), vec2(-.5, .87)) < 0.) wood = min(wood, edge(m, vec2(29., 24.), vec2(17., 42.)));
  else if (m.x > 13.) {
    vec2 a = vec2(17., 42.);
    for (int i = 1; i <= 8; i++) {
      float t = float(i) * .125;
      vec2 b = vec2(17. - 2. * t - t * t, 42. + 4. * t - 2. * t * t);
      wood = min(wood, edge(m, a, b));
      a = b;
    }
  }
  float solid = part(wood) * part(edge(m, vec2(0., 28.), vec2(29., 24.)));
  c = over(c, hull[2], solid);
  return over(c, hull[3], solid * half_);
}
void main() {
  vec2 at = vec2(gl_FragCoord.x, H - gl_FragCoord.y);
  vec4 c = vec4(0.);
  if (hole < .5) c = over(vec4(sky, 1.), sunny, clamp(sun.z - distance(at, sun.xy) + .5, 0., 1.));
  else c = sail(c, at);
  c = water_(c, at, sheet[0], water[0]);
  c = water_(c, at, sheet[1], water[1]);
  if (hole < .5) c = sail(c, at);
  c = water_(c, at, sheet[2], water[2]);
  gl_FragColor = water_(c, at, sheet[3], water[3]);
}`;

const rgb = (colour: string): number[] =>
  [1, 3, 5].map((i) => Number.parseInt(colour.slice(i, i + 2), 16) / 255);

/** Null where there is no chip for it. `any`: one that is only pretended too, for a test. */
export function light(
  canvas: OffscreenCanvas,
  dense: number,
  { sky, sun, waters, boat }: Colours,
  any = false,
): Show | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: !any,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, CORNERS],
    [gl.FRAGMENT_SHADER, POINT],
  ] as const) {
    const part = gl.createShader(kind);
    if (!part) throw new Error("no film");
    gl.shaderSource(part, text);
    gl.compileShader(part);
    gl.attachShader(program, part);
  }
  gl.linkProgram(program);
  // (The canvas is taken now, so nothing else can draw on it: the page goes on without a film.)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("no film");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform1f(at("H"), canvas.height);
  gl.uniform3fv(at("sky"), rgb(sky));
  gl.uniform3fv(at("sunny"), rgb(sun));
  gl.uniform3fv(at("water"), waters.flatMap(rgb));
  gl.uniform3fv(at("hull"), boat.flatMap(rgb));
  gl.uniform3fv(at("shade"), rgb(SHADOW.colour));
  const places = {
    hole: at("hole"),
    blur: at("blur"),
    up: at("up"),
    k: at("k"),
    sun: at("sun"),
    sheet: at("sheet"),
    boat: at("boat"),
  };
  return (m) => {
    gl.uniform1f(places.hole, m.hole ? 1 : 0);
    gl.uniform1f(places.blur, SHADOW.blur * m.u);
    gl.uniform1f(places.up, SHADOW.up * m.u);
    gl.uniform3f(places.sun, m.sun.x * dense, m.sun.y * dense, m.sun.r * dense);
    gl.uniform4fv(
      places.sheet,
      m.sheets.flatMap((s) => [s.y, s.per, s.am, s.shift - 4 * s.per].map((x) => x * dense)),
    );
    const { x, y, turn, k } = m.boat;
    gl.uniform4f(places.boat, x * dense, y * dense, Math.cos(turn), Math.sin(turn));
    gl.uniform1f(places.k, k * dense);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
