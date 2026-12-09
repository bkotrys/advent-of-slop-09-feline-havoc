// The path of a jump: a ball that flies, hits the furniture and comes to rest on a level place.
import * as THREE from 'three';
import { GROUPS, RAPIER } from './world';

/** Radius of the ball that stands for the cat in the air. */
export const RADIUS = 0.12;
const GRAVITY = 9.81;
const STEP = 1 / 120;
/** The most that the cat can rise above its start, and its top speed along the ground. */
const RISE = 1.8;
const RUN = 4.6;

export interface Flight {
  /** Middle of the ball at each step of 1/120 s. */
  points: THREE.Vector3[];
  total: number;
  land: THREE.Vector3;
  /** Times of the hits on the way. */
  bumps: number[];
  heading: number;
}

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

function launch(from: THREE.Vector3, to: THREE.Vector3, clearance: number): THREE.Vector3 {
  const rise = Math.min(Math.max(from.y, to.y) + clearance - from.y, RISE);
  const up = Math.sqrt(2 * GRAVITY * rise);
  const fall = from.y + rise - to.y;
  const time = up / GRAVITY + (fall > 0 ? Math.sqrt((2 * fall) / GRAVITY) : 0.1);
  const flat = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
  const speed = Math.min(flat.length() / time, RUN);
  return flat.setLength(speed).setY(up);
}

function simulate(physics: RAPIER.World, from: THREE.Vector3, velocity: THREE.Vector3): Flight {
  const ball = new RAPIER.Ball(RADIUS);
  const p = from.clone();
  const v = velocity.clone();
  const points = [p.clone()];
  const bumps: number[] = [];
  let total = 0;
  for (let i = 0; i < 600; i++) {
    v.y -= GRAVITY * STEP;
    const hit = physics.castShape(p, IDENTITY, v, ball, 0, STEP, false, undefined, GROUPS.path);
    if (!hit) {
      p.addScaledVector(v, STEP);
      total += STEP;
      points.push(p.clone());
      continue;
    }
    const n = hit.normal1;
    p.addScaledVector(v, Math.max(0, hit.time_of_impact - 0.0005));
    if (n.y > 0.7 && v.y < 0.5) {
      total += hit.time_of_impact;
      points.push(p.clone());
      break;
    }
    // A wall, an edge or the underside of a shelf: the ball loses most of its speed and falls.
    const into = v.x * n.x + v.y * n.y + v.z * n.z;
    if (into < 0) v.set(v.x - 1.2 * into * n.x, v.y - 1.2 * into * n.y, v.z - 1.2 * into * n.z);
    v.multiplyScalar(0.8);
    p.set(p.x + n.x * 0.003, p.y + n.y * 0.003, p.z + n.z * 0.003);
    bumps.push(total);
    total += STEP;
    points.push(p.clone());
    // After many hits the ball falls straight down, so that the jump always ends.
    if (bumps.length > 12) v.setX(0).setZ(0);
  }
  const flat = Math.hypot(velocity.x, velocity.z);
  return { points, total, land: p.clone(), bumps, heading: flat > 0.01 ? Math.atan2(velocity.x, velocity.z) : 0 };
}

/**
 * The jump from one place to another. For a level place the cat tries a normal arc, then lower and higher arcs,
 * and takes the first that gets there with no hit. If none does, it jumps and falls where the path ends.
 */
export function plan(physics: RAPIER.World, from: THREE.Vector3, to: THREE.Vector3, level: boolean): Flight {
  const base = 0.16 + 0.1 * Math.hypot(to.x - from.x, to.z - from.z);
  let first: Flight | null = null;
  for (const clearance of level ? [base, base * 0.5, 0.06, base * 1.8, base * 2.8] : [base]) {
    const flight = simulate(physics, from, launch(from, to, clearance));
    if (flight.bumps.length === 0 && flight.land.distanceTo(to) < 0.2) return flight;
    first ??= flight;
  }
  return first!;
}

/** Where the ball is at a time of the flight. */
export function along(flight: Flight, time: number, out: THREE.Vector3): THREE.Vector3 {
  const last = flight.points.length - 1;
  const at = Math.min(Math.max(time, 0), flight.total) / STEP;
  const i = Math.min(Math.floor(at), last - 1);
  if (i < 0) return out.copy(flight.points[0]!);
  // The last step is shorter than the others.
  const span = i === last - 1 ? Math.max(1e-6, flight.total / STEP - i) : 1;
  return out.lerpVectors(flight.points[i]!, flight.points[i + 1]!, Math.min(1, (at - i) / span));
}
