// The cat: a body that bends and twists, four legs that reach for a place, a head and a tail.
import * as THREE from 'three';

/** Height of the middle of the body above the ground when the cat stands. */
export const STAND = 0.23;

export interface Pose {
  crouch: number;
  tuck: number;
  reach: number;
  stretch: number;
  splat: number;
}

export interface CatState {
  /** Middle of the body. */
  center: THREE.Vector3;
  heading: number;
  pitch: number;
  /** Turn of the back half about the spine, in radians. 0 is paws down. */
  roll: number;
  /** Turn of the front half, measured from the back half. */
  twist: number;
  pose: Pose;
  look: THREE.Vector3 | null;
  wide: boolean;
}

type Vec = [number, number, number];
type Stance = keyof Pose | 'stand';

const ORANGE = new THREE.Color(0xe8892b);
const STRIPE = new THREE.Color(0xbf641a);
const CREAM = new THREE.Color(0xfbe7c6);

/** Where each paw goes, measured from its shoulder or hip: to the side, down, forward. */
const FEET: Record<Stance, { front: Vec; rear: Vec }> = {
  stand: { front: [0, -0.165, 0.012], rear: [0, -0.165, -0.012] },
  crouch: { front: [0.012, -0.085, 0.045], rear: [0.012, -0.085, 0.01] },
  tuck: { front: [0.005, -0.1, 0.06], rear: [0.005, -0.1, 0.055] },
  reach: { front: [0.035, -0.176, 0.05], rear: [0.04, -0.176, -0.045] },
  stretch: { front: [0, -0.05, 0.17], rear: [0, -0.045, -0.17] },
  splat: { front: [0.13, -0.03, 0.08], rear: [0.13, -0.03, -0.08] },
};
/** The tail: how far it rises at its root and how much it curls, in radians. */
const TAIL: Record<Stance, [number, number]> = {
  stand: [0.75, 0.13],
  crouch: [0.2, 0.05],
  tuck: [0.35, -0.03],
  reach: [1.15, 0.03],
  stretch: [0.05, 0.02],
  splat: [-0.25, 0.05],
};
const STANCES: (keyof Pose)[] = ['crouch', 'tuck', 'reach', 'stretch', 'splat'];

const RINGS = 22;
const SIDES = 14;
const LENGTH = 0.4;
const KNOTS = [[0, 0.03], [0.07, 0.072], [0.22, 0.092], [0.5, 0.086], [0.78, 0.097], [0.93, 0.08], [1, 0.046]] as const;
const TAIL_POINTS = 10;
const TAIL_SIDES = 8;
const TAIL_STEP = 0.036;
const UPPER = 0.085;
const LOWER = 0.095;
const UP = new THREE.Vector3(0, 1, 0);

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function girth(s: number): number {
  for (let i = 1; i < KNOTS.length; i++) {
    const [s1, r1] = KNOTS[i]!;
    const [s0, r0] = KNOTS[i - 1]!;
    if (s <= s1) return r0 + (r1 - r0) * smooth(s0, s1, s);
  }
  return 0.046;
}

interface Leg {
  front: boolean;
  side: number;
  joint: THREE.Vector3;
  upper: THREE.Mesh;
  lower: THREE.Mesh;
  knee: THREE.Mesh;
  paw: THREE.Mesh;
}

export class Cat {
  /** Add this to the scene. It stays at the origin: the parts inside it move. */
  readonly object = new THREE.Group();
  readonly head = new THREE.Group();

  private readonly root = new THREE.Group();
  private readonly frontHalf = new THREE.Group();
  private readonly rearHalf = new THREE.Group();
  private readonly body: THREE.BufferGeometry;
  private readonly tail: THREE.BufferGeometry;
  private readonly legs: Leg[] = [];
  private readonly ears: THREE.Object3D[] = [];
  private readonly eyes: THREE.Object3D[] = [];
  private readonly pupils: THREE.Object3D[] = [];
  private readonly pose: Pose = { crouch: 0, tuck: 0, reach: 0, stretch: 0, splat: 0 };
  private readonly tailAt: THREE.Vector3[] = [];
  private tailSet = false;
  private arch = 0.2;
  private time = 0;
  private blink = 2;
  private lookYaw = 0;
  private lookPitch = 0;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly e = new THREE.Vector3();

  constructor() {
    const fur = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.8, sheen: 1, sheenRoughness: 0.5, sheenColor: 0xffd7a6 });
    const coat = new THREE.MeshPhysicalMaterial({ color: ORANGE, roughness: 0.8, sheen: 1, sheenRoughness: 0.5, sheenColor: 0xffd7a6 });
    const cream = new THREE.MeshPhysicalMaterial({ color: CREAM, roughness: 0.8, sheen: 0.6, sheenRoughness: 0.5, sheenColor: 0xffffff });
    const white = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.8 });
    const pink = new THREE.MeshStandardMaterial({ color: 0xee9aa4, roughness: 0.6 });

    // The body: rings along the spine. The points are set again each frame.
    const count = RINGS * SIDES + 2;
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < RINGS; i++) {
      const s = i / (RINGS - 1);
      for (let j = 0; j < SIDES; j++) {
        const up = Math.sin((j / SIDES) * Math.PI * 2);
        const belly = Math.max(smooth(0.25, 0.6, -up), smooth(0.86, 0.97, s) * smooth(-0.5, 0.1, -up));
        const stripe = smooth(0.55, 0.9, Math.abs(Math.sin(s * Math.PI * 6.5))) * smooth(0, 0.45, up);
        color.copy(ORANGE).lerp(STRIPE, stripe * 0.9).lerp(CREAM, belly);
        color.toArray(colors, (i * SIDES + j) * 3);
      }
    }
    ORANGE.toArray(colors, RINGS * SIDES * 3);
    CREAM.toArray(colors, (RINGS * SIDES + 1) * 3);
    const index: number[] = [];
    for (let i = 0; i < RINGS - 1; i++) {
      for (let j = 0; j < SIDES; j++) {
        const [p, q] = [i * SIDES + j, i * SIDES + ((j + 1) % SIDES)];
        index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
      }
    }
    for (let j = 0; j < SIDES; j++) {
      index.push(RINGS * SIDES, (j + 1) % SIDES, j);
      index.push(RINGS * SIDES + 1, (RINGS - 1) * SIDES + j, (RINGS - 1) * SIDES + ((j + 1) % SIDES));
    }
    this.body = new THREE.BufferGeometry();
    this.body.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.body.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.body.setIndex(index);
    this.root.add(this.cast(new THREE.Mesh(this.body, fur)));

    // The tail: rings along a chain of points, in the space of the room.
    const tailCount = TAIL_POINTS * TAIL_SIDES + 1;
    const tailColors = new Float32Array(tailCount * 3);
    for (let i = 0; i < TAIL_POINTS; i++) {
      color.copy(i >= TAIL_POINTS - 2 ? CREAM : i % 3 === 1 ? STRIPE : ORANGE);
      for (let j = 0; j < TAIL_SIDES; j++) color.toArray(tailColors, (i * TAIL_SIDES + j) * 3);
    }
    CREAM.toArray(tailColors, TAIL_POINTS * TAIL_SIDES * 3);
    const tailIndex: number[] = [];
    for (let i = 0; i < TAIL_POINTS - 1; i++) {
      for (let j = 0; j < TAIL_SIDES; j++) {
        const [p, q] = [i * TAIL_SIDES + j, i * TAIL_SIDES + ((j + 1) % TAIL_SIDES)];
        tailIndex.push(p, q, p + TAIL_SIDES, q, q + TAIL_SIDES, p + TAIL_SIDES);
      }
    }
    for (let j = 0; j < TAIL_SIDES; j++) tailIndex.push(TAIL_POINTS * TAIL_SIDES, (TAIL_POINTS - 1) * TAIL_SIDES + j, (TAIL_POINTS - 1) * TAIL_SIDES + ((j + 1) % TAIL_SIDES));
    this.tail = new THREE.BufferGeometry();
    this.tail.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tailCount * 3), 3));
    this.tail.setAttribute('color', new THREE.BufferAttribute(tailColors, 3));
    this.tail.setIndex(tailIndex);
    const tail = this.cast(new THREE.Mesh(this.tail, fur));
    tail.frustumCulled = false;
    for (let i = 0; i < TAIL_POINTS; i++) this.tailAt.push(new THREE.Vector3());

    // The legs.
    const limb = new THREE.CylinderGeometry(1, 1, 1, 10);
    const round = new THREE.SphereGeometry(1, 14, 10);
    for (const front of [true, false]) {
      for (const side of [1, -1]) {
        const leg: Leg = {
          front,
          side,
          joint: new THREE.Vector3(side * (front ? 0.05 : 0.056), -0.045, 0),
          upper: this.cast(new THREE.Mesh(limb, coat)),
          lower: this.cast(new THREE.Mesh(limb, coat)),
          knee: this.cast(new THREE.Mesh(round, coat)),
          paw: this.cast(new THREE.Mesh(round, white)),
        };
        leg.knee.scale.setScalar(front ? 0.027 : 0.03);
        leg.paw.scale.set(0.03, 0.022, 0.038);
        (front ? this.frontHalf : this.rearHalf).add(leg.upper, leg.lower, leg.knee, leg.paw);
        this.legs.push(leg);
      }
    }

    // The head.
    const skull = this.cast(new THREE.Mesh(round, coat));
    skull.scale.set(0.078, 0.072, 0.074);
    const muzzle = this.cast(new THREE.Mesh(round, cream));
    muzzle.scale.set(0.044, 0.03, 0.034);
    muzzle.position.set(0, -0.024, 0.05);
    const nose = new THREE.Mesh(round, pink);
    nose.scale.set(0.011, 0.008, 0.008);
    nose.position.set(0, -0.012, 0.083);
    this.head.add(skull, muzzle, nose);
    const iris = new THREE.MeshStandardMaterial({ color: 0xd3dd52, roughness: 0.25, emissive: 0x5a6410, emissiveIntensity: 0.6 });
    const black = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.2 });
    for (const side of [1, -1]) {
      const eye = new THREE.Group();
      eye.position.set(side * 0.033, 0.012, 0.05);
      const ball = new THREE.Mesh(round, iris);
      ball.scale.setScalar(0.021);
      const pupil = new THREE.Mesh(round, black);
      pupil.scale.set(0.009, 0.015, 0.006);
      pupil.position.set(side * 0.004, 0, 0.0175);
      eye.add(ball, pupil);
      this.eyes.push(eye);
      this.pupils.push(pupil);
      const ear = new THREE.Group();
      ear.position.set(side * 0.047, 0.052, -0.008);
      const outer = this.cast(new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.075, 4), coat));
      outer.position.y = 0.03;
      outer.rotation.y = Math.PI / 4;
      outer.scale.z = 0.5;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.05, 4), pink);
      inner.position.set(0, 0.024, 0.009);
      inner.rotation.y = Math.PI / 4;
      inner.scale.z = 0.4;
      ear.add(outer, inner);
      ear.rotation.z = -side * 0.32;
      this.ears.push(ear);
      this.head.add(eye, ear);
    }
    const whiskers: number[] = [];
    for (const side of [1, -1]) {
      for (const lift of [-0.016, 0, 0.016]) whiskers.push(side * 0.03, -0.024, 0.07, side * 0.11, -0.02 + lift, 0.055);
    }
    const lines = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(whiskers, 3));
    this.head.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })));
    this.head.position.set(0, 0.075, 0.125);
    this.frontHalf.add(this.head);

    this.root.add(this.frontHalf, this.rearHalf);
    this.object.add(this.root, tail);
  }

  private cast<T extends THREE.Mesh>(mesh: T): T {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Sets the cat for this frame. dt is in seconds of game time. */
  update(dt: number, state: CatState): void {
    this.time += dt;
    const ease = 1 - Math.exp(-dt * 16);
    let rest = 1;
    for (const key of STANCES) {
      this.pose[key] += (state.pose[key] - this.pose[key]) * ease;
      rest -= this.pose[key];
    }
    const stand = Math.max(0, rest);
    const total = stand + STANCES.reduce((sum, key) => sum + this.pose[key], 0);
    const weight = (stance: Stance): number => (stance === 'stand' ? stand : this.pose[stance]) / total;
    const { crouch, tuck, reach, stretch, splat } = this.pose;
    this.arch += (0.25 + reach * 0.9 + tuck * 1.3 + crouch * 0.5 - stretch * 0.55 - splat * 0.5 - this.arch) * ease;

    this.root.position.copy(state.center);
    this.root.rotation.set(-state.pitch, state.heading, state.roll, 'YXZ');

    // The body.
    const position = this.body.attributes.position as THREE.BufferAttribute;
    const lift = (s: number): number => this.arch * 0.035 * (Math.sin(Math.PI * s) - 0.55);
    for (let i = 0; i < RINGS; i++) {
      const s = i / (RINGS - 1);
      const turn = state.twist * smooth(0.2, 0.8, s);
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const r = girth(s);
      for (let j = 0; j < SIDES; j++) {
        const angle = (j / SIDES) * Math.PI * 2;
        const [x, y] = [Math.cos(angle) * r, Math.sin(angle) * r * 1.08];
        position.setXYZ(i * SIDES + j, x * cos - y * sin, x * sin + y * cos + lift(s), (s - 0.5) * LENGTH);
      }
    }
    position.setXYZ(RINGS * SIDES, 0, lift(0), -LENGTH / 2 - 0.012);
    position.setXYZ(RINGS * SIDES + 1, 0, lift(1), LENGTH / 2 + 0.012);
    position.needsUpdate = true;
    this.body.computeVertexNormals();
    this.body.computeBoundingSphere();
    this.rearHalf.position.set(0, lift(0.175), -0.13);
    this.frontHalf.position.set(0, lift(0.825), 0.13);
    this.frontHalf.rotation.z = state.twist;

    // The legs: each paw goes to its place and the knee follows.
    for (const leg of this.legs) {
      const foot = this.a.set(0, 0, 0);
      for (const stance of ['stand', ...STANCES] as Stance[]) {
        const [x, y, z] = FEET[stance][leg.front ? 'front' : 'rear'];
        foot.addScaledVector(this.b.set(x * leg.side, y, z), weight(stance));
      }
      const span = Math.min(foot.length(), UPPER + LOWER - 0.003);
      const along = this.b.copy(foot).normalize();
      const bend = Math.acos(THREE.MathUtils.clamp((UPPER * UPPER + span * span - LOWER * LOWER) / (2 * UPPER * span), -1, 1));
      const out = this.c.set(0, 0, leg.front ? -1 : 1);
      out.addScaledVector(along, -out.dot(along)).normalize();
      const knee = this.d.copy(leg.joint).addScaledVector(along, UPPER * Math.cos(bend)).addScaledVector(out, UPPER * Math.sin(bend));
      foot.copy(leg.joint).addScaledVector(along, span);
      this.limb(leg.upper, leg.joint, knee, leg.front ? 0.032 : 0.04);
      this.limb(leg.lower, knee, foot, 0.024);
      leg.knee.position.copy(knee);
      leg.paw.position.copy(foot);
    }

    // The head looks at a point, the eyes blink, the ears go back in the air.
    this.root.updateMatrixWorld(true);
    let yaw = 0;
    let pitch = state.wide ? -0.15 : 0;
    if (state.look) {
      const to = this.frontHalf.worldToLocal(this.a.copy(state.look)).sub(this.head.position);
      yaw = THREE.MathUtils.clamp(Math.atan2(to.x, to.z), -1.1, 1.1);
      pitch = THREE.MathUtils.clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.7, 0.6);
    }
    const turnHead = 1 - Math.exp(-dt * 9);
    this.lookYaw += (yaw - this.lookYaw) * turnHead;
    this.lookPitch += (pitch - this.lookPitch) * turnHead;
    this.head.rotation.set(-this.lookPitch, this.lookYaw, 0, 'YXZ');
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 2.5 + Math.random() * 3;
    const open = splat > 0.5 ? 0.25 : this.blink < 0 ? 0.1 : 1;
    this.eyes.forEach((eye) => eye.scale.set(1, open, 1));
    this.pupils.forEach((pupil) => pupil.scale.set(state.wide ? 0.014 : 0.008, 0.015, 0.006));
    this.ears.forEach((ear) => { ear.rotation.x = -0.1 - (tuck + splat) * 0.55; });

    // The tail trails behind its root.
    let rise = 0;
    let curl = 0;
    for (const stance of ['stand', ...STANCES] as Stance[]) {
      rise += TAIL[stance][0] * weight(stance);
      curl += TAIL[stance][1] * weight(stance);
    }
    const sway = stand * 0.16;
    const at = this.a.set(0, 0.03, -0.085);
    for (let i = 0; i < TAIL_POINTS; i++) {
      const goal = this.rearHalf.localToWorld(this.b.copy(at));
      const point = this.tailAt[i]!;
      if (!this.tailSet || i === 0) point.copy(goal);
      else point.lerp(goal, 1 - Math.exp(-dt * (44 - i * 3.4)));
      if (i > 0) {
        const before = this.tailAt[i - 1]!;
        point.sub(before).setLength(TAIL_STEP).add(before);
      }
      const angle = rise + curl * i;
      at.x += Math.sin(this.time * 1.7 + i * 0.5) * sway * TAIL_STEP * (i / TAIL_POINTS);
      at.y += Math.sin(angle) * TAIL_STEP;
      at.z -= Math.cos(angle) * TAIL_STEP;
    }
    this.tailSet = true;
    const tailPosition = this.tail.attributes.position as THREE.BufferAttribute;
    const normal = this.c.setFromMatrixColumn(this.rearHalf.matrixWorld, 1).normalize();
    for (let i = 0; i < TAIL_POINTS; i++) {
      const point = this.tailAt[i]!;
      const along = this.b.subVectors(this.tailAt[Math.min(TAIL_POINTS - 1, i + 1)]!, this.tailAt[Math.max(0, i - 1)]!).normalize();
      normal.addScaledVector(along, -normal.dot(along)).normalize();
      const side = this.d.crossVectors(normal, along);
      const r = 0.025 - 0.008 * (i / (TAIL_POINTS - 1));
      for (let j = 0; j < TAIL_SIDES; j++) {
        const angle = (j / TAIL_SIDES) * Math.PI * 2;
        const [u, v] = [Math.cos(angle) * r, Math.sin(angle) * r];
        tailPosition.setXYZ(i * TAIL_SIDES + j, point.x + side.x * u + normal.x * v, point.y + side.y * u + normal.y * v, point.z + side.z * u + normal.z * v);
      }
      if (i === TAIL_POINTS - 1) tailPosition.setXYZ(TAIL_POINTS * TAIL_SIDES, point.x + along.x * 0.02, point.y + along.y * 0.02, point.z + along.z * 0.02);
    }
    tailPosition.needsUpdate = true;
    this.tail.computeVertexNormals();
  }

  private limb(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
    const length = from.distanceTo(to);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, this.e.subVectors(to, from).divideScalar(length || 1));
    mesh.scale.set(radius, length, radius);
  }
}
