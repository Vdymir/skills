/** Turns the many pieces of Bob into the few meshes that a game draws: one for each joint and surface. */
import { NodeIO, PropertyType } from "@gltf-transform/core";
import type { Accessor, Document, Material, Node, Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import type { Clearcoat, Transmission } from "@gltf-transform/extensions";
import { dedup, flatten, join, prune, quantize, reorder, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { deflateSync } from "node:zlib";
import { boxOf, doMeet, placesOf } from "./checks.ts";
import type { Box } from "./checks.ts";
import { findShade, keepSeen, toFile } from "./looks.ts";
import type { Faces } from "./looks.ts";
import type { Move, Vehicle } from "./vehicle.ts";

export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

/** One row of pixels. Each material is a pixel, and its faces point there. */
function createRow(pixels: readonly (readonly number[])[]): Uint8Array {
  const chunk = (name: string, body: Uint8Array) => {
    const bytes = new Uint8Array(12 + body.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, body.length);
    bytes.set(new TextEncoder().encode(name), 4);
    bytes.set(body, 8);
    view.setUint32(8 + body.length, Bun.hash.crc32(bytes.subarray(4, 8 + body.length)));
    return bytes;
  };
  const head = new Uint8Array([0, 0, 0, pixels.length, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  const row = deflateSync(Uint8Array.from([0, ...pixels.flat()]));
  const mark = [137, 80, 78, 71, 13, 10, 26, 10];
  return Uint8Array.from([...mark, ...chunk("IHDR", head), ...chunk("IDAT", row), ...chunk("IEND", new Uint8Array())]);
}

const clearnessOf = (material: Material) =>
  material.getExtension<Transmission>("KHR_materials_transmission")?.getTransmissionFactor() ?? 0;
const isClear = (material: Material) => material.getAlpha() < 1 || clearnessOf(material) > 0;
const isLamp = (material: Material) => material.getEmissiveFactor().some((value) => value > 0);
const isBrake = (material: Material) => material.getName().includes("brake");

/**
 * Paint and lamps stay apart, because the game changes them. Everything else has two materials. From
 * far away the glass is dark and only the brakes count.
 */
function surfaceOf(material: Material, isFar: boolean): "own" | "glass" | "trim" {
  const coat = material.getExtension<Clearcoat>("KHR_materials_clearcoat")?.getClearcoatFactor() ?? 0;
  const isOwn = isFar ? isBrake(material) : isLamp(material);
  if (coat > 0.5 || isOwn || material.getBaseColorTexture() !== null) return "own";
  return isClear(material) && !isFar ? "glass" : "trim";
}

function shareMaterials(document: Document, isFar = false): void {
  const root = document.getRoot();
  const buffer = root.listBuffers()[0] ?? document.createBuffer();
  const byte = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
  const toScreen = (light: number) => byte(light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055);
  const faces = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
  const materials = root.listMaterials();
  for (const surface of ["trim", "glass"] as const) {
    const merged = materials.filter((material) => surfaceOf(material, isFar) === surface);
    if (merged.length === 0) continue;
    if (merged.length > 128) throw new Error(`${merged.length} materials in the ${surface}: 128 fit`);
    const colors = merged.map((material) => {
      const alpha = surface === "trim" ? 1 : material.getAlpha() < 1 ? material.getAlpha() : 1 - clearnessOf(material) * 0.75;
      return [...material.getBaseColorFactor().slice(0, 3).map(toScreen), byte(alpha)];
    });
    const finishes = merged.map((material) => [255, byte(material.getRoughnessFactor()), byte(material.getMetallicFactor()), 255]);
    const createTexture = (name: string, pixels: number[][]) =>
      document.createTexture(`${surface}_${name}`).setMimeType("image/png").setImage(createRow(pixels));
    const shared = document
      .createMaterial(surface)
      .setBaseColorTexture(createTexture("color", colors))
      .setMetallicRoughnessTexture(createTexture("finish", finishes))
      .setRoughnessFactor(1)
      .setMetallicFactor(1)
      .setAlphaMode(surface === "glass" ? "BLEND" : "OPAQUE");
    for (const info of [shared.getBaseColorTextureInfo(), shared.getMetallicRoughnessTextureInfo()]) {
      info?.setMagFilter(9728).setMinFilter(9728).setWrapS(33071).setWrapT(33071);
    }
    for (const face of faces) {
      const at = merged.findIndex((material) => material === face.getMaterial());
      if (at < 0) continue;
      const count = face.getAttribute("POSITION")?.getCount() ?? 0;
      const swatch = new Float32Array(count * 2).fill(0.5);
      for (let corner = 0; corner < count; corner++) swatch[corner * 2] = (at + 0.5) / merged.length;
      face.setAttribute("TEXCOORD_0", document.createAccessor().setType("VEC2").setArray(swatch).setBuffer(buffer));
      face.setMaterial(shared);
    }
  }
  for (const face of faces) {
    if (face.getMaterial()?.getBaseColorTexture() === null) face.setAttribute("TEXCOORD_0", null);
  }
}

const numbersOf = (accessor: Accessor | null) => new Float32Array(accessor?.getArray() ?? []);
const cornersOf = (face: Primitive) => new Uint32Array(face.getIndices()?.getArray() ?? []);
const jointOf = (node: Node) => node.getParentNode()?.getName() ?? "body";

export interface Piece {
  readonly name: string;
  /** The joints that move it, from the closest one. */
  readonly joints: readonly Node[];
  readonly face: Primitive;
  readonly faces: Faces;
}

/** Every mesh of a document, where it is when nothing moves. */
export function listPieces(document: Document): Piece[] {
  const pieces: Piece[] = [];
  for (const node of document.getRoot().listNodes()) {
    const joints: Node[] = [];
    for (let joint = node.getParentNode(); joint !== null; joint = joint.getParentNode()) joints.push(joint);
    const matrix = node.getWorldMatrix();
    for (const face of node.getMesh()?.listPrimitives() ?? []) {
      const [places, normals] = (["POSITION", "NORMAL"] as const).map((name) => {
        const accessor = face.getAttribute(name);
        const count = accessor?.getCount() ?? 0;
        const moved = new Float32Array(count * 3);
        const spot = [0, 0, 0];
        for (let corner = 0; corner < count; corner++) {
          const [x = 0, y = 0, z = 0] = accessor?.getElement(corner, spot) ?? [];
          for (let axis = 0; axis < 3; axis++) {
            moved[corner * 3 + axis] =
              (matrix[axis] ?? 0) * x +
              (matrix[axis + 4] ?? 0) * y +
              (matrix[axis + 8] ?? 0) * z +
              (name === "POSITION" ? (matrix[axis + 12] ?? 0) : 0);
          }
          if (name === "NORMAL") {
            const at = corner * 3;
            const size = Math.hypot(moved[at] ?? 0, moved[at + 1] ?? 0, moved[at + 2] ?? 0) || 1;
            for (let axis = 0; axis < 3; axis++) moved[at + axis] = (moved[at + axis] ?? 0) / size;
          }
        }
        return moved;
      });
      pieces.push({
        name: node.getName(),
        joints,
        face,
        faces: {
          places: places ?? new Float32Array(),
          normals: normals ?? new Float32Array(),
          corners: cornersOf(face),
          isGlass: face.getMaterial()?.getAlphaMode() === "BLEND",
        },
      });
    }
  }
  return pieces;
}

/** From far away the glass is dark and hides a brake behind it, so the whole lens shines. */
function lightLenses(document: Document): void {
  const pieces = listPieces(document).flatMap(({ face, faces }) => {
    const material = face.getMaterial();
    return material === null ? [] : [{ face, material, box: boxOf(placesOf(faces)) }];
  });
  const sizeOf = ({ low, high }: Box) => Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  for (const { face, box } of pieces.filter(({ material }) => isClear(material))) {
    // A window is much larger than a brake behind it.
    const brake = pieces.find((other) => isBrake(other.material) && doMeet(other.box, box) && sizeOf(box) < sizeOf(other.box) * 2);
    if (brake !== undefined) face.setMaterial(brake.material);
  }
}

/** Leaves out what nobody sees and, near the eye, darkens the corners where little light comes in. */
function cleanUp(document: Document, isFar: boolean): void {
  const buffer = document.getRoot().listBuffers()[0] ?? null;
  const seen = new Set<Primitive>();
  const joints = Map.groupBy(listPieces(document), ({ joints: [joint] }) => joint);
  for (const group of joints.values()) {
    // The four wheels share their mesh.
    const fresh = group.filter(({ face }) => !seen.has(face));
    if (fresh.length === 0) continue;
    for (const { face } of fresh) seen.add(face);
    const all = group.map(({ faces }) => faces);
    const kept = isFar ? keepSeen(all, false, 60, 0.01) : keepSeen(all);
    const shade = isFar ? [] : findShade(all);
    for (const [at, { face }] of group.entries()) {
      face.getIndices()?.setArray(Uint32Array.from(kept[at] ?? []));
      const light = shade[at];
      if (light === undefined || face.getMaterial()?.getAlphaMode() === "BLEND") continue;
      const colors = new Uint8Array(light.length * 4).fill(255);
      for (const [corner, value] of light.entries()) colors.fill(Math.round((0.25 + 0.75 * value) * 255), corner * 4, corner * 4 + 3);
      face.setAttribute("COLOR_0", document.createAccessor().setType("VEC4").setArray(colors).setNormalized(true).setBuffer(buffer));
    }
  }
}

/**
 * Takes out the faces that change the shape the least until the document has as many as asked. It
 * answers how many meters a surface may have moved.
 */
function reduce(document: Document, triangles: number): number {
  const nodes = document.getRoot().listNodes();
  const all = document
    .getRoot()
    .listMeshes()
    .flatMap((mesh) =>
      mesh.listPrimitives().map((face) => ({
        face,
        corners: cornersOf(face),
        places: numbersOf(face.getAttribute("POSITION")),
        normals: numbersOf(face.getAttribute("NORMAL")),
        locks: Uint8Array.from(face.getAttribute(keepMark)?.getArray() ?? []),
        uses: nodes.filter((node) => node.getMesh() === mesh).length,
      })),
    );
  const sizeOf = (list: readonly Uint32Array[]) =>
    list.reduce((sum, { length }, at) => sum + (length / 3) * (all[at]?.uses ?? 1), 0);
  /** Every mesh may move as many meters as the others. */
  const attempt = (meters: number): Uint32Array[] =>
    all.map(({ corners, places, normals, locks }) => {
      const weights = [0.02, 0.02, 0.02];
      const options = ["ErrorAbsolute", "Prune", "Permissive"] as const;
      return MeshoptSimplifier.simplifyWithAttributes(
        corners, places, 3, normals, 3, weights, locks.length > 0 ? locks : null, 0, meters, [...options],
      )[0];
    });
  let best: readonly Uint32Array[] = all.map(({ corners }) => corners);
  let moved = 0;
  let [low, high] = [0.00002, 0.3];
  for (let round = 0; round < 16 && sizeOf(best) > triangles; round++) {
    const middle = Math.sqrt(low * high);
    const tried = attempt(middle);
    const size = sizeOf(tried);
    if (size > triangles) low = middle;
    else if (size > triangles * 0.985 || high / low < 1.02) [best, moved] = [tried, middle];
    else high = middle;
  }
  if (sizeOf(best) > triangles) [best, moved] = [attempt(high), high];
  for (const [at, { face }] of all.entries()) {
    face.getIndices()?.setArray(Uint32Array.from(best[at] ?? []));
    face.setAttribute(keepMark, null);
  }
  return moved;
}

/** With few corners left the old normals are wrong. New ones, soft where two faces nearly agree. */
function renewNormals(document: Document): void {
  const buffer = document.getRoot().listBuffers()[0] ?? null;
  const all = document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
  for (const face of all) {
    const places = numbersOf(face.getAttribute("POSITION"));
    const swatches = numbersOf(face.getAttribute("TEXCOORD_0"));
    const corners = cornersOf(face);
    const spot = (corner: number) => [0, 1, 2].map((axis) => places[corner * 3 + axis] ?? 0);
    const sides: number[][] = [];
    const around = new Map<string, number[]>();
    for (let at = 0; at < corners.length; at += 3) {
      const [a, b, c] = [0, 1, 2].map((turn) => spot(corners[at + turn] ?? 0));
      const [u, v] = [b, c].map((end) => (end ?? []).map((value, axis) => value - (a?.[axis] ?? 0)));
      const [ux = 0, uy = 0, uz = 0] = u ?? [];
      const [vx = 0, vy = 0, vz = 0] = v ?? [];
      sides.push([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
      for (const place of [a, b, c]) {
        const key = (place ?? []).map((value) => Math.round(value * 1e4)).join(" ");
        around.set(key, [...(around.get(key) ?? []), at / 3]);
      }
    }
    const [spots, normals, colors] = [new Float32Array(corners.length * 3), new Float32Array(corners.length * 3), new Float32Array(corners.length * 2)];
    for (const [at, corner] of corners.entries()) {
      const own = sides[Math.floor(at / 3)] ?? [];
      const size = Math.hypot(...own) || 1;
      const sum = [0, 0, 0];
      for (const other of around.get(spot(corner).map((value) => Math.round(value * 1e4)).join(" ")) ?? []) {
        const side = sides[other] ?? [];
        const agree = own.reduce((total, value, axis) => total + value * (side[axis] ?? 0), 0);
        if (agree < 0.75 * size * Math.hypot(...side)) continue;
        for (const [axis, value] of side.entries()) sum[axis] = (sum[axis] ?? 0) + value;
      }
      spots.set(spot(corner), at * 3);
      normals.set(sum.map((value) => value / (Math.hypot(...sum) || 1)), at * 3);
      const first = (corners[at - (at % 3)] ?? 0) * 2;
      colors.set([swatches[first] ?? 0.5, swatches[first + 1] ?? 0.5], at * 2);
    }
    const create = (type: "VEC2" | "VEC3", values: Float32Array<ArrayBuffer>) =>
      document.createAccessor().setType(type).setArray(values).setBuffer(buffer);
    face.setAttribute("POSITION", create("VEC3", spots)).setAttribute("NORMAL", create("VEC3", normals));
    if (swatches.length > 0) face.setAttribute("TEXCOORD_0", create("VEC2", colors));
    face.getIndices()?.setArray(Uint32Array.from(corners, (_, at) => at));
  }
}

async function write(document: Document): Promise<Uint8Array> {
  await document.transform(
    weld(),
    reorder({ encoder: MeshoptEncoder, target: "size" }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 8 }),
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH] }),
    prune(),
  );
  for (const node of document.getRoot().listNodes()) {
    const [face] = node.getMesh()?.listPrimitives() ?? [];
    if (face !== undefined) node.setName(`${jointOf(node)}_${face.getMaterial()?.getName()}`);
  }
  return io.writeBinary(document);
}

const open = async (glb: Uint8Array): Promise<Document> => {
  const document = await io.readBinary(glb);
  document.setLogger({ debug: () => {}, info: () => {}, warn: console.warn, error: console.error });
  return document;
};

type Moves = Readonly<Record<string, Move>>;
/** The joints tell the game how they move. */
function describeJoints(document: Document, moves: Moves): void {
  for (const node of document.getRoot().listNodes()) {
    const move = moves[node.getName()];
    if (move === undefined || node.getMesh() !== null) continue;
    const axis = toFile(move.slide ?? move.turn ?? [0, 0, 1]).map((value) => value + 0);
    node.setExtras({ [move.slide === undefined ? "turn" : "slide"]: axis, most: move.most });
  }
}

/** As the parts are, in a moment: for looking while you work. */
export async function draft(glb: Uint8Array, moves: Moves = {}): Promise<Uint8Array> {
  const document = await open(glb);
  describeJoints(document, moves);
  shareMaterials(document);
  await document.transform(join({ keepNamed: false }));
  return write(document);
}

/** Marks the corners that no level may take out. All the meshes have it, or they could not be joined. */
const keepMark = "_KEEP";
function markKept(document: Document, keep: readonly string[]): void {
  const buffer = document.getRoot().listBuffers()[0] ?? null;
  for (const face of document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
    const isKept = keep.includes(face.getMaterial()?.getName() ?? "");
    const marks = new Uint8Array(face.getAttribute("POSITION")?.getCount() ?? 0).fill(isKept ? 1 : 0);
    face.setAttribute(keepMark, document.createAccessor().setType("SCALAR").setArray(marks).setBuffer(buffer));
  }
}

/** Without what nobody sees. The far version is one piece, and its wheels do not turn. */
async function bare(glb: Uint8Array, keep: readonly string[], isFar: boolean): Promise<Uint8Array> {
  const document = await open(glb);
  if (isFar) lightLenses(document);
  else markKept(document, keep);
  shareMaterials(document, isFar);
  if (isFar) await document.transform(flatten());
  await document.transform(join({ keepNamed: false }), weld());
  cleanUp(document, isFar);
  await document.transform(prune(), weld());
  return io.writeBinary(document);
}

/** What the game loads: each level with no more triangles than it may have, and how many meters its surfaces moved. */
export async function finish(
  glb: Uint8Array,
  { levels, moves, keep }: Pick<Vehicle, "levels" | "moves" | "keep">,
): Promise<Map<string, { readonly file: Uint8Array; readonly moved: number }>> {
  const files = new Map<string, { file: Uint8Array; moved: number }>();
  const near = await bare(glb, keep, false);
  for (const [name, triangles] of Object.entries(levels)) {
    const document = await open(name === "far" ? await bare(glb, keep, true) : near);
    describeJoints(document, moves);
    const moved = reduce(document, triangles);
    if (name === "far") renewNormals(document);
    files.set(name, { file: await write(document), moved });
  }
  return files;
}
