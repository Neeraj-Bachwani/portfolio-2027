import * as THREE from "three";

/**
 * Liquid-chrome material for the bust.
 *
 * A MeshPhysicalMaterial (real PBR reflections from the environment map) with
 * three shader injections, so the effects cost almost nothing:
 *  - vertex: slow "melt" sag along gravity + horizontal glitch slicing at the eyes
 *  - fragment: emissive crimson band across the eyes
 *  - fragment: voronoi fractures leaking red light in selected regions
 */
export type ChromeUniforms = {
  uTime: { value: number };
  uBandY: { value: number };
  uBandWidth: { value: number };
  uBandIntensity: { value: number };
  uGlitch: { value: number };
  uCrack: { value: number };
  uMelt: { value: number };
  /** Shards only: 0 = intact, 1 = fully broken apart. */
  uBreak: { value: number };
  /** Shards only: glow along the cut lines before the break. */
  uSeam: { value: number };
  /** Shards only: centre of each plate (model space). */
  uCenter: { value: THREE.Vector3[] };
  /** Shards only: 0 = chrome, 1 = every plate has dissolved through ASCII. */
  uDissolve: { value: number };
  /** Shards only: glyph cell size in device pixels. */
  uCellPx: { value: number };
  uGlyphs: { value: THREE.Texture | null };
  uGlyphCount: { value: number };
};

export const MAX_SHARDS = 16;

const NOISE = /* glsl */ `
  float h11(float p) { return fract(sin(p * 127.1) * 43758.5453); }
  vec3 h33(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n = mix(
      mix(mix(h33(i).x, h33(i + vec3(1,0,0)).x, f.x), mix(h33(i + vec3(0,1,0)).x, h33(i + vec3(1,1,0)).x, f.x), f.y),
      mix(mix(h33(i + vec3(0,0,1)).x, h33(i + vec3(1,0,1)).x, f.x), mix(h33(i + vec3(0,1,1)).x, h33(i + vec3(1,1,1)).x, f.x), f.y),
      f.z);
    return n;
  }
  // Distance to the nearest voronoi cell border (F2 - F1).
  float voronoiEdge(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    float f1 = 8.0, f2 = 8.0;
    for (int z = -1; z <= 1; z++)
    for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec3 g = vec3(float(x), float(y), float(z));
      vec3 o = h33(i + g);
      float d = length(g + o - f);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
    }
    return f2 - f1;
  }
`;

/**
 * shards: compile the plate variant (reads the _shard attribute, breaks apart
 * with uBreak). Pass the bust's uniforms so both meshes animate in lockstep.
 */
export function createChromeMaterial(opts: { shards?: boolean; uniforms?: ChromeUniforms } = {}) {
  const uniforms: ChromeUniforms = opts.uniforms ?? {
    uTime: { value: 0 },
    uBandY: { value: 0.28 },
    uBandWidth: { value: 0.045 },
    uBandIntensity: { value: 0 },
    uGlitch: { value: 0 },
    uCrack: { value: 1 },
    uMelt: { value: 1 },
    uBreak: { value: 0 },
    uSeam: { value: 0 },
    uCenter: { value: Array.from({ length: MAX_SHARDS }, () => new THREE.Vector3()) },
    uDissolve: { value: 0 },
    uCellPx: { value: 10 },
    uGlyphs: { value: null },
    uGlyphCount: { value: 10 },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#d4d5d8"),
    metalness: 1,
    // Slightly satin rather than a perfect mirror: reflections soften and the
    // sculpted forms (brow, cheekbones, beard) read instead of the environment.
    roughness: 0.18,
    clearcoat: 0.3,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.95,
  });

  if (opts.shards) material.defines = { USE_SHARDS: "" };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    const header = /* glsl */ `
      uniform float uTime, uBandY, uBandWidth, uBandIntensity, uGlitch, uCrack, uMelt;
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      #ifdef USE_SHARDS
        uniform float uBreak, uSeam, uDissolve, uCellPx, uGlyphCount;
        uniform sampler2D uGlyphs;
        uniform vec3 uCenter[${MAX_SHARDS}];
        varying vec3 vShard;
      #endif
      ${NOISE}
    `;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${header}\n#ifdef USE_SHARDS\nattribute vec3 _shard;\n#endif`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        #include <beginnormal_vertex>
        #ifdef USE_SHARDS
          // Each plate drifts outward from the core and turns about its own
          // centre, staggered so the head comes apart in a controlled way.
          int cellId = int(_shard.x + 0.5);
          vec3 sc = uCenter[cellId];
          float k1 = h11(_shard.x + 1.3), k2 = h11(_shard.x + 7.1), k3 = h11(_shard.x + 4.7);
          float local = clamp(uBreak * 1.35 - k1 * 0.35, 0.0, 1.0);
          local = local * local * (3.0 - 2.0 * local);
          vec3 dir = sc - vec3(0.0, 0.05, -0.1);
          dir = normalize(vec3(dir.x, dir.y + 0.12, dir.z * 0.35)); // mostly sideways: plates stay off the lens
          vec3 shardOff = dir * local * (0.2 + 0.3 * k2);
          vec3 axis = normalize(vec3(k2 - 0.5, k3 - 0.5, k1 - 0.5) + vec3(0.0001));
          float shardAng = local * (0.25 + 0.55 * k3) * (k1 > 0.5 ? 1.0 : -1.0);
          float cs = cos(shardAng), sn = sin(shardAng), oc = 1.0 - cs;
          mat3 shardRot = mat3(
            cs + axis.x * axis.x * oc, axis.y * axis.x * oc + axis.z * sn, axis.z * axis.x * oc - axis.y * sn,
            axis.x * axis.y * oc - axis.z * sn, cs + axis.y * axis.y * oc, axis.z * axis.y * oc + axis.x * sn,
            axis.x * axis.z * oc + axis.y * sn, axis.y * axis.z * oc - axis.x * sn, cs + axis.z * axis.z * oc
          );
          objectNormal = shardRot * objectNormal;
          vShard = _shard;
        #endif
        `,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        #include <begin_vertex>
        vObjPos = position;
        vObjNormal = normal;

        // Melt: only the base of the bust sags in vertical streaks (the face stays crisp).
        float ang = atan(position.x, position.z);
        float streak = pow(vnoise(vec3(ang * 7.0, 0.0, 3.1)), 3.0);
        float under = smoothstep(0.1, -0.7, normal.y);
        float front = smoothstep(-0.2, 0.4, normal.z);
        float flow = 0.85 + 0.15 * sin(uTime * 0.35 + ang * 5.0);
        float base = smoothstep(-0.55, -0.9, position.y);
        transformed.y -= base * under * front * streak * 0.06 * flow * uMelt;

        // Glitch: horizontal slices around the eye band shift sideways.
        float bandZone = 1.0 - smoothstep(uBandWidth * 0.8, uBandWidth * 3.0, abs(position.y - uBandY));
        float slice = floor(position.y * 140.0);
        float r = h11(slice + floor(uTime * 18.0) * 7.31);
        transformed.x += bandZone * (r - 0.5) * 0.12 * uGlitch;
        #ifdef USE_SHARDS
          transformed = shardRot * (transformed - sc) + sc + shardOff;
        #endif
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${header}`)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `
        #include <color_fragment>
        float faceMask = smoothstep(-0.35, 0.25, normalize(vObjNormal).z);
        float bandD = abs(vObjPos.y - uBandY);
        float bandCore = (1.0 - smoothstep(uBandWidth * 0.45, uBandWidth, bandD)) * faceMask;
        float bandGlow = (1.0 - smoothstep(uBandWidth, uBandWidth * 3.5, bandD)) * faceMask;

        float crackRegion = smoothstep(0.58, 0.72, vnoise(vObjPos * 2.2 + 11.0));
        float crack = (1.0 - smoothstep(0.0, 0.04, voronoiEdge(vObjPos * 6.5))) * crackRegion * uCrack;

        // The band and fractures read as cuts in the metal: darken the base.
        diffuseColor.rgb *= 1.0 - clamp(bandCore * uBandIntensity, 0.0, 1.0) * 0.9 - crack * 0.6;
        #ifdef USE_SHARDS
          // ASCII dissolve, per plate (staggered): screen cells on the plate
          // flip to glyphs (flickering red as they turn), the glyphs thin out
          // through the density ramp, then drop out entirely.
          float glyphOn = 0.0, glyphEdge = 0.0;
          float plateD = clamp(uDissolve * 1.45 - h11(vShard.x + 3.3) * 0.45, 0.0, 1.0);
          if (plateD > 0.0) {
            vec2 cellXY = floor(gl_FragCoord.xy / uCellPx);
            vec2 local = fract(gl_FragCoord.xy / uCellPx);
            float n = fract(sin(dot(cellXY, vec2(127.1, 311.7))) * 43758.5453);
            float flip = plateD * 2.2 - n; // > 0: this cell is a glyph now
            if (flip > 0.0) {
              if ((plateD - 0.4) / 0.6 > n * 0.85 + 0.15) discard;
              float level = clamp(1.0 - (plateD - 0.35) / 0.65 + n * 0.2, 0.0, 1.0);
              float g = 1.0 + floor(level * (uGlyphCount - 2.0) + 0.5);
              glyphEdge = 1.0 - smoothstep(0.0, 0.18, flip);
              if (glyphEdge > 0.0) g = 1.0 + floor(fract(sin(dot(cellXY + floor(uTime * 20.0), vec2(12.9898, 78.233))) * 43758.5453) * (uGlyphCount - 1.0));
              float m = texture2D(uGlyphs, vec2((g + local.x) / uGlyphCount, local.y)).r;
              if (m < 0.4) discard;
              glyphOn = 1.0;
            }
          }

          // Inside faces and cut walls: dark, raw metal.
          float inside = step(0.5, vShard.y);
          diffuseColor.rgb *= mix(1.0, 0.16, inside);
          float seamLine = (1.0 - smoothstep(0.004, 0.018, vShard.z)) * (1.0 - inside);
          diffuseColor.rgb *= 1.0 - seamLine * uSeam * 0.8;
          diffuseColor.rgb *= mix(1.0, 0.45, glyphOn);
        #endif
        `,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.55, crack);
        #ifdef USE_SHARDS
          roughnessFactor = mix(roughnessFactor, 0.5, inside);
        #endif
        `,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `
        #include <emissivemap_fragment>
        vec3 crimson = vec3(1.0, 0.06, 0.09);
        float scan = 0.7 + 0.3 * sin(vObjPos.x * 90.0 - uTime * 7.0);
        float flick = 0.9 + 0.1 * h11(floor(uTime * 24.0));
        totalEmissiveRadiance += crimson * (bandCore * 2.6 * scan + bandGlow * 0.16) * uBandIntensity * flick;
        float pulse = 0.65 + 0.35 * sin(uTime * 1.6 + vObjPos.y * 5.0);
        totalEmissiveRadiance += crimson * crack * 1.7 * pulse;
        #ifdef USE_SHARDS
          // Seams ignite before the break; cut walls keep a hot rim at the outer edge.
          totalEmissiveRadiance += crimson * seamLine * uSeam * 2.2 * pulse;
          float rim = step(1.5, vShard.y) * (1.0 - smoothstep(0.0, 0.45, vShard.z));
          totalEmissiveRadiance += crimson * rim * smoothstep(0.0, 0.25, uBreak) * 1.4;
          // Glyphs glow faintly bone-white; freshly flipped cells burn red.
          totalEmissiveRadiance += mix(vec3(0.85, 0.84, 0.8) * 0.3, crimson * 1.8, glyphEdge) * glyphOn;
        #endif
        `,
      );
  };

  return { material, uniforms };
}
