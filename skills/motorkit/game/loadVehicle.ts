/** Loads what `build.ts` writes. Copy this file to the game: it only needs Three.js. */
import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  Vector3,
} from "three";
import type { Group, Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export interface LoadedVehicle {
  readonly model: Group;
  /** The groups of `90-joints.pipe` by their name. */
  readonly joints: ReadonlyMap<string, Object3D>;
  /**
   * Puts a joint some degrees away from its rest, or some meters when it slides, around the axis of
   * `vehicle.json`. The far version has no joints and stays as it is.
   */
  readonly move: (joint: string, amount: number) => void;
  /** Paint and lamps by the name that `mat()` gave them, and everything else as `trim` and `glass`. */
  readonly materials: ReadonlyMap<string, MeshStandardMaterial>;
  readonly dispose: () => void;
}

/** Changes pieces of the shader of a material, which keeps its lights and its shadows. */
function patch(material: MeshStandardMaterial, name: string, vertex: [string, string][], fragment: [string, string][]): void {
  const change = (source: string, changes: readonly [string, string][]) =>
    changes.reduce((text, [chunk, body]) => {
      const include = `#include <${chunk}>`;
      if (!text.includes(include)) throw new Error(`The shader has no ${chunk}`);
      return text.replace(include, body.replace("CHUNK", include));
    }, source);
  material.customProgramCacheKey = () => name;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = change(shader.vertexShader, vertex);
    shader.fragmentShader = change(shader.fragmentShader, fragment);
  };
}

/** Random slopes that repeat, for the flakes of the paint. */
function createGrain(side = 128): DataTexture {
  let seed = 7;
  const bytes = Uint8Array.from({ length: side * side * 4 }, () => {
    seed = (seed * 16807) % 2147483647;
    return 64 + (seed % 128);
  });
  const grain = new DataTexture(bytes, side, side);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.generateMipmaps = true;
  grain.minFilter = LinearMipmapLinearFilter;
  grain.magFilter = LinearFilter;
  grain.needsUpdate = true;
  return grain;
}

/** Flakes under the lacquer. They go by place, because the skin has no texture to follow. */
function addFlakes(paint: MeshStandardMaterial, strength: number): void {
  const grain = createGrain();
  patch(
    paint,
    `flakes ${strength}`,
    [
      ["common", "CHUNK\nvarying vec3 vPlace;\nvarying vec3 vFacing;"],
      ["begin_vertex", "CHUNK\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;\nvFacing = objectNormal;"],
    ],
    [
      ["common", "CHUNK\nuniform sampler2D grain;\nvarying vec3 vPlace;\nvarying vec3 vFacing;"],
      [
        "normal_fragment_maps",
        `vec3 steep = abs(vFacing);
        vec2 spot = steep.x > max(steep.y, steep.z) ? vPlace.zy : steep.y > steep.z ? vPlace.zx : vPlace.xy;
        normal = normalize(normal + (texture2D(grain, spot * 8.0).rgb - 0.5) * ${strength.toFixed(3)});`,
      ],
    ],
  );
  const compile = paint.onBeforeCompile.bind(paint);
  paint.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.uniforms.grain = { value: grain };
  };
  paint.addEventListener("dispose", () => grain.dispose());
}

/** Clear glass reflects as much as dark glass. Without this its reflection fades with its color. */
function keepReflections(glass: MeshStandardMaterial): void {
  glass.depthWrite = false;
  patch(glass, "glass", [], [
    [
      "opaque_fragment",
      `float shine = min(1.0, max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)));
      float cover = mix(diffuseColor.a, 1.0, shine);
      outgoingLight = (totalDiffuse * diffuseColor.a + totalSpecular) / max(cover, 0.001);
      diffuseColor.a = cover;
      CHUNK`,
    ],
  ]);
}

export async function loadVehicle(url: string, { flakes = 0.12 } = {}): Promise<LoadedVehicle> {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const joints = new Map<string, Object3D>();
  const rests = new Map<string, Vector3>();
  const axis = new Vector3();
  const materials = new Map<string, MeshStandardMaterial>();
  const geometries = new Set<{ dispose: () => void }>();
  scene.traverse((item) => {
    if (!(item instanceof Mesh)) {
      if (item === scene) return;
      joints.set(item.name, item);
      rests.set(item.name, item.position.clone());
      return;
    }
    geometries.add(item.geometry);
    const { material } = item;
    if (!(material instanceof MeshStandardMaterial) || materials.has(material.name)) return;
    materials.set(material.name, material);
    if (material.name === "glass") keepReflections(material);
    else if ("clearcoat" in material && flakes > 0) addFlakes(material, flakes);
  });
  return {
    model: scene,
    joints,
    materials,
    move: (name, amount) => {
      const [joint, rest] = [joints.get(name), rests.get(name)];
      if (joint === undefined || rest === undefined) return;
      const { turn, slide } = joint.userData;
      if (slide !== undefined) joint.position.copy(rest).addScaledVector(axis.fromArray(slide).normalize(), amount);
      else if (turn !== undefined) joint.quaternion.setFromAxisAngle(axis.fromArray(turn).normalize(), (amount * Math.PI) / 180);
    },
    dispose: () => {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials.values()) {
        for (const texture of [material.map, material.roughnessMap]) texture?.dispose();
        material.dispose();
      }
    },
  };
}

/** Puts the far version inside of a near one only for its shadow, which then costs much less. */
export function castShadowFrom(far: LoadedVehicle, near: LoadedVehicle): void {
  near.model.traverse((item) => (item.castShadow = false));
  const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: DoubleSide });
  far.model.traverse((item) => {
    if (!(item instanceof Mesh)) return;
    item.material = unseen;
    item.castShadow = true;
  });
  near.model.add(far.model);
}
