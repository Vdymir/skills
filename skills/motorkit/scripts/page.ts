/** What runs in the browser of the studio: it draws a vehicle alone and lays out the pictures. */
import {
  ACESFilmicToneMapping,
  BackSide,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import type { BufferGeometry, Side, Texture } from "three";
import { castShadowFrom, loadVehicle } from "../game/loadVehicle.ts";
import { toFile } from "./looks.ts";
import type { Camera, PhotoCamera, Vehicle } from "./vehicle.ts";

export interface Order {
  readonly limits: Vehicle["limits"];
  readonly cameras: Readonly<Record<string, Camera>>;
  readonly views: readonly string[];
  /** One picture of each view for each of these, side by side when there are no references. */
  readonly levels: readonly string[];
  /** The level that casts the shadow of the others. */
  readonly caster: string | undefined;
  readonly light: "studio" | "sun";
  readonly only: readonly string[];
  readonly wire: readonly string[];
  /** Names of the views that have a picture of the reference, and of an earlier run. */
  readonly references: readonly string[];
  readonly earlier: readonly string[];
  readonly crops: readonly (readonly [view: string, x: number, y: number, w: number, h: number])[];
  /** Degrees, or meters for what slides. */
  readonly moves: readonly (readonly [joint: string, amount: number])[];
  readonly isGrid: boolean;
  readonly isLit: boolean;
  /** Pink where the inside of a face is seen. Three.js leaves it out, so there is a hole there. */
  readonly isBacks: boolean;
  readonly size: readonly [width: number, height: number];
}

const turn = (spot: readonly number[]) => new Vector3(...toFile(spot));
const ink = (strength: number) => new Color(strength, strength, strength);

/** Large soft lights over the vehicle, as in a photo studio, or an open sky over a gray ground. */
function createSurroundings(renderer: WebGLRenderer, isSun: boolean): Texture {
  const scene = new Scene();
  const add = (geometry: BufferGeometry, color: Color, side: Side = DoubleSide) => {
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ color, side }));
    scene.add(mesh);
    return mesh;
  };
  if (isSun) {
    add(new SphereGeometry(30, 32, 16), new Color(0.42, 0.6, 0.95), BackSide);
    const horizon = new SphereGeometry(29, 32, 6, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.14);
    add(horizon, new Color(1.1, 1.15, 1.2), BackSide);
  } else {
    add(new SphereGeometry(30, 32, 16), ink(0.3), BackSide);
    for (const [width, height, x, y, z, strength] of [
      [14, 5, 0, 11, 0, 5],
      [4, 12, 12, 6, 6, 2.6],
      [4, 12, -12, 6, 6, 2.6],
      [12, 3, 0, 7, -13, 2.2],
      [12, 3, 0, 7, 13, 2.2],
    ] as const) {
      const box = add(new PlaneGeometry(width, height), ink(strength));
      box.position.set(x, y, z);
      box.lookAt(0, 0, 0);
    }
  }
  const floor = add(new CircleGeometry(28, 32), ink(isSun ? 0.2 : 0.12));
  floor.rotateX(-Math.PI / 2).position.y = -2;
  return new PMREMGenerator(renderer).fromScene(scene, 0.02).texture;
}

const load = async (path: string) => createImageBitmap(await (await fetch(path)).blob());

/** How much a photo is scaled to fit whole in our pictures, and where its corner falls. */
function fit([width, height]: Order["size"], [w = 1, h = 1]: readonly number[]) {
  const by = Math.min(width / w, height / h);
  return { by, left: (width - w * by) / 2, top: (height - h * by) / 2 };
}

/** A photo with its margins, and with all of its pixels. */
function fitPhoto(photo: ImageBitmap, size: Order["size"]): ImageBitmap {
  const { by, left, top } = fit(size, [photo.width, photo.height]);
  const canvas = new OffscreenCanvas(size[0] / by, size[1] / by);
  canvas.getContext("2d")?.drawImage(photo, left / by, top / by);
  return canvas.transferToImageBitmap();
}

/** Places ours over the photo: the same spot, turn and lens, and the same margins around it. */
function aimAsPhoto(camera: PerspectiveCamera, photo: PhotoCamera, size: Order["size"]): void {
  const [x = 0, y = 0] = photo.center;
  const { by, left, top } = fit(size, photo.size);
  const [ahead, up] = [turn(photo.ahead), turn(photo.up)];
  const axes = new Matrix4().makeBasis(ahead.clone().cross(up), up, ahead.clone().negate());
  camera.position.copy(turn(photo.at));
  camera.quaternion.setFromRotationMatrix(axes);
  const near = camera.near / (photo.focal * by);
  camera.projectionMatrix.makePerspective(
    -(left + x * by) * near,
    (size[0] - left - x * by) * near,
    (top + y * by) * near,
    -(size[1] - top - y * by) * near,
    camera.near,
    camera.far,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
}

function createSheet(columns: number, rows: number, width: number, height: number) {
  const canvas = new OffscreenCanvas(columns * width, rows * height);
  const pen = canvas.getContext("2d");
  if (pen === null) throw new Error("No canvas");
  pen.font = "600 20px system-ui, sans-serif";
  return {
    pen,
    label: (text: string, column: number, row: number) => {
      pen.fillStyle = "#14161a";
      pen.fillText(text, column * width + 16, row * height + 30);
    },
    finish: async () => {
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
      return [...new Uint8Array(await blob.arrayBuffer())];
    },
  };
}

async function shoot(order: Order) {
  const [width, height] = order.size;
  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const isSun = order.light === "sun";
  const scene = new Scene();
  // A back is pink, and what lets you see through the vehicle is as bright as this. Black parts need a gray one.
  scene.background = new Color(order.isBacks ? "#d7ff3a" : isSun ? "#9db4cf" : "#7c8187");
  scene.environment = createSurroundings(renderer, isSun);
  const sun = new DirectionalLight("#fff1dd", isSun ? 3.6 : 1.1);
  if (isSun) sun.position.set(-15, 22, -17);
  else sun.position.set(13, 24, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 60 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.012;
  scene.add(sun);
  const ground = new Mesh(
    new PlaneGeometry(200, 200).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: isSun ? "#6b6c6e" : "#181818", roughness: 0.95 }),
  );
  ground.position.y = Math.min(...order.limits.wheels.map(({ center, radius }) => center[2] - radius));
  ground.receiveShadow = true;
  ground.visible = isSun;
  scene.add(ground);

  const camera = new PerspectiveCamera(30, width / height, 0.05, 300);
  const aim = (view: string) => {
    const way = order.cameras[view] ?? [[4.5, -6, 2], [0, 0, 0.5], 30];
    if ("focal" in way) return aimAsPhoto(camera, way, order.size);
    const [from, to, fov] = way;
    camera.fov = fov;
    camera.position.copy(turn(from));
    camera.lookAt(turn(to));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };

  const counts: { level: string; triangles: number; draws: number }[] = [];
  const pictures = new Map<string, ImageBitmap>();
  const files: [name: string, bytes: number[]][] = [];
  const nameOf = (view: string, level: string) => (level === order.levels[0] ? view : `${view}-${level}`);
  for (const level of order.levels) {
    const vehicle = await loadVehicle(`/model/${level}`);
    let [triangles, draws] = [0, 0];
    const shown: Mesh[] = [];
    for (const [name, amount] of order.moves) vehicle.move(name, amount);
    for (const material of vehicle.materials.values()) {
      if (!order.isLit) material.emissiveIntensity = 0;
      if (order.wire.includes(material.name)) material.wireframe = true;
    }
    vehicle.model.traverse((item) => {
      if (!(item instanceof Mesh)) return;
      const { index, attributes } = item.geometry;
      triangles += (index?.count ?? attributes.position.count) / 3;
      draws++;
      const isGlass = item.material.transparent;
      item.castShadow = !isGlass;
      item.receiveShadow = !isGlass;
      if (order.only.length > 0 && !order.only.includes(item.material.name)) item.visible = false;
      if (item.visible && !isGlass) shown.push(item);
    });
    if (order.isBacks) {
      const pink = new MeshBasicMaterial({ color: "#ff2fb3", side: BackSide, toneMapped: false });
      for (const mesh of shown) mesh.add(new Mesh(mesh.geometry, pink));
    }
    counts.push({ level, triangles, draws });
    const caster = order.caster === undefined || order.caster === level ? undefined : await loadVehicle(`/model/${order.caster}`);
    if (caster !== undefined) castShadowFrom(caster, vehicle);
    scene.add(vehicle.model);
    for (const view of order.views) {
      aim(view);
      renderer.render(scene, camera);
      pictures.set(nameOf(view, level), await createImageBitmap(canvas));
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
      if (blob !== null) files.push([`${nameOf(view, level)}.png`, [...new Uint8Array(await blob.arrayBuffer())]]);
    }
    scene.remove(vehicle.model);
    vehicle.dispose();
    caster?.dispose();
  }

  const references = new Map<string, ImageBitmap>();
  for (const view of order.references) {
    const picture = await load(`/reference/${view}`);
    const way = order.cameras[view];
    const isPhoto = way !== undefined && "focal" in way;
    references.set(view, isPhoto ? fitPhoto(picture, order.size) : picture);
  }

  // The reference and then each level, or one level alone in two columns.
  const isPaired = references.size > 0;
  const columnsOf = (view: string) => [
    ...(isPaired ? [references.get(view)] : []),
    ...order.levels.map((level) => pictures.get(nameOf(view, level))),
  ];
  const shown = isPaired ? order.views.filter((view) => references.has(view)) : order.views;
  const across = order.levels.length + (isPaired ? 1 : 0);
  if (shown.length > 0) {
    const columns = across > 1 ? across : Math.min(2, shown.length);
    const sheet = createSheet(columns, across > 1 ? shown.length : Math.ceil(shown.length / columns), width, height);
    for (const [index, view] of shown.entries()) {
      for (const [side, picture] of columnsOf(view).entries()) {
        const [column, row] = across > 1 ? [side, index] : [index % columns, Math.floor(index / columns)];
        if (picture !== undefined) sheet.pen.drawImage(picture, column * width, row * height, width, height);
        const level = order.levels[isPaired ? side - 1 : side];
        sheet.label(level === undefined ? view : order.levels.length > 1 ? `${view}, ${level}` : view, column, row);
      }
    }
    files.push(["sheet.jpg", await sheet.finish()]);
  }

  if (order.crops.length > 0) {
    const sheet = createSheet(across, order.crops.length, width, height);
    for (const [row, [view, x, y, w, h]] of order.crops.entries()) {
      for (const [column, picture] of columnsOf(view).entries()) {
        if (picture === undefined) continue;
        // All are read in the pixels of our picture, whatever the size of the other one.
        const by = picture.width / width;
        const box = [x * by, y * by, w * by, h * by] as const;
        sheet.pen.drawImage(picture, ...box, column * width, row * height, width, height);
      }
      sheet.label(view, 0, row);
    }
    files.push(["crops.jpg", await sheet.finish()]);
  }

  if (order.earlier.length > 0) {
    const sheet = createSheet(2, Math.ceil(order.earlier.length / 2), width, height);
    for (const [index, view] of order.earlier.entries()) {
      const [x, y] = [(index % 2) * width, Math.floor(index / 2) * height];
      const now = pictures.get(view);
      if (now === undefined) continue;
      const pair = createSheet(1, 1, width, height).pen;
      pair.drawImage(await load(`/earlier/${view}`), 0, 0, width, height);
      pair.globalCompositeOperation = "difference";
      pair.drawImage(now, 0, 0);
      // Each pass doubles what changed.
      pair.globalCompositeOperation = "lighter";
      for (let pass = 0; pass < 2; pass++) pair.drawImage(pair.canvas, 0, 0);
      sheet.pen.drawImage(pair.canvas, x, y);
      sheet.label(view, index % 2, Math.floor(index / 2));
    }
    files.push(["changes.jpg", await sheet.finish()]);
  }

  if (order.isGrid) {
    const sheet = createSheet(1, order.views.length, width, height);
    for (const [row, view] of order.views.entries()) {
      aim(view);
      const picture = references.get(view) ?? pictures.get(view);
      if (picture !== undefined) sheet.pen.drawImage(picture, 0, row * height, width, height);
      drawGrid(sheet.pen, order.limits, camera, view, [width, height, row * height]);
      sheet.label(view, 0, row);
    }
    files.push(["grid.jpg", await sheet.finish()]);
  }
  renderer.dispose();
  return { files, counts };
}

/** The axes in meters, the circles of the wheels and the box of the physics over a picture. */
function drawGrid(
  pen: OffscreenCanvasRenderingContext2D,
  { min, max, wheels }: Vehicle["limits"],
  camera: PerspectiveCamera,
  view: string,
  [width, height, top]: readonly [number, number, number],
): void {
  const put = (...place: readonly number[]) => {
    const spot = turn(place).project(camera);
    return [((spot.x + 1) / 2) * width, top + ((1 - spot.y) / 2) * height] as const;
  };
  const line = (spots: readonly (readonly number[])[], color: string, thick = 1) => {
    pen.strokeStyle = color;
    pen.lineWidth = thick;
    pen.beginPath();
    for (const spot of spots) pen.lineTo(...put(...spot));
    pen.stroke();
  };
  for (const { center, radius } of wheels) {
    const around = Array.from({ length: 49 }, (_, index) => (index / 48) * Math.PI * 2);
    const [x, y, z] = center;
    line(around.map((angle) => [x, y + Math.cos(angle) * radius, z + Math.sin(angle) * radius]), "#39ff88", 2);
  }
  for (const z of [min[2], max[2]]) {
    const [a, b, c, d] = [[min[0], min[1], z], [max[0], min[1], z], [max[0], max[1], z], [min[0], max[1], z]] as const;
    line([a, b, c, d, a], "#ff5ca8", 1.5);
  }
  const place = {
    side: (u: number, v: number) => [max[0] * 0.9, u, v],
    right: (u: number, v: number) => [min[0] * 0.9, u, v],
    front: (u: number, v: number) => [u, min[1], v],
    rear: (u: number, v: number) => [u, max[1], v],
    top: (u: number, v: number) => [u, v, (min[2] + max[2]) / 2],
  }[view];
  if (place === undefined) return;
  const [across, up] = [view === "side" || view === "right" ? 1 : 0, view === "top" ? 1 : 2] as const;
  const lines = (way: 0 | 1 | 2) => {
    const [from, to] = [Math.ceil(min[way] * 10), Math.floor(max[way] * 10)];
    return Array.from({ length: to - from + 1 }, (_, index) => (from + index) / 10);
  };
  const color = (value: number) => (Math.round(value * 10) % 5 === 0 ? "#4fd8ffaa" : "#4fd8ff33");
  pen.font = "13px ui-monospace, monospace";
  pen.fillStyle = "#a8ecff";
  /** As many numbers as there is room for, a bit away from the end of their line. */
  const write = (values: readonly number[], room: number, spot: (value: number) => readonly number[], x: number, y: number) => {
    const [one, two] = [put(...spot(0)), put(...spot(0.1))];
    const step = [1, 5].find((count) => Math.hypot(two[0] - one[0], two[1] - one[1]) * count > room) ?? 10;
    for (const value of values.filter((item) => Math.round(item * 10) % step === 0)) {
      const [left, below] = put(...spot(value));
      pen.fillText(value.toFixed(1), left + x, below + y);
    }
  };
  for (const u of lines(across)) line([place(u, min[up]), place(u, max[up])], color(u));
  for (const v of lines(up)) line([place(min[across], v), place(max[across], v)], color(v));
  pen.textAlign = "center";
  write(lines(across), 36, (u) => place(u, min[up]), 0, 15);
  pen.textAlign = "right";
  write(lines(up), 16, (v) => place(min[across], v), view === "side" ? -8 : 0, 4);
  pen.textAlign = "left";
}

Object.assign(window, { shoot, isReady: true });
