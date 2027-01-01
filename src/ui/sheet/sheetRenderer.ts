import { foldedSheet, HALF_HEIGHT, WING_SLOPE, WING_START } from './foldGeometry';

/** Where one sheet is and how far it is folded. Positions are in world units: the view is VIEW_HEIGHT tall. */
export interface SheetPose {
  x: number;
  y: number;
  z: number;
  scale: number;
  /** Radians, applied to the sheet in the order roll (its own axis), pitch, heading. */
  roll: number;
  pitch: number;
  heading: number;
  /** 0 flat sheet, 1 corners in, 2 the second fold, 3 a finished plane. */
  fold: number;
  /** Curl of the flat sheet. */
  bend: number;
  alpha?: number;
  /** 0 none … 1 the soft shadow the sheet drops on what is behind it. */
  shadow?: number;
  /** Which of the printed pictures is on the sheet. */
  page?: 0 | 1;
}

const FOV = (30 * Math.PI) / 180;
const DISTANCE = 8;
export const VIEW_HEIGHT = 2 * DISTANCE * Math.tan(FOV / 2);
const SHADOW_STEPS = 14;

const VERTEX = `#version 300 es
in vec2 at; in float side; in vec3 folds;
uniform vec4 angles; uniform float bend; uniform float scale; uniform mat3 turn; uniform vec3 move; uniform float aspect;
uniform float flatten;
out vec2 uv; out vec3 normal; out vec3 world;
const float H = ${HALF_HEIGHT.toFixed(6)};
vec3 around(vec3 p, vec3 o, vec3 d, float a) {
  vec3 q = p - o; float c = cos(a), s = sin(a);
  return o + q * c + cross(d, q) * s + d * dot(d, q) * (1. - c);
}
vec3 shape(vec2 p) {
  vec3 q = vec3(p.x * side, p.y, 0.);
  float t = p.y / H;
  q.z += bend * (.34 * t * t + .16 * t * p.x - .10 * p.x * p.x + .10 * sin(t * 2.6 + p.x));
  vec3 nose = vec3(0., H, 0.);
  q = mix(q, around(q, nose, normalize(vec3(1., -1., 0.)), angles.x), folds.x);
  q = mix(q, around(q, nose, normalize(vec3(sin(.392699), -cos(.392699), 0.)), angles.y), folds.y);
  q = mix(q, around(q, vec3(${WING_START.toFixed(4)}, H, 0.), normalize(vec3(${WING_SLOPE.toFixed(4)}, -1., 0.)), angles.w), folds.z);
  q = around(q, vec3(0.), vec3(0., 1., 0.), angles.z);
  q.x *= side;
  return q;
}
void main() {
  vec3 p = shape(at);
  float e = .004;
  vec3 a = shape(at + vec2(side * e, 0.)) - p, b = shape(at + vec2(0., e)) - p;
  normal = turn * normalize(cross(a, b) * side);
  world = turn * (p * scale);
  world.z *= flatten;
  world += move;
  uv = vec2(at.x * .5 + .5, .5 - at.y / (2. * H));
  float d = ${DISTANCE.toFixed(1)} - world.z;
  float f = ${(1 / Math.tan(FOV / 2)).toFixed(6)};
  gl_Position = vec4(world.x * f / aspect, world.y * f, (d - 4.) / 12. * d * 2. - d, d);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv; in vec3 normal; in vec3 world;
uniform sampler2D print; uniform float alpha; uniform float shade; uniform float soft; uniform vec3 warmth;
out vec4 color;
void main() {
  if (shade > 0.) {
    // The shadow of a flat sheet fades out towards its edges; a folded one has edges inside.
    vec2 rim = smoothstep(vec2(0.), vec2(.3, .22), min(uv, 1. - uv));
    float s = shade * mix(1., rim.x * rim.y * 1.25, soft);
    color = vec4(vec3(.06, .16, .27) * s, s);
    return;
  }
  vec3 view = normalize(vec3(0., 0., ${DISTANCE.toFixed(1)}) - world);
  bool front = dot(normal, view) > 0.;
  vec3 n = normalize(front ? normal : -normal);
  vec3 ink = texture(print, uv).rgb;
  vec3 base = front ? ink : mix(vec3(.985, .985, .98), ink, .10);
  vec3 sun = normalize(vec3(-.45, .75, .75));
  float light = clamp(dot(n, sun) * .62 + .46, 0., 1.);
  vec3 tint = mix(vec3(.66, .76, .87), vec3(1.), smoothstep(.12, .86, light));
  float shine = pow(max(dot(reflect(-sun, n), view), 0.), 24.) * .05;
  color = vec4((base * tint * mix(vec3(1.), warmth, .35) + shine) * alpha, alpha);
}`;

function program(gl: WebGL2RenderingContext): WebGLProgram | null {
  const made = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (gl.getProgramParameter(made, gl.LINK_STATUS)) return made;
  console.warn(gl.getProgramInfoLog(made));
  return null;
}

/** Roll about the sheet's own long axis, then pitch, then heading on the screen; column major for the shader. */
function turnMatrix({ roll, pitch, heading }: SheetPose): Float32Array {
  const [cr, sr, cp, sp, ch, sh] = [
    Math.cos(roll),
    Math.sin(roll),
    Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(heading),
    Math.sin(heading),
  ];
  // Rz(heading) * Rx(pitch) * Ry(roll)
  return new Float32Array([
    ch * cr - sh * sp * sr,
    sh * cr + ch * sp * sr,
    -cp * sr,
    -sh * cp,
    ch * cp,
    sp,
    ch * sr + sh * sp * cr,
    sh * sr - ch * sp * cr,
    cp * cr,
  ]);
}

const step = (value: number, from: number) => Math.min(1, Math.max(0, value - from));
const ease = (t: number) => t * t * (3 - 2 * t);

export interface SheetRenderer {
  print: (source: TexImageSource, page?: 0 | 1) => void;
  draw: (poses: readonly SheetPose[], warmth?: readonly [number, number, number]) => void;
  dispose: () => void;
}

/**
 * Draws sheets of paper on a transparent canvas; null when the browser cannot, or could only slowly (software
 * rendering). onLost says that the browser took the drawing away and nothing more will appear.
 */
export function sheetRenderer(canvas: HTMLCanvasElement, onLost: () => void): SheetRenderer | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  const shader = program(gl);
  if (!shader) return null;
  gl.useProgram(shader);

  const mesh = foldedSheet();
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  const STRIDE = 24;
  for (const [name, size, offset] of [
    ['at', 2, 0],
    ['side', 1, 8],
    ['folds', 3, 12],
  ] as const) {
    const place = gl.getAttribLocation(shader, name);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, size, gl.FLOAT, false, STRIDE, offset);
  }
  const at = (name: string) => gl.getUniformLocation(shader, name);
  const U = {
    angles: at('angles'),
    bend: at('bend'),
    scale: at('scale'),
    turn: at('turn'),
    move: at('move'),
    aspect: at('aspect'),
    alpha: at('alpha'),
    shade: at('shade'),
    soft: at('soft'),
    flatten: at('flatten'),
    warmth: at('warmth'),
  };
  const pages = [gl.createTexture(), gl.createTexture()];
  for (const page of pages) {
    gl.bindTexture(gl.TEXTURE_2D, page);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  }
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const count = mesh.length / 6;
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    print(source, page = 0) {
      gl.bindTexture(gl.TEXTURE_2D, pages[page] ?? null);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    },
    draw(poses, warmth = [1, 1, 1]) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(U.aspect, canvas.width / canvas.height);
      gl.uniform3f(U.warmth, warmth[0], warmth[1], warmth[2]);
      for (const pose of poses) {
        const body = ease(step(pose.fold, 2));
        // Not quite 180°: the layers stay apart, as real paper does.
        gl.uniform4f(
          U.angles,
          -3.09 * ease(step(pose.fold, 0)),
          -3.0 * ease(step(pose.fold, 1)),
          1.36 * body,
          1.5 * body,
        );
        gl.uniform1f(U.bend, pose.bend);
        gl.uniform1f(U.scale, pose.scale);
        gl.uniformMatrix3fv(U.turn, false, turnMatrix(pose));
        const alpha = pose.alpha ?? 1;
        const shadow = (pose.shadow ?? 0) * alpha;
        if (shadow > 0) {
          // One layer per step: a folded sheet must not darken its own shadow.
          gl.enable(gl.DEPTH_TEST);
          gl.uniform1f(U.shade, (shadow * 0.34) / SHADOW_STEPS);
          gl.uniform1f(U.soft, 1 - Math.min(1, pose.fold * 2));
          gl.uniform1f(U.flatten, 0);
          for (let i = 0; i < SHADOW_STEPS; i += 1) {
            gl.clear(gl.DEPTH_BUFFER_BIT);
            const far = Math.sqrt((i + 0.5) / SHADOW_STEPS) * 0.26 * pose.scale;
            const angle = i * 2.399963;
            gl.uniform3f(
              U.move,
              pose.x + 0.1 * pose.scale + Math.cos(angle) * far,
              pose.y - 0.3 * pose.scale + Math.sin(angle) * far,
              pose.z - 1,
            );
            gl.drawArrays(gl.TRIANGLES, 0, count);
          }
        }
        gl.enable(gl.DEPTH_TEST);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.bindTexture(gl.TEXTURE_2D, pages[pose.page ?? 0] ?? null);
        gl.uniform1f(U.shade, 0);
        gl.uniform1f(U.flatten, 1);
        gl.uniform1f(U.alpha, alpha);
        gl.uniform3f(U.move, pose.x, pose.y, pose.z);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      }
    },
    dispose() {
      // Giving the context back below is not a loss anybody has to hear of.
      canvas.removeEventListener('webglcontextlost', onLost);
      pages.forEach((page) => gl.deleteTexture(page));
      gl.deleteBuffer(buffer);
      gl.deleteProgram(shader);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
