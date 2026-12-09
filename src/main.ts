import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-700.css';
import './style.css';

import * as THREE from 'three';
import { Cat, STAND, type Pose } from './cat';
import { along, plan, RADIUS, type Flight } from './jump';
import { furnish } from './room';
import * as sound from './sound';
import { GROUPS, RAPIER, World } from './world';

type State = 'idle' | 'crouch' | 'air' | 'land' | 'splat' | 'over';
/** The spin of one jump: its direction, its rate in radians a second, the first quick turn and when that ends. */
interface Spin {
  sign: number;
  rate: number;
  flip: number;
  start: number;
}

const LIVES = 7;
const TURN = Math.PI * 2;
/** The paws count as down within 35 degrees. Within 12 degrees the landing is exact. */
const WINDOW = THREE.MathUtils.degToRad(35);
const EXACT = THREE.MathUtils.degToRad(12);
/** A jump shorter than this has no spin. */
const HOP = 0.5;
/** Time runs at this rate while the cat spins. */
const SLOW = 0.45;

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in index.html`);
  return element as T;
}

const app = $('app');
const stage = $('stage');
const hint = $('hint');
const livesList = $('lives');
const scoreText = $('score');
const multText = $('mult');
const end = $('end');
const pops = $('pops');
const coarse = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

for (let i = 0; i < LIVES; i++) {
  const life = document.createElement('li');
  life.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16.5" rx="6" ry="4.8"/><circle cx="4.8" cy="10.6" r="2.4"/><circle cx="9.4" cy="5.8" r="2.5"/><circle cx="14.6" cy="5.8" r="2.5"/><circle cx="19.2" cy="10.6" r="2.4"/></svg>';
  livesList.append(life);
}

async function main(): Promise<void> {
  let world: World;
  try {
    world = await World.create(stage);
  } catch {
    app.dataset.state = 'off';
    hint.textContent = 'This page needs WebGL to show the game.';
    return;
  }

  let cat = new Cat();
  let body: RAPIER.RigidBody;
  let state: State = 'idle';
  let clock = 0;
  const feet = new THREE.Vector3();
  const center = new THREE.Vector3();
  const base = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  let height = STAND;
  let heading = 0;
  let headingFrom = 0;
  let pitch = 0;
  let flight: Flight | null = null;
  let tau = 0;
  let airTime = 0;
  let spin: Spin | null = null;
  let lock: { good: boolean; exact: boolean; goal: number } | null = null;
  let front = 0;
  let rear = 0;
  let lie = 0;
  let lives = LIVES;
  let score = 0;
  let streak = 0;
  let landings = 0;
  let knocked = 0;
  let things = 0;
  let rate = 1;
  let shake = 0;
  let wish = -1;
  let won = -1;
  const taught = { jump: 0, paws: 0 };

  // The path that the pointer asks for.
  const pointer = new THREE.Vector2();
  let pointerOn = false;
  let touching = false;
  let aimStale = true;
  let aim: Flight | null = null;
  const lookAt = new THREE.Vector3();
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 8, 6), new THREE.MeshBasicMaterial(), 64);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.105, 0.14, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  const stars = new THREE.Group();
  const paper = new THREE.Color(0xf6ecd6);
  const gold = new THREE.Color(0xe2ab2f);
  const red = new THREE.Color(0xd8414c);
  const matrix = new THREE.Matrix4();

  function start(): void {
    world.reset();
    const home = furnish(world);
    things = home.things;
    cat = new Cat();
    dots.count = 0;
    dots.frustumCulled = false;
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    stars.clear();
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 ? 0.014 : 0.034;
      shape[i ? 'lineTo' : 'moveTo'](Math.sin((i * Math.PI) / 5) * radius, Math.cos((i * Math.PI) / 5) * radius);
    }
    for (let i = 0; i < 3; i++) {
      const star = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: gold, side: THREE.DoubleSide }));
      star.position.setFromCylindricalCoords(0.1, (i * TURN) / 3, 0);
      stars.add(star);
    }
    stars.visible = false;
    world.scene.add(cat.object, dots, ring, stars);
    feet.copy(home.start);
    heading = home.heading;
    center.copy(feet).setY(feet.y + STAND);
    body = world.physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(center.x, center.y, center.z));
    world.physics.createCollider(RAPIER.ColliderDesc.ball(0.16).setCollisionGroups(GROUPS.cat), body);
    // One step, so that the room can be asked what is where. Then all things sleep until the cat comes near.
    world.step(1 / 600);
    for (const prop of world.props) prop.body.sleep();
    state = 'idle';
    clock = 0;
    height = STAND;
    pitch = 0;
    flight = null;
    spin = null;
    lock = null;
    front = rear = 0;
    lives = LIVES;
    score = streak = landings = knocked = 0;
    rate = 1;
    wish = won = -1;
    aim = null;
    aimStale = true;
    end.hidden = true;
    pops.replaceChildren();
    hud();
  }

  function hud(): void {
    [...livesList.children].forEach((life, i) => life.classList.toggle('gone', i >= lives));
    livesList.setAttribute('aria-label', `Lives: ${lives} of ${LIVES}`);
    scoreText.textContent = score.toLocaleString('en');
    const times = 1 + Math.min(streak, 4);
    multText.textContent = times > 1 ? `×${times}` : '';
  }

  function pop(text: string, at: THREE.Vector3, kind = ''): void {
    const { x, y } = world.project(at);
    const note = document.createElement('span');
    note.textContent = text;
    note.className = kind;
    note.style.left = `${x}px`;
    note.style.top = `${y}px`;
    note.addEventListener('animationend', () => note.remove());
    pops.append(note);
  }

  world.onScore = (prop, at) => {
    knocked++;
    const gain = prop.kind.value * (1 + Math.min(streak, 4));
    score += gain;
    pop(`+${gain}`, at, gain >= 100 ? 'big' : '');
    hud();
  };
  world.onHit = (kind, strength, _at, broke) => {
    sound.knock(kind, strength, broke);
    if (broke) shake = Math.max(shake, 0.012);
  };

  /** How far the paws are from down, from -π to π. */
  const off = (angle: number): number => angle - Math.round(angle / TURN) * TURN;

  function refreshAim(): void {
    aimStale = false;
    aim = null;
    if (state !== 'idle' || !pointerOn) return;
    const pick = world.pick(pointer);
    if (!pick) return;
    lookAt.copy(pick.point);
    const to = pick.point.clone();
    let level = pick.normal.y > 0.7 && !pick.prop;
    if (pick.prop && !pick.prop.hung) {
      // A thing on a shelf: the cat goes to the place where it stands.
      const under = world.physics.castRayAndGetNormal(new RAPIER.Ray({ x: to.x, y: to.y + 0.02, z: to.z }, { x: 0, y: -1, z: 0 }), 0.7, true, undefined, GROUPS.path);
      if (under && under.normal.y > 0.7) {
        to.y -= under.timeOfImpact - 0.02;
        level = true;
      }
    }
    if (!level && !pick.prop && Math.abs(pick.normal.y) < 0.3) {
      // The front of a shelf or of a table: the cat goes to its top, if the top is near.
      const inside = { x: to.x - pick.normal.x * 0.07, y: to.y + 0.3, z: to.z - pick.normal.z * 0.07 };
      const top = world.physics.castRayAndGetNormal(new RAPIER.Ray(inside, { x: 0, y: -1, z: 0 }), 0.3, true, undefined, GROUPS.path);
      if (top && top.timeOfImpact > 0.001 && top.normal.y > 0.7) {
        to.set(inside.x, inside.y - top.timeOfImpact, inside.z);
        level = true;
      }
    }
    if (level) {
      to.y += RADIUS;
      // Keep clear of the walls beside the place.
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const side = world.physics.castRay(new RAPIER.Ray({ x: to.x, y: to.y, z: to.z }, { x: dx, y: 0, z: dz }), RADIUS + 0.03, true, undefined, GROUPS.path);
        if (!side) continue;
        to.x -= dx * (RADIUS + 0.03 - side.timeOfImpact);
        to.z -= dz * (RADIUS + 0.03 - side.timeOfImpact);
      }
    } else if (!pick.prop) to.addScaledVector(pick.normal, RADIUS);
    const from = feet.clone();
    from.y += RADIUS + 0.01;
    if (from.distanceTo(to) < 0.14) return;
    aim = plan(world.physics, from, to, level);
  }

  function drawAim(): void {
    const path = state === 'idle' ? aim : null;
    if (!path) {
      dots.count = 0;
      ring.visible = (state === 'air' || state === 'crouch') && flight !== null;
      if (ring.visible && flight) {
        ring.position.copy(flight.land).setY(flight.land.y - RADIUS + 0.008);
        (ring.material as THREE.MeshBasicMaterial).color.copy(lock ? (lock.good ? paper : red) : gold);
      }
      return;
    }
    const risky = path.total >= HOP || path.bumps.length > 0;
    const every = 4;
    let count = 0;
    for (let i = every; i < path.points.length - 2 && count < 64; i += every) {
      const hit = path.bumps.length > 0 && i / 120 > path.bumps[0]!;
      dots.setMatrixAt(count, matrix.makeTranslation(path.points[i]!));
      dots.setColorAt(count, hit ? red : risky ? gold : paper);
      count++;
    }
    dots.count = count;
    dots.instanceMatrix.needsUpdate = true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    ring.visible = true;
    ring.position.copy(path.land).setY(path.land.y - RADIUS + 0.008);
    (ring.material as THREE.MeshBasicMaterial).color.copy(path.bumps.length ? red : risky ? gold : paper);
  }

  function jump(): void {
    if (state !== 'idle') {
      wish = performance.now();
      return;
    }
    if (!aim) return;
    flight = aim;
    aim = null;
    state = 'crouch';
    clock = 0;
    headingFrom = heading;
    taught.jump++;
  }

  function takeOff(): void {
    if (!flight) return;
    state = 'air';
    tau = 0;
    airTime = 0;
    lock = null;
    front = rear = 0;
    spin = null;
    if (flight.total >= HOP || flight.bumps.length > 0) {
      // The spin is set so that the paws pass down at least one time before the landing.
      const start = Math.min(0.1, flight.total * 0.15);
      const left = THREE.MathUtils.degToRad(140 + Math.random() * 80);
      const room = Math.max(0.08, flight.total - 0.1 - start);
      const seen = THREE.MathUtils.degToRad(250 + Math.min(landings, 12) * 20);
      spin = { sign: Math.random() < 0.5 ? -1 : 1, rate: Math.max(seen / SLOW, left / room), flip: TURN - left, start };
    }
    sound.leap();
  }

  function spinAngle(time: number): number {
    if (!spin) return 0;
    const t = Math.min(1, time / spin.start);
    return spin.sign * (spin.flip * (1 - (1 - t) * (1 - t)) + spin.rate * Math.max(0, time - spin.start));
  }

  /** The player stops the spin. */
  function right(): void {
    if (state !== 'air' || !spin || lock || airTime < 0.15) return;
    const miss = off(front);
    const good = Math.abs(miss) <= WINDOW;
    lock = { good, exact: Math.abs(miss) <= EXACT, goal: good ? front - miss : front + spin.sign * 0.12 };
  }

  function touchDown(): void {
    if (!flight) return;
    const miss = spin ? off(lock ? lock.goal : front) : 0;
    const good = Math.abs(miss) <= WINDOW;
    feet.copy(flight.land).setY(flight.land.y - RADIUS);
    heading = flight.heading || heading;
    const whole = front - off(front);
    front -= whole;
    rear -= whole;
    clock = 0;
    aimStale = true;
    if (good) {
      state = 'land';
      if (spin) {
        streak++;
        landings++;
        taught.paws++;
        sound.paws(lock?.exact === true);
        if (lock?.exact) {
          score += 25 * streak;
          pop('Exact', center, 'exact');
        }
      } else sound.knock('soft', 0.25, false);
    } else {
      state = 'splat';
      lives--;
      streak = 0;
      lie = Math.abs(front) > 2.2 ? Math.sign(front) * Math.PI : Math.sign(front || 1) * (Math.PI / 2);
      shake = 0.07;
      sound.thump();
      pop('−1', center, 'bad');
    }
    hud();
    spin = null;
  }

  function finish(wrecked: boolean): void {
    state = 'over';
    $('verdict').textContent = wrecked ? 'Flat wrecked' : 'No lives left';
    let best = score;
    try {
      best = Math.max(score, Number(localStorage.getItem('seven-lives-best')) || 0);
      localStorage.setItem('seven-lives-best', String(best));
    } catch {
      // No storage: the best score is the score of this game.
    }
    $('tally').textContent = `Havoc ${score.toLocaleString('en')}. ${knocked} of ${things} things down. Best ${best.toLocaleString('en')}.`;
    end.hidden = false;
    $('replay').focus();
  }

  function tell(): void {
    let text = '';
    if (state === 'idle' && taught.jump < 2) text = coarse ? 'Tap a place to jump' : 'Click a place to jump';
    else if (state === 'air' && spin && !lock && taught.paws < 3) text = coarse ? 'Tap when the paws point down' : 'Click when the paws point down';
    if (hint.textContent !== text) hint.textContent = text;
    if (app.dataset.state !== state) app.dataset.state = state;
  }

  const pose: Pose = { crouch: 0, tuck: 0, reach: 0, stretch: 0, splat: 0 };
  let last = performance.now();
  let time = 0;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const spinning = state === 'air' && spin !== null && lock === null;
    const goal = spinning ? (taught.paws === 0 ? 0.3 : SLOW) : 1;
    rate += (goal - rate) * (1 - Math.exp(-dt * (goal < rate ? 16 : 9)));
    const step = dt * rate;
    time += step;
    clock += step;

    pose.crouch = pose.tuck = pose.reach = pose.stretch = pose.splat = 0;
    let rise = STAND;
    let pitchGoal = 0;
    base.copy(feet);
    if (state === 'idle') {
      if (wish > 0 && now - wish < 450) {
        wish = -1;
        refreshAim();
        jump();
      }
      if (won > 0 && now > won) finish(true);
      else if (won < 0 && knocked >= things) won = now + 1200;
    } else if (state === 'crouch') {
      pose.crouch = 1;
      rise = STAND * 0.62;
      if (flight) heading = headingFrom + Math.atan2(Math.sin(flight.heading - headingFrom), Math.cos(flight.heading - headingFrom)) * Math.min(1, clock / 0.12);
      if (clock >= 0.13) takeOff();
    } else if (state === 'air' && flight) {
      tau += step;
      airTime += dt;
      if (spin) {
        if (!lock) front = spinAngle(tau);
        else front += (lock.goal - front) * (1 - Math.exp(-step * (lock.good ? 26 : 40)));
        rear += (front - rear) * (1 - Math.exp(-step * 13));
      }
      if (tau >= flight.total) touchDown();
      else {
        along(flight, tau, base).y -= RADIUS;
        const near = THREE.MathUtils.smoothstep(tau / flight.total, 0.55, 0.9);
        if (spin) {
          if (lock) pose.reach = 1;
          else pose.tuck = 0.75;
          rise = RADIUS + (lock?.good ? 0.11 : 0.03);
        } else {
          pose.stretch = 1 - near;
          pose.reach = near;
          rise = RADIUS + 0.11 * near;
          along(flight, tau + 0.03, ahead);
          pitchGoal = Math.atan2(ahead.y - RADIUS - base.y, Math.hypot(ahead.x - base.x, ahead.z - base.z) + 0.02) * 0.55;
        }
      }
    }
    if (state === 'land') {
      pose.crouch = Math.max(0, 1 - clock / 0.22) * 0.9;
      rise = STAND * (1 - 0.3 * pose.crouch);
      front += (0 - front) * (1 - Math.exp(-step * 12));
      rear += (0 - rear) * (1 - Math.exp(-step * 12));
      if (clock >= 0.3) {
        state = 'idle';
        front = rear = 0;
      }
    } else if (state === 'splat') {
      pose.splat = 1;
      rise = 0.1;
      front += (lie - front) * (1 - Math.exp(-step * 18));
      rear += (front - rear) * (1 - Math.exp(-step * 14));
      if (clock >= 1) {
        if (lives <= 0) finish(false);
        else {
          state = 'land';
          clock = -0.25;
        }
      }
    } else if (state === 'over') {
      if (lives <= 0) {
        pose.splat = 1;
        rise = 0.1;
      }
    }

    height += (rise - height) * (1 - Math.exp(-step * 20));
    pitch += (pitchGoal - pitch) * (1 - Math.exp(-step * 10));
    center.copy(base).setY(base.y + height);
    body.setNextKinematicTranslation(center);
    world.wake(center, 0.5, (prop, distance) => {
      if (state === 'air' && distance < 0.3 + prop.kind.reach) world.release(prop, ahead.subVectors(center, feet));
    });
    world.step(THREE.MathUtils.clamp(step, 1 / 1500, 1 / 40));

    if (aimStale) refreshAim();
    drawAim();
    cat.update(step, {
      center,
      heading,
      pitch,
      roll: rear,
      twist: THREE.MathUtils.clamp(front - rear, -1.3, 1.3),
      pose,
      look: state === 'idle' && aim ? lookAt : null,
      wide: state === 'air' || state === 'crouch',
    });
    stars.visible = state === 'splat' || (state === 'over' && lives <= 0);
    if (stars.visible) {
      cat.head.getWorldPosition(stars.position).y += 0.13;
      stars.rotation.y = time * 5;
      for (const star of stars.children) star.lookAt(world.camera.position);
    }
    shake *= Math.exp(-dt * 9);
    const still = calm.matches;
    world.view(dt, center, state === 'air' && spin && !still ? 1 : 0, still ? 0 : shake);
    tell();
    world.render(time);
  }

  // The pointer: a click on the ground starts a jump, a click in the air stops the spin.
  const point = (event: PointerEvent): void => {
    const box = stage.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    pointerOn = true;
    aimStale = true;
  };
  stage.addEventListener('pointermove', point);
  stage.addEventListener('pointerleave', () => {
    if (touching) return;
    pointerOn = false;
    aimStale = true;
  });
  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    sound.wake();
    point(event);
    if (state === 'air' && spin) right();
    else if (event.pointerType === 'mouse') {
      refreshAim();
      jump();
    } else touching = true;
  });
  const lift = (event: PointerEvent, go: boolean): void => {
    if (!touching) return;
    touching = false;
    if (go) {
      point(event);
      refreshAim();
      jump();
    }
    pointerOn = false;
    aimStale = true;
  };
  stage.addEventListener('pointerup', (event) => lift(event, true));
  stage.addEventListener('pointercancel', (event) => lift(event, false));
  stage.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.target instanceof HTMLButtonElement) return;
    sound.wake();
    if (event.key === ' ') event.preventDefault();
    if (state === 'over') start();
    else right();
  });
  $('sound').addEventListener('click', (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    sound.wake();
    sound.mute(!on);
  });
  $('again').addEventListener('click', start);
  $('replay').addEventListener('click', start);
  new ResizeObserver(() => world.resize()).observe(stage);

  // For the browser tests: the state of the game, and where a point of the room is on the page.
  Object.assign(window, {
    game: {
      get state() { return state; },
      get lives() { return lives; },
      get score() { return score; },
      get knocked() { return knocked; },
      get things() { return things; },
      get spinning() { return state === 'air' && spin !== null && lock === null; },
      get off() { return THREE.MathUtils.radToDeg(off(front)); },
      get feet() { return feet.toArray(); },
      get aim() { return aim && { total: aim.total, bumps: aim.bumps, land: aim.land.toArray(), from: aim.points[0]!.toArray() }; },
      get down() { return world.props.filter((prop) => prop.scored).map((prop) => prop.kind.name); },
      get awake() { return world.props.filter((prop) => prop.alive && !prop.hung && !prop.body.isSleeping()).map((prop) => prop.kind.name); },
      spot: (x: number, y: number, z: number) => world.project(new THREE.Vector3(x, y, z)),
    },
  });

  start();
  requestAnimationFrame(frame);
}

void main();
