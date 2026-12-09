// The stage: the renderer, the camera, the physics and the things that can fall and break.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { RAPIER };

/** Inner size of the room, in metres. The open side faces the camera. */
export const ROOM = { half: 2.4, top: 2.9, back: -1, front: 1.4 } as const;

const STATIC = 1;
const PROP = 2;
const SHARD = 4;
const CAT = 8;
const BOUND = 16;
const pack = (member: number, filter: number): number => (member << 16) | filter;

export const GROUPS = {
  solid: pack(STATIC, PROP | SHARD | CAT),
  /** Walls that nobody sees: the open side of the room and the lid. */
  bound: pack(BOUND, PROP | SHARD | CAT),
  prop: pack(PROP, STATIC | BOUND | PROP | CAT),
  shard: pack(SHARD, STATIC | BOUND),
  /** The body of the cat pushes things and goes through the furniture; its path is found with `path`. */
  cat: pack(CAT, PROP),
  path: pack(CAT, STATIC | BOUND),
  aim: pack(CAT, STATIC | PROP),
} as const;

export type Sound = 'glass' | 'ceramic' | 'wood' | 'soft' | 'metal' | 'paper';
type Vec = [number, number, number];

export interface Shape {
  kind: 'box' | 'cyl' | 'ball' | 'cone';
  /** box: width, height, depth. cyl and cone: radius, height. ball: radius. */
  size: Vec;
  /** Centre of the shape, measured from the base of the thing. */
  at: Vec;
  mass?: number;
}

/** What a thing is: its look, its body and what it is worth. */
export interface Kind {
  /** Set by the room: 'vase', 'mug' and so on. */
  name?: string;
  mesh: THREE.Object3D;
  shapes: Shape[];
  mass: number;
  value: number;
  sound: Sound;
  /** Speed lost in one step (m/s) that breaks the thing. Without it the thing does not break. */
  breakAt?: number;
  colors: number[];
  reach: number;
  /** Counts as knocked down when it lies on its side. */
  topple?: boolean;
  bounce?: number;
  grip?: number;
  down?: (prop: Prop, world: World) => void;
}

export interface Prop {
  kind: Kind;
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  /** Where the thing stood at the start. */
  rest: THREE.Vector3;
  hung: boolean;
  scored: boolean;
  alive: boolean;
  speed: number;
}

export interface Pick {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  prop: Prop | null;
}

const SHARDS = 260;
const UP = new THREE.Vector3(0, 1, 0);

function dispose(root: THREE.Object3D, materials = true): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.geometry) return;
    mesh.geometry.dispose();
    // Materials are shared between things: they go only when the room is emptied.
    if (!materials) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      (material as THREE.MeshStandardMaterial).map?.dispose();
      material.dispose();
    }
  });
}

export class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.5, 80);
  readonly renderer: THREE.WebGLRenderer;
  physics!: RAPIER.World;
  props: Prop[] = [];
  /** Called for each knock: the material, how hard (0 to 1), where, and whether the thing broke. */
  onHit: (sound: Sound, strength: number, at: THREE.Vector3, broke: boolean) => void = () => {};
  onScore: (prop: Prop, at: THREE.Vector3) => void = () => {};
  /** Run each frame with the time in seconds: lights that flicker, snow. */
  tickers: ((time: number) => void)[] = [];

  private readonly host: HTMLElement;
  private readonly environment: THREE.Texture;
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly byBody = new Map<number, Prop>();
  private fixed!: RAPIER.RigidBody;
  private shardMesh!: THREE.InstancedMesh;
  private shardBody: (RAPIER.RigidBody | null)[] = [];
  private shardSize: THREE.Vector3[] = [];
  private shardAge = new Float32Array(SHARDS);
  private shardNext = 0;
  private distance = 8;
  private maxPan = 0;
  private pan = 0;
  private zoom = 0;
  private readonly caster = new THREE.Raycaster();
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly position = new THREE.Vector3();

  /** Throws when the browser has no WebGL. */
  static async create(host: HTMLElement): Promise<World> {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    await RAPIER.init();
    return new World(host, renderer);
  }

  private constructor(host: HTMLElement, renderer: THREE.WebGLRenderer) {
    this.host = host;
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    host.append(renderer.domElement);
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.background = new THREE.Color(0x0a261d);
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.32;
    this.reset();
    this.resize();
  }

  /** Empties the room: no furniture, no things, a new physics world. */
  reset(): void {
    for (const child of [...this.scene.children]) {
      this.scene.remove(child);
      dispose(child);
    }
    this.materials.clear();
    this.physics?.free();
    this.physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.fixed = this.physics.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.props = [];
    this.byBody.clear();
    this.tickers = [];

    this.scene.add(new THREE.HemisphereLight(0xcfdcff, 0x5a4030, 0.8));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.3);
    key.position.set(-2.4, 5.6, 6.4);
    key.target.position.set(0, 1, -0.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const frustum = key.shadow.camera;
    frustum.left = -3.8;
    frustum.right = 3.8;
    frustum.top = 3.4;
    frustum.bottom = -2.8;
    frustum.near = 1;
    frustum.far = 18;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    this.scene.add(key, key.target);

    const shard = new THREE.MeshStandardMaterial({ roughness: 0.35 });
    this.shardMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), shard, SHARDS);
    this.shardMesh.count = 0;
    this.shardMesh.frustumCulled = false;
    this.shardMesh.receiveShadow = true;
    this.scene.add(this.shardMesh);
    this.shardBody = [];
    this.shardSize = [];
    this.shardNext = 0;
  }

  /** One shared material for each colour and finish. */
  mat(color: number, roughness = 0.7, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const key = `${color}/${roughness}/${JSON.stringify(more)}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness, ...more });
      this.materials.set(key, material);
    }
    return material;
  }

  /** A box that does not move, from corner to corner. Without a material it is a wall that nobody sees. */
  solid(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: THREE.Material | null, round = 0.012, groups: number = GROUPS.solid): void {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const collider = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      .setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
      .setCollisionGroups(groups)
      .setFriction(0.8);
    this.physics.createCollider(collider, this.fixed);
    if (material) this.deco(x0, x1, y0, y1, z0, z1, material, round);
  }

  /** A box to look at, with no body. */
  deco(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material: THREE.Material, round = 0.012): THREE.Mesh {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const radius = Math.min(round, w / 2.01, h / 2.01, d / 2.01);
    const geometry = radius > 0 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  /** An upright post that does not move. */
  post(x: number, z: number, y0: number, y1: number, radius: number, material: THREE.Material): void {
    const collider = RAPIER.ColliderDesc.cylinder((y1 - y0) / 2, radius)
      .setTranslation(x, (y0 + y1) / 2, z)
      .setCollisionGroups(GROUPS.solid);
    this.physics.createCollider(collider, this.fixed);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, y1 - y0, 16), material);
    mesh.position.set(x, (y0 + y1) / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  /** Puts a thing in the room with its base at x, y, z. A hung thing stays in place until the cat touches it. */
  place(kind: Kind, x: number, y: number, z: number, turn: number | Vec = 0, hung = false): Prop {
    const euler = typeof turn === 'number' ? new THREE.Euler(0, turn, 0) : new THREE.Euler(turn[0], turn[1], turn[2]);
    const q = new THREE.Quaternion().setFromEuler(euler);
    const desc = (hung ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic())
      .setTranslation(x, y, z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setAngularDamping(0.3)
      .setLinearDamping(0.03)
      .setSleeping(true);
    const body = this.physics.createRigidBody(desc);
    for (const shape of kind.shapes) {
      const [a, b, c] = shape.size;
      const collider =
        shape.kind === 'box' ? RAPIER.ColliderDesc.cuboid(a / 2, b / 2, c / 2)
        : shape.kind === 'cyl' ? RAPIER.ColliderDesc.cylinder(b / 2, a)
        : shape.kind === 'cone' ? RAPIER.ColliderDesc.cone(b / 2, a)
        : RAPIER.ColliderDesc.ball(a);
      collider
        .setTranslation(shape.at[0], shape.at[1], shape.at[2])
        .setMass(shape.mass ?? kind.mass / kind.shapes.length)
        .setFriction(kind.grip ?? 0.6)
        .setRestitution(kind.bounce ?? 0.12)
        .setCollisionGroups(GROUPS.prop);
      this.physics.createCollider(collider, body);
    }
    kind.mesh.position.set(x, y, z);
    kind.mesh.quaternion.copy(q);
    this.scene.add(kind.mesh);
    const prop: Prop = { kind, body, mesh: kind.mesh, rest: new THREE.Vector3(x, y, z), hung, scored: false, alive: true, speed: 0 };
    this.props.push(prop);
    this.byBody.set(body.handle, prop);
    return prop;
  }

  /** Lets a hung thing fall. */
  release(prop: Prop, push: THREE.Vector3): void {
    if (!prop.hung || !prop.alive) return;
    prop.hung = false;
    prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    prop.body.applyImpulse({ x: push.x * 0.2, y: 0.1, z: Math.abs(push.z) * 0.2 + 0.25 }, true);
  }

  /** Wakes the things near a point, so that the cat can push them. */
  wake(at: THREE.Vector3, reach: number, each?: (prop: Prop, distance: number) => void): void {
    for (const prop of this.props) {
      if (!prop.alive) continue;
      const t = prop.body.translation();
      const distance = Math.hypot(t.x - at.x, t.y + prop.kind.reach * 0.6 - at.y, t.z - at.z);
      if (distance > reach + prop.kind.reach) continue;
      if (prop.hung) each?.(prop, distance);
      else if (prop.body.isSleeping()) prop.body.wakeUp();
    }
  }

  /** Moves time on by dt seconds: the bodies, what broke and what fell. */
  step(dt: number): void {
    this.physics.timestep = dt;
    this.physics.step();
    for (const prop of this.props) {
      if (!prop.alive || prop.hung) continue;
      const body = prop.body;
      if (body.isSleeping()) {
        prop.speed = 0;
        continue;
      }
      const t = body.translation();
      const q = body.rotation();
      const v = body.linvel();
      prop.mesh.position.set(t.x, t.y, t.z);
      prop.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      const speed = Math.hypot(v.x, v.y, v.z);
      const change = speed - prop.speed;
      prop.speed = speed;
      if (t.y < -3) {
        this.remove(prop);
        continue;
      }
      if (prop.kind.breakAt !== undefined && -change > prop.kind.breakAt) {
        this.shatter(prop);
        continue;
      }
      if (Math.abs(change) > 0.8) this.onHit(prop.kind.sound, Math.min(1, Math.abs(change) / 4), prop.mesh.position, false);
      const upright = 1 - 2 * (q.x * q.x + q.z * q.z);
      // Down: it fell, or it is far from its place. A tall thing is down when it lies on its side.
      const moved = Math.hypot(t.x - prop.rest.x, t.z - prop.rest.z);
      const down = prop.kind.topple === true ? upright < 0.64 : moved > 0.45;
      if (!prop.scored && (t.y < prop.rest.y - 0.22 || down)) this.score(prop);
    }
    for (let i = 0; i < this.shardMesh.count; i++) {
      const body = this.shardBody[i];
      if (!body) continue;
      const t = body.translation();
      const q = body.rotation();
      this.matrix.compose(this.position.set(t.x, t.y, t.z), this.quaternion.set(q.x, q.y, q.z, q.w), this.shardSize[i]!);
      this.shardMesh.setMatrixAt(i, this.matrix);
      this.shardAge[i] = this.shardAge[i]! + dt;
      if (this.shardAge[i]! > 5 || t.y < -3) {
        this.physics.removeRigidBody(body);
        this.shardBody[i] = null;
      }
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
  }

  private score(prop: Prop): void {
    prop.scored = true;
    const at = prop.mesh.position.clone();
    at.y += prop.kind.reach * 0.5;
    prop.kind.down?.(prop, this);
    this.onScore(prop, at);
  }

  private remove(prop: Prop): void {
    prop.alive = false;
    this.byBody.delete(prop.body.handle);
    this.physics.removeRigidBody(prop.body);
    this.scene.remove(prop.mesh);
    dispose(prop.mesh, false);
  }

  /** Breaks a thing into pieces. */
  shatter(prop: Prop): void {
    if (!prop.alive) return;
    const v = prop.body.linvel();
    const at = prop.mesh.localToWorld(new THREE.Vector3(0, prop.kind.reach * 0.6, 0));
    this.burst(at, new THREE.Vector3(v.x, v.y, v.z), prop.kind.colors, prop.kind.reach);
    this.onHit(prop.kind.sound, 1, at, true);
    if (!prop.scored) this.score(prop);
    this.remove(prop);
  }

  private burst(at: THREE.Vector3, velocity: THREE.Vector3, colors: number[], reach: number): void {
    const count = Math.round(THREE.MathUtils.clamp(5 + reach * 45, 6, 14));
    const color = new THREE.Color();
    for (let n = 0; n < count; n++) {
      const i = this.shardNext;
      this.shardNext = (this.shardNext + 1) % SHARDS;
      this.shardMesh.count = Math.max(this.shardMesh.count, i + 1);
      const old = this.shardBody[i];
      if (old) this.physics.removeRigidBody(old);
      const size = reach * (0.22 + Math.random() * 0.3);
      const scale = new THREE.Vector3(size, size * 0.28, size * (0.5 + Math.random() * 0.5));
      const spin = () => (Math.random() - 0.5) * 2;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(spin() * 3, spin() * 3, spin() * 3));
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(at.x + spin() * reach * 0.5, at.y + spin() * reach * 0.5, at.z + spin() * reach * 0.5)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinvel(velocity.x * 0.5 + spin() * 1.6, Math.abs(velocity.y) * 0.25 + 0.6 + Math.random() * 1.6, velocity.z * 0.5 + spin() * 1.6)
        .setAngvel({ x: spin() * 12, y: spin() * 12, z: spin() * 12 })
        .setLinearDamping(0.2)
        .setAngularDamping(1.2);
      const body = this.physics.createRigidBody(desc);
      const collider = RAPIER.ColliderDesc.cuboid(scale.x * 0.5, scale.y * 0.6, scale.z * 0.5)
        .setCollisionGroups(GROUPS.shard)
        .setFriction(0.9)
        .setRestitution(0.2)
        .setMass(0.01);
      this.physics.createCollider(collider, body);
      this.shardBody[i] = body;
      this.shardSize[i] = scale;
      this.shardAge[i] = 0;
      this.shardMesh.setColorAt(i, color.setHex(colors[n % colors.length] ?? 0xffffff));
    }
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
  }

  /** What is under a point of the screen (x and y from -1 to 1). */
  pick(pointer: THREE.Vector2): Pick | null {
    this.caster.setFromCamera(pointer, this.camera);
    const { origin, direction } = this.caster.ray;
    const hit = this.physics.castRayAndGetNormal(new RAPIER.Ray(origin, direction), 80, true, undefined, GROUPS.aim);
    if (!hit) return null;
    const parent = hit.collider.parent();
    return {
      point: origin.clone().addScaledVector(direction, hit.timeOfImpact),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      prop: parent ? (this.byBody.get(parent.handle) ?? null) : null,
    };
  }

  /** Where a point of the room is on the page, in CSS pixels. */
  project(at: THREE.Vector3): { x: number; y: number } {
    const p = at.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.host.clientWidth, y: ((1 - p.y) / 2) * this.host.clientHeight };
  }

  resize(): void {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(width, height);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    // The camera goes back until the room is in the picture. A tall screen shows a part of the width and follows the cat.
    const halfWide = aspect >= 1 ? ROOM.half + 0.14 : 1.6;
    this.maxPan = ROOM.half + 0.14 - halfWide + (aspect >= 1 ? 0 : 0.1);
    const corners: THREE.Vector3[] = [];
    for (const x of [-halfWide, halfWide]) for (const y of [-0.12, ROOM.top + 0.05]) for (const z of [ROOM.back, ROOM.front]) corners.push(new THREE.Vector3(x, y, z));
    let [near, far] = [2, 60];
    for (let i = 0; i < 24; i++) {
      this.distance = (near + far) / 2;
      this.aim(0);
      this.camera.updateMatrixWorld();
      const inside = corners.every((corner) => {
        const p = this.position.copy(corner).project(this.camera);
        return Math.abs(p.x) <= 0.985 && p.y <= 0.95 && p.y >= -0.97;
      });
      if (inside) far = this.distance;
      else near = this.distance;
    }
    this.distance = far;
  }

  private aim(pan: number): void {
    this.eye.set(pan, 1.9, 0.2 + this.distance);
    this.look.set(pan, 1.36, 0.2);
    this.camera.position.copy(this.eye);
    this.camera.up.copy(UP);
    this.camera.lookAt(this.look);
  }

  /** Aims the camera: it follows `focus` sideways on a narrow screen and moves in by `zoom` (0 to 1). */
  view(dt: number, focus: THREE.Vector3, zoom: number, shake: number): void {
    const ease = 1 - Math.exp(-dt * 5);
    this.pan += (THREE.MathUtils.clamp(focus.x, -this.maxPan, this.maxPan) - this.pan) * ease;
    this.zoom += (zoom - this.zoom) * (1 - Math.exp(-dt * 7));
    this.aim(this.pan);
    this.eye.lerp(focus, 0.3 * this.zoom);
    this.look.lerp(focus, 0.62 * this.zoom);
    if (shake > 0) this.eye.add(this.position.set(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(shake));
    this.camera.position.copy(this.eye);
    this.camera.up.copy(UP);
    this.camera.lookAt(this.look);
  }

  render(time: number): void {
    for (const tick of this.tickers) tick(time);
    this.renderer.render(this.scene, this.camera);
  }
}
