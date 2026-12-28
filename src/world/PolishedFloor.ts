import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { CONFIG } from '../config';

const L = CONFIG.layout;

/**
 * The polished platform. Lighting is baked into the shader; `reflections` adds a blurred
 * mirror image, which costs a second, low-resolution render and can be switched off.
 */
export class PolishedFloor {
  readonly group = new THREE.Group();
  private readonly mirror: Reflector;
  private readonly plain: THREE.Mesh;

  constructor(map: THREE.Texture, fog: THREE.Fog) {
    const geometry = new THREE.PlaneGeometry(L.platformHalfWidth * 2, L.platformHalfLength * 2);
    const uniforms = {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      map: { value: map },
      fogColor: { value: fog.color },
      fogRange: { value: new THREE.Vector2(fog.near, fog.far) },
    };
    this.mirror = new Reflector(geometry, {
      textureWidth: 512,
      textureHeight: 512,
      multisample: 0,
      clipBias: 0.002,
      shader: { name: 'PolishedFloor', uniforms, vertexShader: VERTEX, fragmentShader: fragment(true) },
    });
    this.plain = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { map: uniforms.map, fogColor: uniforms.fogColor, fogRange: uniforms.fogRange, textureMatrix: { value: new THREE.Matrix4() } },
        vertexShader: VERTEX,
        fragmentShader: fragment(false),
      }),
    );
    for (const m of [this.mirror, this.plain]) m.rotation.x = -Math.PI / 2;
    this.group.add(this.mirror, this.plain);
    this.reflections = true;
  }

  get reflections(): boolean {
    return this.mirror.visible;
  }
  set reflections(on: boolean) {
    this.mirror.visible = on;
    this.plain.visible = !on;
  }

  /** Match the reflection buffer to the screen; half resolution is enough for a blurred image. */
  resize(width: number, height: number): void {
    this.mirror.getRenderTarget().setSize(Math.max(64, Math.round(width / 2)), Math.max(64, Math.round(height / 2)));
  }
}

const VERTEX = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vMirror;
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vMirror = textureMatrix * vec4(position, 1.0);
  vec4 view = viewMatrix * world;
  vDepth = -view.z;
  gl_Position = projectionMatrix * view;
}`;

const fragment = (mirrored: boolean): string => /* glsl */ `
uniform sampler2D map;
uniform vec3 fogColor;
uniform vec2 fogRange;
${mirrored ? 'uniform sampler2D tDiffuse;' : ''}
varying vec4 vMirror;
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec3 stone = texture2D(map, vWorld.xz / 4.8).rgb;
  // Lamp line overhead: brightest along the middle, with a pool under every lamp.
  float pool = 0.5 + 0.5 * cos(vWorld.z * ${((Math.PI * 2) / 4).toFixed(5)});
  float light = 0.3 + 0.5 / (1.0 + vWorld.x * vWorld.x * 0.09) + 0.07 * pool;
  vec3 col = stone * light * vec3(0.97, 1.0, 1.03);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float fresnel = 0.17 + 0.62 * pow(1.0 - max(toEye.y, 0.0), 3.0);
  // Darker, rougher slabs reflect a little less.
  fresnel *= 0.8 + 0.6 * stone.g;
${mirrored ? `
  vec2 uv = vMirror.xy / vMirror.w;
  float blur = 0.0035;
  vec3 r = texture2D(tDiffuse, uv).rgb * 0.28;
  r += texture2D(tDiffuse, uv + vec2(0.0, blur)).rgb * 0.18;
  r += texture2D(tDiffuse, uv - vec2(0.0, blur)).rgb * 0.18;
  r += texture2D(tDiffuse, uv + vec2(blur * 0.4, blur * 2.6)).rgb * 0.12;
  r += texture2D(tDiffuse, uv - vec2(blur * 0.4, blur * 2.6)).rgb * 0.12;
  r += texture2D(tDiffuse, uv + vec2(-blur * 0.3, blur * 4.5)).rgb * 0.06;
  r += texture2D(tDiffuse, uv - vec2(-blur * 0.3, blur * 4.5)).rgb * 0.06;
  col = mix(col, r, clamp(fresnel, 0.0, 0.75));` : `
  // Without the mirror, fake the long glare of the lamp line.
  vec3 ray = reflect(-toEye, vec3(0.0, 1.0, 0.0));
  float hit = vWorld.x + ray.x * (${L.vaultCrown.toFixed(2)} / max(ray.y, 0.02));
  float glare = exp(-hit * hit * 0.5) * (0.65 + 0.35 * pool);
  col += vec3(0.86, 0.93, 1.0) * glare * fresnel * 0.9;
  col = mix(col, vec3(0.2, 0.21, 0.225), fresnel * 0.4);`}
  col = mix(col, fogColor, smoothstep(fogRange.x, fogRange.y, vDepth));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
