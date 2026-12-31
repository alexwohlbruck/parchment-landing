/** Static globe clouds for the public Ressel web SDK. No engine internals,
 * camera mutations, pointer handlers or independent animation loop. */
const rad = Math.PI / 180;
const unit = ({ lon, lat }) => [
  Math.cos(lat * rad) * Math.cos(lon * rad),
  Math.cos(lat * rad) * Math.sin(lon * rad),
  Math.sin(lat * rad),
];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const scale = (a, k) => a.map(v => v * k);
const normalize = a => scale(a, 1 / Math.hypot(...a));
const cross = ([x, y, z], [a, b, c]) => [y*c-z*b, z*a-x*c, x*b-y*a];

// Fit the local view from public ground picks. The two points on the same
// scanline are on the horizontal camera plane, even with pitch and insets.
// Work in Earth radii so precision is stable on mobile graphics processors.
export function globeView(map, width, height, lens = 37) {
  const focal = height / (2 * Math.tan(lens * rad / 2));
  const sample = Math.min(width / 6, height / 9);
  const pick = dx => map.unproject({ x: width / 2 + dx, y: height / 2 });
  const c = pick(0), a = pick(-sample), b = pick(sample);
  if (!c || !a || !b) return;
  const focus = surface(c);
  const left = sub(surface(a), focus), right = sub(surface(b), focus);
  const up = normalize(cross(right, left));
  const across = normalize(sub(right, left));
  const forward = cross(up, across);
  const distance = dot(right, across) * focal / sample - dot(right, forward);
  if (!(distance > 0) || !Number.isFinite(distance)) return;
  return {
    eye: sub(focus, scale(forward, distance)),
    basis: [...scale(across, width / (2 * focal)), ...scale(up, height / (2 * focal)), ...forward],
  };
}

// WGS84, normalized to an equatorial radius of one.
function surface(place) {
  const [x, y, z] = unit(place);
  const polarSquared = 0.99330562;
  return scale([x, y, z * polarSquared], 1 / Math.sqrt(1 - (1 - polarSquared) * z * z));
}

const vertex = `#version 300 es
out vec2 screen;
void main() {
  screen = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(screen, 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 screen;
out vec4 pixel;
uniform mat3 basis;
uniform vec3 eye, sun;
uniform sampler2D clouds;
uniform float opacity;
void main() {
  // Intersect the ray with a cloud shell roughly seven kilometres up.
  vec3 axes = vec3(1., 1., 1.0033641);
  vec3 origin = eye * axes;
  vec3 ray = normalize((basis * vec3(screen, 1.)) * axes);
  float along = -dot(origin, ray);
  float h = along * along - dot(origin, origin) + 1.0022;
  if (along < 0. || h <= 0.) { pixel = vec4(0.); return; }
  vec3 point = normalize((origin + ray * (along - sqrt(h))) * axes);
  vec2 uv = vec2(0.5 + atan(point.y, point.x) / 6.2831853, 0.5 - asin(point.z) / 3.14159265);
  float density = smoothstep(.08, .98, texture(clouds, uv).r);
  float daylight = dot(point, sun);
  float brightness = .05 + smoothstep(-.08, .14, daylight) * (.48 + .47 * sqrt(max(0., daylight)));
  vec3 tint = mix(vec3(.93, .97, 1.), vec3(1., .63, .36), .65 * exp(-100. * daylight * daylight));
  float alpha = opacity * density * smoothstep(0., .002, h);
  pixel = vec4(tint * brightness * alpha, alpha);
}`;

function renderer(gl, image, sun) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const at = name => gl.getUniformLocation(program, name);
  const eye = at("eye"), basis = at("basis"), opacity = at("opacity");
  gl.uniform3fv(at("sun"), unit(sun));
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
  return {
    draw(view, alpha) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform3fv(eye, view.eye);
      gl.uniformMatrix3fv(basis, false, view.basis);
      gl.uniform1f(opacity, alpha);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

/** Add a daylight-shaded, equirectangular cloud layer over a perspective globe. */
export async function addGlobeClouds(map, { canvas, image, sun, lens = 37, opacity = .88 }) {
  const layer = document.createElement("canvas");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  const source = new Image();
  source.crossOrigin = "anonymous";
  let gpu, offFrame, removed = false;
  const offDestroy = map.on("destroy", remove);
  function remove() {
    if (removed) return;
    removed = true;
    offDestroy();
    offFrame?.();
    gpu?.dispose();
    layer.remove();
  }
  try {
    source.src = image;
    await source.decode();
    if (removed) return { remove };
    const gl = layer.getContext("webgl2", { depth: false, antialias: false });
    if (!gl) throw new Error("WebGL2 unavailable for globe clouds");
    gpu = renderer(gl, source, sun);
    canvas.after(layer);
    function draw() {
      const zoom = map.camera.state.zoom;
      const alpha = opacity * Math.max(0, Math.min(1, 6 - zoom));
      const width = canvas.clientWidth, height = canvas.clientHeight;
      const view = alpha > 0 && width && height && globeView(map, width, height, lens);
      layer.hidden = !view;
      if (!view) return;
      const ratio = Math.min(1, 1440 / Math.max(width, height));
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (layer.width !== w) layer.width = w;
      if (layer.height !== h) layer.height = h;
      gpu.draw(view, alpha);
    }
    layer.addEventListener("webglcontextlost", remove, { once: true });
    offFrame = map.on("frame", draw);
    draw();
    return { remove };
  } catch (error) {
    remove();
    throw error;
  }
}
