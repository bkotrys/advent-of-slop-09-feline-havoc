// The flat: its walls and furniture, and each thing that the cat can knock down.
import * as THREE from 'three';
import { GROUPS, ROOM, type Kind, type Shape, type World } from './world';

type Vec = [number, number, number];

const C = {
  wall: 0x245c4a,
  trim: 0xf1e4c8,
  walnut: 0x6b4226,
  oak: 0xc99f63,
  mustard: 0xd9a441,
  red: 0xb8232f,
  fir: 0x2b8046,
  teal: 0x2f8f83,
  blue: 0x3b6ea5,
  white: 0xf4efe6,
  ink: 0x1d2a26,
  gold: 0xe2ab2f,
  soil: 0x4b3423,
  leaf: 0x4c9a4a,
  carpet: 0xcdb89a,
  silver: 0xb9bcc2,
  orange: 0xf08a1c,
} as const;

const box = (w: number, h: number, d: number, at?: Vec, mass?: number): Shape => ({ kind: 'box', size: [w, h, d], at: at ?? [0, h / 2, 0], mass });
const cyl = (r: number, h: number, at?: Vec, mass?: number): Shape => ({ kind: 'cyl', size: [r, h, 0], at: at ?? [0, h / 2, 0], mass });
const ball = (r: number, at?: Vec, mass?: number): Shape => ({ kind: 'ball', size: [r, 0, 0], at: at ?? [0, r, 0], mass });
const cone = (r: number, h: number, at: Vec, mass?: number): Shape => ({ kind: 'cone', size: [r, h, 0], at, mass });

function part(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  return mesh;
}

function join(...parts: THREE.Object3D[]): THREE.Group {
  const group = new THREE.Group();
  group.add(...parts);
  return group;
}

/** A shape turned on a lathe, from pairs of radius and height. */
function lathe(profile: number[], segments = 20): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < profile.length; i += 2) points.push(new THREE.Vector2(profile[i]!, profile[i + 1]!));
  const curve = new THREE.SplineCurve(points).getPoints(points.length * 4);
  for (const point of curve) point.x = Math.max(0, point.x);
  return new THREE.LatheGeometry(curve, segments);
}

function paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

function planks(): THREE.CanvasTexture {
  return paint(1024, 512, (c) => {
    const rows = 10;
    const rowHeight = c.canvas.height / rows;
    for (let row = 0; row < rows; row++) {
      let x = -((row * 137) % 220);
      while (x < c.canvas.width) {
        const length = 170 + ((row * 53 + x * 7) % 110);
        const shade = ((row * 31 + Math.floor(x / 9)) % 9) * 2.4 - 10;
        c.fillStyle = `rgb(${172 + shade}, ${116 + shade * 0.75}, ${66 + shade * 0.5})`;
        c.fillRect(x, row * rowHeight, length, rowHeight);
        c.fillStyle = 'rgb(60 34 14 / 0.5)';
        c.fillRect(x, row * rowHeight, 2, rowHeight);
        x += length;
      }
      c.fillStyle = 'rgb(60 34 14 / 0.45)';
      c.fillRect(0, row * rowHeight, c.canvas.width, 2);
    }
  });
}

function night(): THREE.CanvasTexture {
  return paint(256, 320, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 320);
    sky.addColorStop(0, '#0a1838');
    sky.addColorStop(1, '#27508a');
    c.fillStyle = sky;
    c.fillRect(0, 0, 256, 320);
    c.fillStyle = '#f6ecd6';
    c.beginPath();
    c.arc(186, 70, 26, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0a1838';
    c.beginPath();
    c.arc(174, 62, 22, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0d2444';
    for (const [x, w, h] of [[0, 60, 70], [52, 44, 110], [96, 70, 56], [160, 50, 92], [206, 50, 64]] as const) c.fillRect(x, 320 - h, w, h);
    c.fillStyle = '#e2ab2f';
    for (let i = 0; i < 26; i++) c.fillRect(8 + ((i * 37) % 236), 318 - ((i * 23) % 60) - 6, 5, 6);
  });
}

/** What is on TV: a fire. */
function fire(): THREE.CanvasTexture {
  return paint(256, 144, (c) => {
    c.fillStyle = '#1c0e08';
    c.fillRect(0, 0, 256, 144);
    c.fillStyle = '#3a1c10';
    c.fillRect(0, 118, 256, 26);
    for (const [x, w, h, color] of [[128, 150, 104, '#b8232f'], [112, 96, 84, '#e8892b'], [150, 80, 70, '#e8892b'], [128, 56, 52, '#f6d77a']] as const) {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(x - w / 2, 124);
      c.quadraticCurveTo(x - w / 2, 124 - h * 0.6, x - w * 0.08, 124 - h);
      c.quadraticCurveTo(x + w * 0.1, 124 - h * 0.55, x + w * 0.28, 124 - h * 0.8);
      c.quadraticCurveTo(x + w / 2, 124 - h * 0.4, x + w / 2, 124);
      c.fill();
    }
    c.fillStyle = '#4a2a16';
    c.fillRect(56, 116, 150, 12);
    c.fillRect(76, 106, 104, 12);
  });
}

function picture(which: number): THREE.CanvasTexture {
  return paint(128, 128, (c) => {
    const [ground, body, extra] = ([
      ['#e2ab2f', '#b8232f', '#0f3b2d'],
      ['#27508a', '#f6ecd6', '#0a1838'],
      ['#f6ecd6', '#e8892b', '#0f3b2d'],
      ['#b8232f', '#f6ecd6', '#e2ab2f'],
    ] as const)[which % 4]!;
    c.fillStyle = ground;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = body;
    if (which % 4 === 2) {
      // The cat of the house.
      c.beginPath();
      c.ellipse(64, 78, 34, 30, 0, 0, Math.PI * 2);
      c.fill();
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(64 + side * 34, 66);
        c.lineTo(64 + side * 30, 30);
        c.lineTo(64 + side * 8, 52);
        c.fill();
      }
      c.fillStyle = extra;
      for (const side of [-1, 1]) c.fillRect(64 + side * 14 - 3, 68, 6, 12);
    } else if (which % 4 === 3) {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 ? 18 : 44;
        c.lineTo(64 + Math.sin((i * Math.PI) / 5) * radius, 64 - Math.cos((i * Math.PI) / 5) * radius);
      }
      c.fill();
    } else {
      c.beginPath();
      c.arc(84, 46, 22, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = extra;
      c.beginPath();
      c.moveTo(0, 128);
      c.quadraticCurveTo(40, 60, 84, 104);
      c.quadraticCurveTo(108, 84, 128, 100);
      c.lineTo(128, 128);
      c.fill();
    }
  });
}

/** Every kind of thing that the cat can knock down. */
function makers(world: World) {
  const m = world.mat.bind(world);
  const glass = (color: number) => m(color, 0.06, { transparent: true, opacity: 0.45, depthWrite: false, envMapIntensity: 2.5 });
  const sphere = (r: number, material: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => part(new THREE.SphereGeometry(r, 18, 12), material, x, y, z, shadow);
  const tube = (top: number, bottom: number, h: number, material: THREE.Material, x = 0, y = 0, z = 0, sides = 18) =>
    part(new THREE.CylinderGeometry(top, bottom, h, sides), material, x, y, z);
  const slab = (w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) => part(new THREE.BoxGeometry(w, h, d), material, x, y, z);

  const kinds = {
    vase(h: number, color: number, flowers = false): Kind {
      const r = h * 0.3;
      const mesh = join(part(lathe([r * 0.5, 0, r * 0.95, h * 0.3, r * 0.8, h * 0.62, r * 0.42, h * 0.84, r * 0.56, h]), m(color, 0.2, { side: THREE.DoubleSide })));
      mesh.add(tube(r * 0.5, r * 0.5, 0.004, m(color, 0.2), 0, 0.002, 0));
      if (flowers) {
        [C.red, C.gold, C.white].forEach((color, i) => {
          const stem = join(tube(0.004, 0.004, 0.2, m(C.leaf, 0.8), 0, 0.1, 0, 6), sphere(0.03, m(color, 0.6), 0, 0.21, 0));
          stem.position.y = h * 0.8;
          stem.rotation.set(0.32, i * 2.1, 0, 'YXZ');
          mesh.add(stem);
        });
      }
      return { mesh, shapes: [cyl(r * 0.85, h)], mass: 0.6, value: 30, sound: 'ceramic', breakAt: 1.7, colors: [color, color, C.white], reach: h * 0.5 };
    },

    mug(color: number): Kind {
      const handle = part(new THREE.TorusGeometry(0.024, 0.007, 8, 14, Math.PI), m(color, 0.3), 0.04, 0.045, 0);
      handle.rotation.z = -Math.PI / 2;
      const mesh = join(
        part(new THREE.CylinderGeometry(0.042, 0.036, 0.085, 18, 1, true), m(color, 0.3, { side: THREE.DoubleSide }), 0, 0.0425, 0),
        tube(0.036, 0.036, 0.004, m(color, 0.3), 0, 0.002, 0),
        tube(0.039, 0.039, 0.002, m(0x3a2415, 0.3), 0, 0.068, 0),
        handle,
      );
      return { mesh, shapes: [cyl(0.045, 0.085)], mass: 0.25, value: 15, sound: 'ceramic', breakAt: 1.7, colors: [color, color, C.white], reach: 0.06 };
    },

    book(w: number, h: number, d: number, color: number): Kind {
      const mesh = join(slab(w, h, d, m(color, 0.7), 0, h / 2, 0), slab(w * 0.76, h * 0.95, d * 0.97, m(C.trim, 0.9), 0, h / 2, d * 0.025));
      return { mesh, shapes: [box(w, h, d)], mass: 0.3, value: 5, sound: 'paper', colors: [color], reach: h * 0.5 };
    },

    pot(r: number, h: number, color: number, plant: 'cactus' | 'bush' | 'fern'): Kind {
      const mesh = join(tube(r, r * 0.72, h, m(color, 0.45), 0, h / 2, 0), tube(r * 0.9, r * 0.9, 0.004, m(C.soil, 1), 0, h - 0.004, 0));
      const leaf = m(C.leaf, 0.75);
      if (plant === 'cactus') {
        mesh.add(part(new THREE.CapsuleGeometry(r * 0.42, h * 1.1, 6, 12), m(C.fir, 0.7), 0, h + h * 0.8, 0));
        mesh.add(part(new THREE.CapsuleGeometry(r * 0.22, h * 0.3, 4, 8), m(C.fir, 0.7), r * 0.55, h + h * 0.8, 0));
      } else if (plant === 'bush') {
        for (let i = 0; i < 5; i++) mesh.add(part(new THREE.IcosahedronGeometry(r * 0.62, 1), leaf, Math.sin(i * 2.4) * r * 0.5, h + r * (0.4 + (i % 3) * 0.3), Math.cos(i * 2.4) * r * 0.5));
      } else {
        for (let i = 0; i < 9; i++) {
          const frond = part(new THREE.ConeGeometry(r * 0.24, r * 3.2, 5), leaf, 0, h, 0);
          frond.geometry.translate(0, r * 1.6, 0);
          frond.scale.z = 0.35;
          frond.rotation.set(0.45 + (i % 3) * 0.28, i * 0.7, 0, 'YXZ');
          mesh.add(frond);
        }
      }
      return {
        mesh,
        shapes: [cyl(r, h, undefined, 0.7), ball(r * 0.9, [0, h + r * 0.9, 0], 0.05)],
        mass: 0.75, value: 25, sound: 'ceramic', breakAt: 1.9, colors: [color, C.soil, C.leaf, color], reach: h * 0.5 + r,
      };
    },

    /** A picture. A hung picture has its middle at the place; a standing picture has its base there. */
    frame(w: number, h: number, art: number, hung: boolean): Kind {
      const y = hung ? 0 : h / 2;
      const image = part(new THREE.PlaneGeometry(w - 0.06, h - 0.06), new THREE.MeshStandardMaterial({ map: picture(art), roughness: 0.4 }), 0, y, 0.017, false);
      const mesh = join(slab(w, h, 0.03, m(art % 2 ? C.walnut : C.gold, 0.5), 0, y, 0), image);
      return { mesh, shapes: [box(w, h, 0.03, [0, y, 0])], mass: 0.5, value: 30, sound: 'glass', breakAt: 1.6, colors: [C.white, C.walnut, C.white], reach: Math.max(w, h) * 0.5 };
    },

    clock(): Kind {
      const face = tube(0.16, 0.16, 0.03, m(C.trim, 0.5), 0, 0, 0, 28);
      face.rotation.x = Math.PI / 2;
      const rim = part(new THREE.TorusGeometry(0.16, 0.014, 8, 28), m(C.ink, 0.4), 0, 0, 0.01);
      const hour = slab(0.014, 0.08, 0.006, m(C.ink, 0.5), 0.02, 0.03, 0.02);
      hour.rotation.z = -0.6;
      const minute = slab(0.01, 0.12, 0.006, m(C.red, 0.5), -0.03, 0.045, 0.02);
      minute.rotation.z = 0.55;
      return { mesh: join(face, rim, hour, minute), shapes: [box(0.3, 0.3, 0.03, [0, 0, 0])], mass: 0.6, value: 40, sound: 'glass', breakAt: 1.8, colors: [C.trim, C.ink, C.trim], reach: 0.17 };
    },

    tv(): Kind {
      const glow = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.25, emissive: 0xffffff, emissiveMap: fire(), emissiveIntensity: 0.9 });
      const screen = part(new THREE.PlaneGeometry(0.98, 0.54), glow, 0, 0.39, 0.027, false);
      const mesh = join(slab(1.04, 0.6, 0.05, m(C.ink, 0.35), 0, 0.39, 0), screen, slab(0.08, 0.08, 0.04, m(C.ink, 0.4), 0, 0.06, 0), slab(0.42, 0.025, 0.2, m(C.ink, 0.4), 0, 0.0125, 0));
      let on = true;
      world.tickers.push((time) => {
        glow.emissiveIntensity = on ? 0.9 + 0.22 * Math.sin(time * 11) * Math.sin(time * 6.3) : 0;
      });
      return {
        mesh,
        shapes: [box(1.04, 0.6, 0.05, [0, 0.39, 0], 3), box(0.42, 0.025, 0.2, undefined, 1.6), box(0.08, 0.08, 0.04, [0, 0.06, 0], 0.2)],
        mass: 4.8, value: 150, sound: 'wood', colors: [C.ink], reach: 0.5, topple: true,
        down: () => { on = false; },
      };
    },

    lamp(): Kind {
      const shade = new THREE.MeshStandardMaterial({ color: 0xf6dfae, roughness: 0.8, emissive: 0xffb45a, emissiveIntensity: 0.9, side: THREE.DoubleSide });
      const light = new THREE.PointLight(0xffc27a, 7, 5.5, 2);
      light.position.y = 1.5;
      const mesh = join(
        tube(0.17, 0.17, 0.03, m(C.ink, 0.4), 0, 0.015, 0, 24),
        tube(0.014, 0.014, 1.42, m(C.gold, 0.35, { metalness: 0.6 }), 0, 0.74, 0, 10),
        part(new THREE.CylinderGeometry(0.14, 0.21, 0.27, 24, 1, true), shade, 0, 1.52, 0),
        light,
      );
      return {
        mesh,
        shapes: [cyl(0.17, 0.03, undefined, 1.2), cyl(0.016, 1.42, [0, 0.74, 0], 0.5), cyl(0.19, 0.27, [0, 1.52, 0], 0.45)],
        mass: 2.15, value: 80, sound: 'metal', colors: [C.gold], reach: 0.8, topple: true,
        down: () => {
          light.intensity = 0;
          shade.emissiveIntensity = 0;
        },
      };
    },

    bauble(color: number): Kind {
      const mesh = join(sphere(0.042, m(color, 0.18, { metalness: 0.55 }), 0, 0.042, 0), tube(0.012, 0.012, 0.014, m(C.gold, 0.3, { metalness: 0.7 }), 0, 0.088, 0, 8));
      return { mesh, shapes: [ball(0.042)], mass: 0.05, value: 10, sound: 'glass', breakAt: 1.5, colors: [color, color, C.gold], reach: 0.05, bounce: 0.3 };
    },

    tree(): Kind {
      const fir = m(C.fir, 0.85, { flatShading: true });
      const mesh = join(tube(0.17, 0.13, 0.22, m(C.red, 0.5), 0, 0.11, 0), tube(0.04, 0.05, 0.3, m(C.walnut, 0.9), 0, 0.3, 0, 8));
      const baubles = new THREE.Group();
      const bulbs = new THREE.Group();
      const tiers = [[0.52, 0.62, 0.56], [0.42, 0.56, 0.92], [0.31, 0.5, 1.25], [0.2, 0.42, 1.55]] as const;
      const palette = [C.red, C.gold, C.white, C.blue];
      const lit = [0xffd27a, 0xff6b5a, 0x8fd0ff, 0xfff1c8].map((color) => new THREE.MeshBasicMaterial({ color }));
      tiers.forEach(([r, h, y], tier) => {
        const cone = part(new THREE.ConeGeometry(r, h, 11), fir, 0, y, 0);
        cone.rotation.y = tier * 0.5;
        mesh.add(cone);
        const count = 6 - tier;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + tier * 0.8;
          const color = palette[(i + tier) % palette.length]!;
          const bauble = sphere(0.042, m(color, 0.18, { metalness: 0.55 }), Math.sin(angle) * r * 0.8, y - h * 0.34, Math.cos(angle) * r * 0.8);
          bauble.userData.color = color;
          baubles.add(bauble);
        }
        for (let i = 0; i < count + 2; i++) {
          const angle = ((i + 0.5) / (count + 2)) * Math.PI * 2 + tier;
          bulbs.add(part(new THREE.SphereGeometry(0.016, 8, 6), lit[(i + tier) % lit.length]!, Math.sin(angle) * r * 0.5, y - h * 0.02, Math.cos(angle) * r * 0.5, false));
        }
      });
      const star = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 ? 0.045 : 0.1;
        star[i ? 'lineTo' : 'moveTo'](Math.sin((i * Math.PI) / 5) * radius, Math.cos((i * Math.PI) / 5) * radius);
      }
      const top = new THREE.MeshStandardMaterial({ color: C.gold, roughness: 0.3, metalness: 0.5, emissive: C.gold, emissiveIntensity: 0.6 });
      mesh.add(part(new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: false }), top, 0, 1.84, -0.015));
      const glow = new THREE.PointLight(0xffdf9a, 2.2, 3, 2);
      glow.position.set(0, 1, 0.5);
      mesh.add(baubles, bulbs, glow);
      mesh.userData.baubles = baubles.children.length;
      return {
        mesh,
        shapes: [
          cyl(0.15, 0.22, undefined, 1.6),
          cone(0.5, 0.62, [0, 0.56, 0], 0.5),
          cone(0.4, 0.56, [0, 0.92, 0], 0.4),
          cone(0.3, 0.5, [0, 1.25, 0], 0.3),
          cone(0.2, 0.42, [0, 1.55, 0], 0.2),
        ],
        mass: 3, value: 300, sound: 'wood', colors: [C.fir], reach: 1, topple: true,
        down: (prop) => {
          // The lights go out and the baubles come off.
          glow.intensity = 0;
          bulbs.visible = false;
          top.emissiveIntensity = 0;
          const speed = prop.body.linvel();
          for (const bauble of [...baubles.children]) {
            const at = bauble.getWorldPosition(new THREE.Vector3());
            const loose = world.place(kinds.bauble(bauble.userData.color as number), at.x, Math.max(0.01, at.y - 0.042), at.z);
            loose.body.wakeUp();
            loose.body.setLinvel({ x: speed.x + (Math.random() - 0.5) * 1.5, y: speed.y + Math.random(), z: speed.z + (Math.random() - 0.5) * 1.5 }, true);
            loose.rest.y += 0.4;
          }
          baubles.clear();
        },
      };
    },

    gift(w: number, h: number, d: number, color: number, ribbon: number): Kind {
      const band = m(ribbon, 0.5);
      const mesh = join(
        slab(w, h, d, m(color, 0.6), 0, h / 2, 0),
        slab(w * 1.01, h * 1.01, d * 0.16, band, 0, h / 2, 0),
        slab(w * 0.16, h * 1.01, d * 1.01, band, 0, h / 2, 0),
        sphere(0.03, band, 0.028, h + 0.02, 0),
        sphere(0.03, band, -0.028, h + 0.02, 0),
      );
      return { mesh, shapes: [box(w, h, d)], mass: 0.5, value: 10, sound: 'paper', colors: [color], reach: Math.max(w, h) * 0.6 };
    },

    orange(): Kind {
      return { mesh: join(sphere(0.038, m(C.orange, 0.55), 0, 0.038, 0)), shapes: [ball(0.038)], mass: 0.15, value: 5, sound: 'soft', colors: [C.orange], reach: 0.04, bounce: 0.35 };
    },

    plate(): Kind {
      return { mesh: join(tube(0.11, 0.07, 0.014, m(C.white, 0.25), 0, 0.007, 0, 24)), shapes: [cyl(0.11, 0.014)], mass: 0.3, value: 15, sound: 'ceramic', breakAt: 1.5, colors: [C.white], reach: 0.1 };
    },

    bottle(color: number): Kind {
      const mesh = join(part(lathe([0, 0, 0.032, 0, 0.035, 0.02, 0.035, 0.17, 0.013, 0.225, 0.013, 0.29], 16), glass(color), 0, 0, 0, false));
      mesh.add(tube(0.03, 0.03, 0.11, m(color, 0.3), 0, 0.06, 0, 14));
      return { mesh, shapes: [cyl(0.035, 0.2), cyl(0.014, 0.09, [0, 0.245, 0])], mass: 0.5, value: 25, sound: 'glass', breakAt: 1.4, colors: [color, color, C.white], reach: 0.15 };
    },

    wineglass(): Kind {
      const mesh = join(part(lathe([0.032, 0, 0.03, 0.005, 0.005, 0.012, 0.005, 0.085, 0.034, 0.125, 0.036, 0.18], 16), glass(0xdfeeff), 0, 0, 0, false));
      mesh.add(tube(0.026, 0.012, 0.03, m(0x6b1020, 0.2), 0, 0.118, 0, 14));
      return { mesh, shapes: [cyl(0.034, 0.18)], mass: 0.15, value: 20, sound: 'glass', breakAt: 1.1, colors: [0xdfeeff, 0xffffff, 0x6b1020], reach: 0.09 };
    },

    laptop(): Kind {
      const glow = new THREE.MeshStandardMaterial({ color: 0x0c1420, roughness: 0.3, emissive: 0x9cc8ff, emissiveIntensity: 0.7 });
      const lid = join(slab(0.32, 0.21, 0.012, m(C.silver, 0.35, { metalness: 0.6 }), 0, 0.105, 0), part(new THREE.PlaneGeometry(0.29, 0.18), glow, 0, 0.105, 0.007, false));
      lid.position.set(0, 0.012, -0.105);
      lid.rotation.x = -0.28;
      const mesh = join(slab(0.32, 0.016, 0.22, m(C.silver, 0.35, { metalness: 0.6 }), 0, 0.008, 0), slab(0.27, 0.002, 0.1, m(C.ink, 0.6), 0, 0.017, -0.03), lid);
      return {
        mesh,
        shapes: [box(0.32, 0.016, 0.22, undefined, 0.9), box(0.32, 0.2, 0.014, [0, 0.11, -0.135], 0.3)],
        mass: 1.2, value: 60, sound: 'metal', colors: [C.silver], reach: 0.2,
        down: () => { glow.emissiveIntensity = 0; },
      };
    },

    candle(): Kind {
      const flame = part(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffc247 }), 0, 0.128, 0, false);
      flame.scale.y = 1.7;
      return {
        mesh: join(tube(0.028, 0.028, 0.11, m(C.trim, 0.6), 0, 0.055, 0), flame),
        shapes: [cyl(0.028, 0.11)], mass: 0.2, value: 10, sound: 'soft', colors: [C.trim], reach: 0.07,
        down: () => { flame.visible = false; },
      };
    },

    globe(): Kind {
      const ring = part(new THREE.TorusGeometry(0.094, 0.005, 6, 28, Math.PI), m(C.gold, 0.3, { metalness: 0.7 }), 0, 0.13, 0);
      ring.rotation.z = Math.PI / 2 + 0.4;
      const mesh = join(tube(0.06, 0.065, 0.02, m(C.walnut, 0.5), 0, 0.01, 0), tube(0.008, 0.008, 0.04, m(C.gold, 0.3), 0, 0.035, 0, 8), sphere(0.085, m(C.blue, 0.4), 0, 0.13, 0), ring);
      for (let i = 0; i < 6; i++) {
        const land = sphere(0.03 + (i % 3) * 0.008, m(C.leaf, 0.6), 0, 0, 0);
        land.position.setFromSphericalCoords(0.066, 0.6 + (i % 4) * 0.55, i * 1.3).add(new THREE.Vector3(0, 0.13, 0));
        land.scale.setScalar(0.9);
        mesh.add(land);
      }
      return { mesh, shapes: [cyl(0.06, 0.04, undefined, 0.3), ball(0.085, [0, 0.13, 0], 0.3)], mass: 0.6, value: 30, sound: 'wood', colors: [C.blue], reach: 0.12, bounce: 0.3 };
    },

    trophy(): Kind {
      const gold = m(C.gold, 0.25, { metalness: 0.8, side: THREE.DoubleSide });
      return { mesh: join(part(lathe([0.05, 0, 0.05, 0.02, 0.012, 0.04, 0.012, 0.09, 0.045, 0.12, 0.06, 0.2]), gold)), shapes: [cyl(0.05, 0.2)], mass: 0.8, value: 40, sound: 'metal', colors: [C.gold], reach: 0.1 };
    },

    doll(scale: number): Kind {
      const face = sphere(0.022 * scale, m(C.trim, 0.6), 0, 0.118 * scale, 0.026 * scale);
      face.scale.z = 0.5;
      const mesh = join(part(lathe([0.04, 0, 0.052, 0.045, 0.036, 0.095, 0.041, 0.125, 0.001, 0.165].map((n) => n * scale)), m(C.red, 0.4)), face, tube(0.04 * scale, 0.04 * scale, 0.004, m(C.red, 0.4), 0, 0.002, 0));
      mesh.add(part(new THREE.TorusGeometry(0.047 * scale, 0.005 * scale, 6, 18), m(C.gold, 0.4), 0, 0.05 * scale, 0).rotateX(Math.PI / 2));
      return { mesh, shapes: [cyl(0.045 * scale, 0.16 * scale)], mass: 0.3 * scale, value: 15, sound: 'wood', colors: [C.red], reach: 0.08 * scale };
    },

    cushion(color: number): Kind {
      return { mesh: join(world.deco(-0.21, 0.21, 0, 0.13, -0.21, 0.21, m(color, 0.95), 0.06)), shapes: [box(0.42, 0.13, 0.42)], mass: 0.4, value: 10, sound: 'soft', colors: [color], reach: 0.22, grip: 0.9, bounce: 0 };
    },

    crate(w: number, h: number, d: number, color: number): Kind {
      return { mesh: join(world.deco(-w / 2, w / 2, 0, h, -d / 2, d / 2, m(color, 0.7), 0.012)), shapes: [box(w, h, d)], mass: 0.8, value: 10, sound: 'paper', colors: [color], reach: Math.max(w, h) * 0.55 };
    },

    jar(fill: number): Kind {
      const mesh = join(
        tube(0.036, 0.036, 0.085, m(fill, 0.7), 0, 0.045, 0, 14),
        part(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 18), glass(0xdfeeff), 0, 0.06, 0, false),
        tube(0.047, 0.047, 0.02, m(C.gold, 0.35, { metalness: 0.6 }), 0, 0.13, 0),
      );
      return { mesh, shapes: [cyl(0.047, 0.14)], mass: 0.4, value: 20, sound: 'glass', breakAt: 1.4, colors: [0xdfeeff, fill, 0xffffff], reach: 0.08 };
    },

    speaker(): Kind {
      const ring = part(new THREE.TorusGeometry(0.035, 0.008, 8, 20), m(C.trim, 0.5), 0, 0.07, 0.061);
      return { mesh: join(world.deco(-0.1, 0.1, 0, 0.14, -0.06, 0.06, m(C.ink, 0.5), 0.02), ring), shapes: [box(0.2, 0.14, 0.12)], mass: 0.9, value: 30, sound: 'wood', colors: [C.ink], reach: 0.12 };
    },

    remote(): Kind {
      return { mesh: join(world.deco(-0.025, 0.025, 0, 0.016, -0.08, 0.08, m(C.ink, 0.5), 0.006)), shapes: [box(0.05, 0.016, 0.16)], mass: 0.1, value: 5, sound: 'soft', colors: [C.ink], reach: 0.08 };
    },

    snowglobe(): Kind {
      const mesh = join(
        tube(0.05, 0.055, 0.035, m(C.red, 0.4), 0, 0.0175, 0),
        part(new THREE.ConeGeometry(0.022, 0.06, 8), m(C.fir, 0.7), 0, 0.075, 0),
        sphere(0.06, glass(0xdfeeff), 0, 0.085, 0, false),
      );
      return { mesh, shapes: [cyl(0.05, 0.035, undefined, 0.2), ball(0.06, [0, 0.085, 0], 0.25)], mass: 0.45, value: 35, sound: 'glass', breakAt: 1.3, colors: [0xdfeeff, 0xffffff, C.fir, C.red], reach: 0.08 };
    },

    bowl(color: number): Kind {
      const mesh = join(part(lathe([0.07, 0, 0.085, 0.04, 0.074, 0.04, 0.06, 0.014, 0.001, 0.014], 20), m(color, 0.35, { side: THREE.DoubleSide })), tube(0.06, 0.06, 0.004, m(0x8a5a2b, 0.9), 0, 0.02, 0));
      return { mesh, shapes: [cyl(0.08, 0.04)], mass: 0.25, value: 5, sound: 'metal', colors: [color], reach: 0.08 };
    },

    yarn(): Kind {
      const mesh = join(sphere(0.06, m(C.red, 0.95), 0, 0.06, 0));
      for (let i = 0; i < 4; i++) mesh.add(part(new THREE.TorusGeometry(0.058, 0.005, 5, 20), m(0xd9515c, 0.95), 0, 0.06, 0).rotateX(i * 0.8).rotateY(i * 1.1));
      return { mesh, shapes: [ball(0.06)], mass: 0.1, value: 5, sound: 'soft', colors: [C.red], reach: 0.06, bounce: 0.3 };
    },

    mouse(): Kind {
      const body = sphere(0.03, m(0x8d8f96, 0.9), 0, 0.03, 0);
      body.scale.set(0.8, 0.8, 1.4);
      return { mesh: join(body, sphere(0.012, m(0xe79aa0, 0.8), 0.016, 0.05, 0.025), sphere(0.012, m(0xe79aa0, 0.8), -0.016, 0.05, 0.025)), shapes: [ball(0.03)], mass: 0.05, value: 5, sound: 'soft', colors: [0x8d8f96], reach: 0.04 };
    },
  };
  // Each thing carries the name of its kind.
  const named = kinds as unknown as Record<string, (...parts: never[]) => Kind>;
  for (const [name, make] of Object.entries(named)) named[name] = (...parts) => Object.assign(make(...parts), { name });
  return kinds;
}

/** Builds the flat. Returns where the cat starts and how many things there are to knock down. */
export function furnish(world: World): { start: THREE.Vector3; heading: number; things: number } {
  const m = world.mat.bind(world);
  const make = makers(world);
  const { half: X, top: TOP, back: BACK, front: FRONT } = ROOM;
  const T = 0.12;
  const wall = m(C.wall, 0.95);
  const trim = m(C.trim, 0.8);
  const walnut = m(C.walnut, 0.6);
  const oak = m(C.oak, 0.6);

  // The shell: floor, three walls, and two walls that nobody sees.
  world.solid(-X - T, X + T, -0.15, 0, BACK - T, FRONT, new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.7 }), 0);
  world.solid(-X - T, X + T, 0, TOP, BACK - T, BACK, wall, 0);
  world.solid(-X - T, -X, 0, TOP, BACK, FRONT, wall, 0);
  world.solid(X, X + T, 0, TOP, BACK, FRONT, wall, 0);
  world.solid(-X - 1, X + 1, -1, 7, FRONT, FRONT + 1, null, 0, GROUPS.bound);
  world.solid(-X - 1, X + 1, TOP + 0.2, TOP + 1.2, BACK - 1, FRONT + 1, null, 0, GROUPS.bound);
  world.deco(-X - T, X + T, TOP, TOP + 0.03, BACK - T, BACK, trim, 0);
  world.deco(-X - T, -X, TOP, TOP + 0.03, BACK, FRONT, trim, 0);
  world.deco(X, X + T, TOP, TOP + 0.03, BACK, FRONT, trim, 0);
  world.deco(-X, X, 0, 0.1, BACK, BACK + 0.02, trim, 0.005);
  world.deco(-X, -X + 0.02, 0, 0.1, BACK, FRONT, trim, 0.005);
  world.deco(X - 0.02, X, 0, 0.1, BACK, FRONT, trim, 0.005);
  for (const [inset, y, color] of [[0, 0.01, C.red], [0.09, 0.012, C.trim], [0.15, 0.014, C.red]] as const) {
    world.deco(-1.25 + inset, 1.25 - inset, 0, y, -0.1 + inset, 1.2 - inset, m(color, 1), 0).castShadow = false;
  }

  // The window, with snow outside.
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.2), new THREE.MeshBasicMaterial({ map: night() }));
  pane.position.set(1.7, 1.66, BACK + 0.006);
  world.scene.add(pane);
  for (const [x0, x1, y0, y1] of [[1.16, 2.24, 2.26, 2.32], [1.16, 1.22, 1.02, 2.32], [2.18, 2.24, 1.02, 2.32], [1.68, 1.72, 1.02, 2.32], [1.16, 2.24, 1.64, 1.68]] as const) {
    world.deco(x0, x1, y0, y1, BACK, BACK + 0.04, trim, 0.008);
  }
  world.solid(1.1, 2.3, 0.98, 1.02, BACK, BACK + 0.22, trim);
  const flakes = new Float32Array(90 * 3);
  for (let i = 0; i < 90; i++) flakes.set([1.22 + Math.random() * 0.96, 1.06 + Math.random() * 1.2, BACK + 0.012], i * 3);
  const snow = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(flakes, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 0.022, transparent: true, opacity: 0.85 }));
  world.scene.add(snow);
  let before = 0;
  world.tickers.push((time) => {
    const dt = Math.min(0.05, time - before);
    before = time;
    for (let i = 0; i < 90; i++) {
      let y = flakes[i * 3 + 1]! - dt * (0.12 + (i % 5) * 0.03);
      if (y < 1.04) y = 2.24;
      flakes[i * 3 + 1] = y;
    }
    snow.geometry.attributes.position!.needsUpdate = true;
  });

  // A string of lights along the back wall.
  const bulbs = [0xffd27a, 0xff6b5a, 0x8fd0ff, 0xfff1c8].map((color) => new THREE.MeshBasicMaterial({ color }));
  for (let i = 0; i <= 30; i++) {
    const x = -2.25 + i * 0.15;
    const sag = Math.abs(Math.sin((i / 30) * Math.PI * 3)) * 0.14;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), bulbs[i % 4]);
    bulb.position.set(x, 2.78 - sag, BACK + 0.03);
    world.scene.add(bulb);
  }

  // The bookcase, where the cat starts.
  const [bx0, bx1, bz] = [-2.38, -1.42, BACK + 0.38];
  world.solid(bx0, bx0 + 0.04, 0, 2.1, BACK, bz, walnut);
  world.solid(bx1 - 0.04, bx1, 0, 2.1, BACK, bz, walnut);
  world.deco(bx0, bx1, 0, 2.1, BACK, BACK + 0.015, m(0x55331c, 0.7), 0);
  for (const y of [0.1, 0.6, 1.1, 1.6, 2.1]) world.solid(bx0, bx1, y - 0.04, y, BACK, bz, walnut);
  const shelfZ = BACK + 0.2;
  world.place(make.crate(0.36, 0.3, 0.28, C.mustard), -2.12, 0.1, shelfZ);
  world.place(make.crate(0.3, 0.24, 0.26, C.teal), -1.7, 0.1, shelfZ);
  const covers = [C.red, C.teal, C.mustard, C.blue, C.trim, C.fir, C.red, C.ink];
  let x = -2.31;
  [0.04, 0.05, 0.035, 0.045, 0.04, 0.05, 0.04, 0.035].forEach((w, i) => {
    world.place(make.book(w, 0.22 + ((i * 7) % 5) * 0.012, 0.17, covers[i]!), x + w / 2, 0.6, shelfZ);
    x += w + 0.002;
  });
  world.place(make.trophy(), -1.62, 0.6, shelfZ);
  world.place(make.globe(), -2.18, 1.1, shelfZ);
  x = -2;
  [0.045, 0.04, 0.05, 0.035].forEach((w, i) => {
    world.place(make.book(w, 0.23 + (i % 3) * 0.015, 0.17, covers[(i + 3) % covers.length]!), x + w / 2, 1.1, shelfZ);
    x += w + 0.002;
  });
  world.place(make.snowglobe(), -1.6, 1.1, shelfZ);
  world.place(make.vase(0.27, C.teal), -2.16, 1.6, shelfZ);
  world.place(make.frame(0.2, 0.26, 2, false), -1.86, 1.6, shelfZ - 0.04);
  world.place(make.jar(C.red), -1.58, 1.6, shelfZ);
  world.place(make.pot(0.09, 0.14, C.white, 'fern'), -2.22, 2.1, shelfZ);
  world.place(make.crate(0.3, 0.08, 0.22, C.red), -1.6, 2.1, shelfZ);
  world.place(make.crate(0.26, 0.07, 0.2, C.trim), -1.6, 2.18, shelfZ, 0.2);

  // Three shelves on the back wall.
  const shelf = (x0: number, x1: number, y: number, depth: number) => {
    world.solid(x0, x1, y - 0.04, y, BACK, BACK + depth, oak);
    for (const bx of [x0 + 0.12, x1 - 0.12]) world.deco(bx - 0.015, bx + 0.015, y - 0.16, y - 0.04, BACK, BACK + depth * 0.6, m(C.ink, 0.5), 0.004);
  };
  shelf(-1.15, -0.25, 1.46, 0.26);
  world.place(make.mug(C.red), -1.04, 1.46, BACK + 0.13, 0.6);
  world.place(make.pot(0.06, 0.1, C.mustard, 'cactus'), -0.8, 1.46, BACK + 0.13);
  world.place(make.candle(), -0.56, 1.46, BACK + 0.13);
  world.place(make.jar(C.gold), -0.36, 1.46, BACK + 0.13);
  shelf(-0.95, -0.3, 2.24, 0.24);
  world.place(make.doll(1.25), -0.8, 2.24, BACK + 0.12);
  world.place(make.doll(1), -0.62, 2.24, BACK + 0.12);
  world.place(make.doll(0.78), -0.47, 2.24, BACK + 0.12);
  shelf(0.15, 1, 1.96, 0.26);
  world.place(make.bottle(0x2f6b3f), 0.27, 1.96, BACK + 0.13);
  world.place(make.wineglass(), 0.45, 1.96, BACK + 0.13);
  world.place(make.wineglass(), 0.59, 1.96, BACK + 0.13);
  world.place(make.pot(0.07, 0.11, C.red, 'bush'), 0.85, 1.96, BACK + 0.13);

  // Things that hang on the walls.
  world.place(make.frame(0.44, 0.34, 0, true), 0.62, 1.52, BACK + 0.018, 0, true);
  world.place(make.clock(), 0.02, 2.5, BACK + 0.018, 0, true);
  world.place(make.frame(0.42, 0.32, 1, true), -X + 0.018, 1.5, 0.22, Math.PI / 2, true);
  world.place(make.frame(0.3, 0.38, 3, true), -X + 0.018, 1.66, 0.8, Math.PI / 2, true);

  // The sideboard with the TV.
  world.solid(-0.95, 0.95, 0.1, 0.6, BACK, BACK + 0.48, walnut, 0.02);
  for (const dx of [-0.6, 0, 0.6]) {
    world.deco(dx - 0.27, dx + 0.27, 0.15, 0.55, BACK + 0.47, BACK + 0.495, trim, 0.01);
    world.deco(dx + 0.19, dx + 0.22, 0.33, 0.37, BACK + 0.49, BACK + 0.515, m(C.gold, 0.3, { metalness: 0.7 }), 0.008);
  }
  for (const dx of [-0.88, 0.88]) world.deco(dx - 0.03, dx + 0.03, 0, 0.1, BACK + 0.06, BACK + 0.42, m(C.ink, 0.5), 0.01);
  world.place(make.tv(), -0.14, 0.6, BACK + 0.24);
  world.place(make.speaker(), -0.82, 0.6, BACK + 0.3);
  world.place(make.vase(0.3, C.white, true), 0.72, 0.6, BACK + 0.26);

  // The sofa along the left wall.
  const sofa = m(C.mustard, 0.95);
  world.solid(-2.38, -1.5, 0.1, 0.42, -0.42, 1.22, sofa, 0.05);
  world.solid(-2.38, -2.14, 0.38, 0.88, -0.42, 1.22, sofa, 0.07);
  world.solid(-2.38, -1.5, 0.38, 0.62, -0.42, -0.24, sofa, 0.06);
  world.solid(-2.38, -1.5, 0.38, 0.62, 1.04, 1.22, sofa, 0.06);
  for (const [fx, fz] of [[-2.3, -0.34], [-1.58, -0.34], [-2.3, 1.14], [-1.58, 1.14]] as const) world.deco(fx - 0.03, fx + 0.03, 0, 0.1, fz - 0.03, fz + 0.03, walnut, 0.01);
  world.place(make.cushion(C.red), -1.99, 0.44, 0.02, [0, 0, -1.25]);
  world.place(make.cushion(C.fir), -1.99, 0.44, 0.74, [0, 0, -1.25]);

  // The coffee table.
  world.solid(-0.6, 0.6, 0.36, 0.4, 0.2, 0.8, oak, 0.015);
  for (const [lx, lz] of [[-0.55, 0.25], [0.55, 0.25], [-0.55, 0.75], [0.55, 0.75]] as const) world.solid(lx - 0.025, lx + 0.025, 0, 0.36, lz - 0.025, lz + 0.025, oak, 0.008);
  world.place(make.laptop(), -0.3, 0.4, 0.5, 0.35);
  world.place(make.mug(C.teal), 0, 0.4, 0.32, -0.8);
  world.place(make.plate(), 0.12, 0.4, 0.62);
  for (const [ox, oz] of [[0.075, 0.635], [0.165, 0.635], [0.12, 0.56]] as const) world.place(make.orange(), ox, 0.414, oz);
  world.place(make.wineglass(), 0.3, 0.4, 0.4);
  world.place(make.bottle(0x2f6b3f), 0.45, 0.4, 0.62);
  world.place(make.remote(), -0.06, 0.4, 0.72, 0.5);

  // The tree, the presents and the lamp.
  const tree = world.place(make.tree(), 1.72, 0, -0.12);
  const baubles = tree.mesh.userData.baubles as number;
  world.place(make.gift(0.3, 0.2, 0.3, C.red, C.gold), 1.2, 0, 0.32, 0.3);
  world.place(make.gift(0.2, 0.13, 0.2, C.trim, C.red), 1.2, 0.2, 0.32, -0.2);
  world.place(make.gift(0.36, 0.16, 0.26, C.fir, C.gold), 2.1, 0, 0.24, -0.25);
  world.place(make.gift(0.2, 0.26, 0.2, C.gold, C.red), 1.56, 0, 0.56, 0.5);
  world.place(make.lamp(), 1.18, 0, BACK + 0.3);
  world.place(make.pot(0.07, 0.11, C.white, 'bush'), 1.3, 1.02, BACK + 0.11);
  world.place(make.pot(0.06, 0.1, C.red, 'cactus'), 1.52, 1.02, BACK + 0.11);
  world.place(make.pot(0.07, 0.11, C.mustard, 'fern'), 2.12, 1.02, BACK + 0.11);

  // The cat tree on the right, with a shelf above it.
  const carpet = m(C.carpet, 1);
  world.solid(1.86, 2.38, 0, 0.05, 0.55, 1.15, carpet, 0.02);
  world.post(2.12, 0.85, 0.05, 1.06, 0.06, m(0xb79a6e, 1));
  world.solid(1.86, 2.38, 1.06, 1.11, 0.55, 1.15, carpet, 0.02);
  world.post(2.26, 0.72, 1.11, 1.61, 0.05, m(0xb79a6e, 1));
  world.solid(2, 2.38, 1.61, 1.66, 0.5, 0.94, carpet, 0.02);
  world.place(make.mouse(), 2, 1.11, 1);
  world.place(make.yarn(), 0.95, 0, 1.02);
  world.place(make.bowl(C.red), -1.05, 0, 1.28);
  world.place(make.bowl(C.teal), -0.82, 0, 1.28);
  world.solid(2.16, X, 2, 2.04, -0.55, 0.25, oak);
  world.place(make.jar(C.red), 2.28, 2.04, -0.42);
  world.place(make.jar(C.mustard), 2.28, 2.04, -0.22);
  world.place(make.bottle(C.blue), 2.28, 2.04, -0.02);
  world.place(make.pot(0.06, 0.1, C.white, 'bush'), 2.28, 2.04, 0.16);

  return { start: new THREE.Vector3(-1.92, 2.1, shelfZ), heading: Math.PI / 2, things: world.props.length + baubles };
}

