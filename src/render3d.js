// 3D renderer (prototype). Same interface as SW.render: draw, onEvents,
// showBanner, resize, reset. The engine is unchanged: fighters still move on one
// line, and this file only draws them in a 3D world with a moving camera.
// Three.js is loaded on demand (globalThis.THREE); the HUD and banners stay on
// the 2D canvas on top (SW.render in HUD-only mode).
(function (SW) {
  'use strict';

  const U = 0.01; // engine pixels -> world units
  const ART = 0.8; // SVG units -> engine pixels (as in render.js)
  const INK = '#2B2118';
  const reduceMotion = !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp01 = (t) => Math.max(0, Math.min(1, t));

  function available() {
    if (!globalThis.THREE) return false;
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) {
      return false;
    }
  }

  function create(canvas, hudCanvas, opts) {
    const T = globalThis.THREE;
    const C = SW.engine.C;
    const hud = SW.render.create(hudCanvas, { hud: true });
    const wx = (x) => (x - C.W / 2) * U;
    const wy = (y) => (C.GROUND - y) * U;

    // ---------- renderer, scene, camera ----------
    const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Phones have dense screens and small GPUs: fewer pixels there.
    const touch = !!(globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse)').matches);
    gl.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, touch ? 1 : 1.75));
    canvas.addEventListener('webglcontextlost', () => opts && opts.onLost && opts.onLost(), { once: true });
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = T.PCFShadowMap;
    gl.outputColorSpace = T.SRGBColorSpace;

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 16 / 9, 0.1, 120);
    const cam = { x: 0, lift: 0, dist: 8.5, shake: 0, amp: 0, zoom: 0, zoomX: 0 };

    // Three-step toon shading, like a cartoon.
    const ramp = new T.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, T.RedFormat);
    ramp.minFilter = ramp.magFilter = T.NearestFilter;
    ramp.needsUpdate = true;
    const toon = (color, extra) => new T.MeshToonMaterial({ color, gradientMap: ramp, ...extra });

    // Ink outline: the back faces pushed out along the normals.
    function inkMaterial(width) {
      const m = new T.MeshBasicMaterial({ color: INK, side: T.BackSide });
      m.userData.ink = width;
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${width.toFixed(4)};`);
      };
      return m;
    }
    const INK_THIN = inkMaterial(0.018);
    const INK_THICK = inkMaterial(0.03);

    function part(geom, mat, opts) {
      const o = opts || {};
      const mesh = new T.Mesh(geom, mat);
      mesh.castShadow = o.shadow !== false;
      if (o.ink !== false) {
        const edge = new T.Mesh(geom, o.thick ? INK_THICK : INK_THIN);
        edge.raycast = () => {};
        mesh.add(edge);
      }
      return mesh;
    }

    // Scenery is hundreds of small meshes, and every one costs a draw. Join all the plain
    // coloured ones that never move into a few big meshes (live: the ones that do move).
    function bake(root, live) {
      root.updateMatrixWorld(true);
      const groups = new Map();
      const done = [];
      const collect = (o) => {
        if (live.includes(o)) return;
        o.children.forEach(collect);
        const m = o.material;
        if (!o.isMesh || o.isInstancedMesh || Array.isArray(m) || m.transparent || m.map) return;
        const ink = m.userData.ink || 0;
        if ((!ink && !m.isMeshToonMaterial) || o.matrixWorld.determinant() <= 0) return;
        const key = ink ? 'ink' : [m.side, o.castShadow, o.receiveShadow].join();
        if (!groups.has(key)) groups.set(key, { ink, from: o, pos: [], norm: [], col: [], index: [] });
        const g = groups.get(key);
        const { position, normal } = o.geometry.attributes;
        const turn = new T.Matrix3().getNormalMatrix(o.matrixWorld);
        const first = g.pos.length / 3;
        const p = new T.Vector3();
        const n = new T.Vector3();
        for (let i = 0; i < position.count; i++) {
          n.fromBufferAttribute(normal, i);
          p.fromBufferAttribute(position, i).addScaledVector(n, ink).applyMatrix4(o.matrixWorld);
          n.applyMatrix3(turn).normalize();
          g.pos.push(p.x, p.y, p.z);
          g.norm.push(n.x, n.y, n.z);
          if (!ink) g.col.push(m.color.r, m.color.g, m.color.b);
        }
        const index = o.geometry.index;
        for (let i = 0; i < (index ? index.count : position.count); i++) g.index.push(first + (index ? index.getX(i) : i));
        done.push(o);
      };
      collect(root);
      for (const o of done) {
        for (const child of [...o.children]) if (!done.includes(child)) root.attach(child);
        o.removeFromParent();
      }
      for (const g of groups.values()) {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(g.pos, 3));
        geo.setAttribute('normal', new T.Float32BufferAttribute(g.norm, 3));
        if (!g.ink) geo.setAttribute('color', new T.Float32BufferAttribute(g.col, 3));
        geo.setIndex(g.index);
        const mat = g.ink ? new T.MeshBasicMaterial({ color: INK, side: T.BackSide }) : toon('#FFFFFF', { vertexColors: true, side: g.from.material.side });
        const mesh = new T.Mesh(geo, mat);
        mesh.castShadow = !g.ink && g.from.castShadow;
        mesh.receiveShadow = !g.ink && g.from.receiveShadow;
        root.add(mesh);
      }
    }

    // A unit cylinder stretched between two points (arms, legs).
    const UP = new T.Vector3(0, 1, 0);
    const tmpV = new T.Vector3();
    function segment(mesh, a, b) {
      tmpV.subVectors(b, a);
      const len = Math.max(0.001, tmpV.length());
      mesh.position.copy(a).addScaledVector(tmpV, 0.5);
      mesh.scale.set(1, len, 1);
      mesh.quaternion.setFromUnitVectors(UP, tmpV.normalize());
    }

    function canvasTexture(w, h, paint) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      paint(c.getContext('2d'), w, h);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      t.wrapS = t.wrapT = T.RepeatWrapping;
      return t;
    }

    // ---------- the world: a garden inside a giant salad ----------
    function buildGarden() {
      const root = new T.Group();
      const sky = canvasTexture(4, 256, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#8ED1F5');
        grad.addColorStop(0.65, '#DDF2FB');
        grad.addColorStop(1, '#F4F8D8');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      });

      root.add(new T.HemisphereLight('#E8F6FF', '#6B8E4E', 1.15));
      const sun = new T.DirectionalLight('#FFF3D6', 1.9);
      sun.position.set(4, 9, 6);
      sun.castShadow = true;
      sun.shadow.mapSize.set(touch ? 512 : 1024, touch ? 512 : 1024);
      Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 5, bottom: -3, near: 1, far: 25 });
      sun.shadow.bias = -0.0015;
      root.add(sun);

      // Grass.
      const ground = new T.Mesh(new T.CircleGeometry(60, 48), toon('#8CC665'));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.21;
      ground.receiveShadow = true;
      root.add(ground);

      // The cutting board the fight happens on.
      const grain = canvasTexture(512, 64, (g, w, h) => {
        g.fillStyle = '#E0A867';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(122,74,32,0.35)';
        g.lineWidth = 2;
        for (let i = 0; i < 9; i++) {
          g.beginPath();
          const y = 4 + i * 7;
          g.moveTo(0, y);
          for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 2.5);
          g.stroke();
        }
      });
      const board = part(new T.BoxGeometry(10.6, 0.22, 4.4), toon('#FFFFFF', { map: grain }), { thick: true });
      board.position.set(0, -0.11, 0.7);
      board.receiveShadow = true;
      root.add(board);

      // A giant salad bowl behind, with lettuce and cherry tomatoes.
      const bowlShape = [];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * (Math.PI / 2);
        bowlShape.push(new T.Vector2(Math.sin(a) * 7.5 + 0.01, -Math.cos(a) * 3.6));
      }
      const bowl = part(new T.LatheGeometry(bowlShape, 48), toon('#F6E7C8', { side: T.DoubleSide }), { thick: true, shadow: false });
      bowl.position.set(0, 2.6, -11);
      root.add(bowl);
      const leafGreens = ['#4FA845', '#79C153', '#3D8E3C'];
      for (let i = 0; i < 14; i++) {
        const a = -Math.PI * 0.95 + (i / 13) * Math.PI * 0.9;
        const leaf = part(new T.SphereGeometry(1, 14, 10), toon(leafGreens[i % 3]), { shadow: false });
        leaf.scale.set(1.9, 1.3, 0.35);
        leaf.position.set(Math.cos(a) * 6.6, 3.0 + (i % 2) * 0.5, -11 + Math.sin(a) * 2.2 - 0.6);
        leaf.rotation.set(0.2, -a * 0.3, (i % 2 ? -1 : 1) * 0.35);
        root.add(leaf);
      }
      for (let i = 0; i < 7; i++) {
        const cherry = part(new T.SphereGeometry(0.55, 18, 14), toon('#E5412D'), { shadow: false });
        cherry.position.set(-5.4 + i * 1.8, 3.4 + (i % 3) * 0.3, -9.6 + (i % 2) * 0.4);
        root.add(cherry);
      }

      // Garden props: a fence, tomato plants, grass tufts.
      const picket = new T.BoxGeometry(0.16, 0.9, 0.06);
      const white = toon('#FFFDF5');
      for (let i = -14; i <= 14; i++) {
        const p = part(picket, white);
        p.position.set(i * 0.55, 0.25, -4.2);
        root.add(p);
      }
      const rail = part(new T.BoxGeometry(16, 0.1, 0.05), white);
      rail.position.set(0, 0.45, -4.17);
      root.add(rail);
      const stake = new T.CylinderGeometry(0.035, 0.035, 1.6, 6);
      const leafy = toon('#3F8F3A');
      const red = toon('#E5412D');
      for (const x of [-6.8, -5.9, 5.9, 6.9]) {
        const plant = new T.Group();
        plant.add(part(stake, toon('#8A5A2B')));
        plant.children[0].position.y = 0.6;
        const bush = part(new T.SphereGeometry(0.55, 12, 10), leafy);
        bush.scale.set(1, 1.3, 1);
        bush.position.y = 0.9;
        plant.add(bush);
        for (let k = 0; k < 4; k++) {
          const tom = part(new T.SphereGeometry(0.17, 12, 10), red);
          tom.position.set(Math.cos(k * 1.7) * 0.5, 0.6 + k * 0.22, Math.sin(k * 1.7) * 0.45);
          plant.add(tom);
        }
        plant.position.set(x, -0.2, -2.2);
        root.add(plant);
      }
      const tuft = new T.ConeGeometry(0.06, 0.32, 4);
      const tufts = new T.InstancedMesh(tuft, toon('#5FA845'), 260);
      const m4 = new T.Matrix4();
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 260; i++) {
        let x, z;
        do {
          x = (rnd() - 0.5) * 30;
          z = 2 - rnd() * 16;
        } while (Math.abs(x) < 5.6 && z > -1.6);
        m4.makeTranslation(x, -0.05, z);
        tufts.setMatrixAt(i, m4);
      }
      root.add(tufts);

      // Sun and drifting clouds.
      const sunBall = new T.Mesh(new T.SphereGeometry(2, 24, 16), new T.MeshBasicMaterial({ color: '#FFE27A', fog: false }));
      sunBall.position.set(14, 14, -40);
      root.add(sunBall);
      const clouds = [];
      const puff = new T.SphereGeometry(1, 14, 10);
      const cloudMat = toon('#FFFFFF');
      for (let i = 0; i < 5; i++) {
        const c = new T.Group();
        for (let k = 0; k < 4; k++) {
          const b = part(puff, cloudMat, { shadow: false });
          b.scale.setScalar(0.8 + (k % 2) * 0.4);
          b.position.set(k * 1.1 - 1.6, (k % 2) * 0.4, 0);
          c.add(b);
        }
        c.position.set(-20 + i * 9, 8 + (i % 3) * 1.4, -26 - (i % 2) * 4);
        c.userData.speed = 0.25 + (i % 3) * 0.1;
        clouds.push(c);
        root.add(c);
      }
      return {
        root,
        background: sky,
        fog: new T.Fog('#E4F2E4', 18, 46),
        dust: '#EED9B5',
        live: clouds,
        update(dt) {
          for (const c of clouds) {
            c.position.x += c.userData.speed * dt;
            if (c.position.x > 26) c.position.x = -26;
          }
        },
      };
    }
    // Worlds are built the first time they are needed; only one is in the scene.
    const builders = { garden: buildGarden, ...SW.worlds3d };
    const built = {};
    let low = false;
    const noShadows = () => world.root.traverse((o) => o.isLight && (o.castShadow = false));
    // For slow devices: fewer pixels, and no cast shadows (the round one under each fighter stays).
    function lower() {
      if (low) return;
      low = true;
      gl.setPixelRatio(gl.getPixelRatio() * 0.65);
      noShadows();
      resize();
    }
    let world = null;
    function setWorld(arena) {
      const id = Object.hasOwn(builders, arena) ? arena : 'garden';
      if (world && world === built[id]) return;
      if (world) scene.remove(world.root);
      if (!built[id]) {
        built[id] = builders[id]({ T, toon, part, canvasTexture, touch, reduceMotion, wx, U });
        bake(built[id].root, built[id].live || []);
      }
      world = built[id];
      scene.add(world.root);
      if (low) noShadows();
      scene.background = world.background;
      scene.fog = world.fog;
    }
    setWorld('garden');

    // ---------- fighters ----------
    function face(group, r, cy, def, cx) {
      const ox = cx || 0; // the face sits on a body whose axis is at x = ox
      const white = new T.MeshBasicMaterial({ color: '#FFFFFF' });
      const black = new T.MeshBasicMaterial({ color: INK });
      const eyeGeom = new T.SphereGeometry(r * 0.2, 16, 12);
      const pupilGeom = new T.SphereGeometry(r * 0.1, 12, 10);
      const parts = [];
      for (const side of [-1, 1]) {
        const eye = part(eyeGeom, white, { shadow: false });
        eye.scale.set(1, 1.15, 0.6);
        const ax = 0.28 + side * 0.32; // the face looks a little to the front (+x)
        eye.position.set(ox + Math.sin(ax) * r * 0.92, cy + r * 0.18, Math.cos(ax) * r * 0.92);
        const pupil = new T.Mesh(pupilGeom, black);
        pupil.position.set(r * 0.06, -r * 0.02, r * 0.11);
        eye.add(pupil);
        const brow = new T.Mesh(new T.BoxGeometry(r * 0.34, r * 0.07, r * 0.06), black);
        brow.position.set(0, r * 0.27, r * 0.05);
        brow.rotation.z = side * -0.35; // angry
        eye.add(brow);
        group.add(eye);
        parts.push(eye);
      }
      const mouth = new T.Mesh(new T.TorusGeometry(r * 0.16, r * 0.035, 6, 16, Math.PI), black);
      mouth.rotation.z = Math.PI;
      mouth.position.set(ox + Math.sin(0.28) * r * 0.97, cy - r * 0.22, Math.cos(0.28) * r * 0.97);
      mouth.rotation.y = 0.28;
      group.add(mouth);
      return parts;
    }

    // Each body: a group in local units, feet at y = 0, facing +x.
    const BODIES = {
      tomato(def, s, mats) {
        const g = new T.Group();
        const r = def.bodyHalfW * s;
        const cy = (def.baseY - def.bodyCy) * s;
        const body = part(new T.SphereGeometry(r, 32, 24), mats.main, { thick: true });
        body.scale.set(1, 0.92, 0.96);
        body.position.y = cy;
        g.add(body);
        const shine = new T.Mesh(new T.SphereGeometry(r * 0.22, 12, 10), new T.MeshBasicMaterial({ color: '#FFB3A6', transparent: true, opacity: 0.75 }));
        shine.scale.set(1.4, 0.7, 0.4);
        shine.position.set(-r * 0.45, cy + r * 0.48, r * 0.62);
        shine.rotation.z = 0.5;
        g.add(shine);
        const green = toon('#3FA34D');
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const leaf = part(new T.ConeGeometry(r * 0.13, r * 0.55, 4), green, { shadow: false });
          leaf.position.set(Math.cos(a) * r * 0.2, cy + r * 0.9, Math.sin(a) * r * 0.2);
          leaf.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
          g.add(leaf);
        }
        const stem = part(new T.CylinderGeometry(r * 0.05, r * 0.07, r * 0.35, 8), green);
        stem.position.y = cy + r * 1.05;
        g.add(stem);
        face(g, r, cy, def);
        return g;
      },
      watermelon(def, s, mats) {
        const g = new T.Group();
        const r = def.bodyHalfW * s;
        const cy = (def.baseY - def.bodyCy) * s;
        mats.main.map = canvasTexture(256, 32, (c, w, h) => {
          c.fillStyle = '#2E8B47';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#1C6634';
          for (let i = 0; i < 12; i++) c.fillRect(i * (w / 12), 0, w / 30, h);
        });
        mats.main.color.set('#FFFFFF');
        const body = part(new T.SphereGeometry(r, 32, 24), mats.main, { thick: true });
        body.scale.set(1, 0.95, 0.92);
        body.position.y = cy;
        g.add(body);
        face(g, r, cy, def);
        return g;
      },
      onion(def, s, mats) {
        const g = new T.Group();
        const r = def.bodyHalfW * s;
        const cy = (def.baseY - def.bodyCy) * s;
        const pts = [];
        for (let i = 0; i <= 20; i++) {
          const t = i / 20; // bottom -> tip
          const w = Math.sin(Math.PI * Math.pow(t, 0.75)) * (1 - t * 0.15);
          pts.push(new T.Vector2(Math.max(0.001, w * r), (t - 0.42) * r * 2.3));
        }
        mats.main.map = canvasTexture(256, 32, (c, w, h) => {
          c.fillStyle = '#B4578F';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#D78BB8';
          for (let i = 0; i < 10; i++) c.fillRect(i * (w / 10), 0, 3, h);
        });
        mats.main.color.set('#FFFFFF');
        const body = part(new T.LatheGeometry(pts, 32), mats.main, { thick: true });
        body.position.y = cy;
        g.add(body);
        const green = toon('#4FA845');
        for (const side of [-1, 1]) {
          const sprout = part(new T.ConeGeometry(r * 0.08, r * 0.6, 5), green);
          sprout.position.set(side * r * 0.08, cy + r * 1.75, 0);
          sprout.rotation.z = -side * 0.3;
          g.add(sprout);
        }
        face(g, r, cy, def);
        return g;
      },
      chili(def, s, mats) {
        const g = new T.Group();
        const r = def.bodyHalfW * s;
        const cy = (def.baseY - def.bodyCy) * s;
        const curve = new T.CatmullRomCurve3([
          new T.Vector3(-r * 0.5, cy - r * 1.6, 0),
          new T.Vector3(r * 0.1, cy - r * 0.8, 0),
          new T.Vector3(r * 0.15, cy + r * 0.3, 0),
          new T.Vector3(-r * 0.05, cy + r * 1.25, 0),
        ]);
        // A tube along the curve, thin at the tip and fat at the top.
        const SEG = 40;
        const RAD = 18;
        const tube = new T.TubeGeometry(curve, SEG, 1, RAD, false);
        const pos = tube.attributes.position;
        const centre = new T.Vector3();
        const v3 = new T.Vector3();
        for (let i = 0; i <= SEG; i++) {
          const t = i / SEG;
          curve.getPointAt(t, centre);
          const rad = r * (0.08 + 0.92 * Math.sin((Math.PI / 2) * Math.min(1, t * 1.45)));
          for (let j = 0; j <= RAD; j++) {
            const k = i * (RAD + 1) + j;
            v3.fromBufferAttribute(pos, k).sub(centre).multiplyScalar(rad).add(centre);
            pos.setXYZ(k, v3.x, v3.y, v3.z);
          }
        }
        tube.computeVertexNormals();
        g.add(part(tube, mats.main, { thick: true }));
        const top = curve.getPointAt(1);
        const dome = part(new T.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.main, { thick: true });
        dome.position.copy(top);
        dome.scale.y = 0.35;
        g.add(dome);
        const green = toon('#3FA34D');
        const cap = part(new T.CylinderGeometry(r * 0.55, r * 0.7, r * 0.3, 12), green);
        cap.position.set(top.x, top.y + r * 0.3, 0);
        g.add(cap);
        const stem = part(new T.CylinderGeometry(r * 0.1, r * 0.12, r * 0.6, 8), green);
        stem.position.set(top.x + r * 0.15, top.y + r * 0.65, 0);
        stem.rotation.z = -0.5;
        g.add(stem);
        const fp = curve.getPointAt(0.78);
        face(g, r * 1.02, fp.y, def, fp.x);
        return g;
      },
      carrot(def, s, mats) {
        const g = new T.Group();
        const r = def.bodyHalfW * s;
        const y = (ay) => (def.baseY - ay) * s; // art height -> local height
        mats.main.color.set('#FF9F3D'); // the body faces down, away from the light
        // Half widths from the tip to the shoulders, as in the drawing.
        const pts = [[0.01, 196], [0.16, 190], [0.5, 162], [0.8, 124], [0.97, 94], [1, 82], [0.93, 68], [0.7, 58], [0.35, 54], [0.001, 53]].map(([w, ay]) => new T.Vector2(w * r, y(ay)));
        g.add(part(new T.LatheGeometry(new T.SplineCurve(pts).getPoints(40).map((p) => new T.Vector2(Math.max(0.001, p.x), p.y)), 28), mats.main, { thick: true }));
        const dark = toon('#C4650F');
        for (const [ay, w, a] of [[122, 0.8, 0.9], [134, 0.71, -0.5], [156, 0.53, 0.5], [172, 0.38, -0.1]]) {
          const line = part(new T.TorusGeometry(w * r, r * 0.03, 5, 8, 0.6), dark, { ink: false, shadow: false });
          line.position.y = y(ay);
          line.rotation.set(Math.PI / 2, 0, a + 0.9);
          g.add(line);
        }
        const green = toon('#3FA34D');
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const leaf = part(new T.ConeGeometry(r * 0.2, r * 1.15, 6), green, { shadow: false });
          const lean = i ? 0.5 : 0;
          leaf.position.set(Math.cos(a) * r * 0.4 * (lean ? 1 : 0), y(30), Math.sin(a) * r * 0.3 * (lean ? 1 : 0));
          leaf.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
          g.add(leaf);
        }
        face(g, r * 0.95, y(98), def);
        return g;
      },
      pickle(def, s, mats) {
        const g = new T.Group();
        const r = def.bodyHalfW * s;
        const y = (ay) => (def.baseY - ay) * s;
        const body = part(new T.CapsuleGeometry(r, (148 - 92) * s + r * 0.1, 10, 28), mats.main, { thick: true });
        body.position.y = y(118);
        g.add(body);
        const bump = toon('#5B7F24');
        const bumpGeom = new T.SphereGeometry(r * 0.11, 8, 6);
        for (let i = 0; i < 18; i++) {
          const a = i * 2.4 + 1.9;
          const ay = 80 + ((i * 37) % 88);
          const front = Math.sin(a) > 0.2 && ay < 138; // keep the face clean
          if (front) continue;
          const b = part(bumpGeom, bump, { ink: false, shadow: false });
          b.position.set(Math.cos(a) * r * 0.97, y(ay), Math.sin(a) * r * 0.97);
          g.add(b);
        }
        // The lid of the jar, as a hat.
        const red = toon('#E5412D');
        const lid = part(new T.CylinderGeometry(r * 0.92, r * 0.92, 24 * s, 24), red);
        lid.position.y = y(50);
        g.add(lid);
        const top = part(new T.CylinderGeometry(r * 0.76, r * 0.84, 10 * s, 24), red);
        top.position.y = y(33);
        g.add(top);
        face(g, r, y(112), def);
        return g;
      },
    };

    // Anyone without a 3D body (the bosses, for now) is a cardboard cut-out.
    function cutout(def, s) {
      const g = new T.Group();
      const tex = new T.TextureLoader().load(SW.art.bodyDataUrl(def));
      tex.colorSpace = T.SRGBColorSpace;
      const plane = new T.Mesh(new T.PlaneGeometry(200 * s, 220 * s), new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: T.DoubleSide }));
      plane.position.y = (def.baseY - 110) * s;
      plane.castShadow = true;
      g.add(plane);
      return g;
    }

    function makeFighter(f) {
      const def = f.def;
      const s = ART * U * (def.scale || 1);
      const mats = { main: toon(def.color), hand: toon(SW.HAND), limb: toon(INK) };
      const root = new T.Group(); // position and facing
      const pivot = new T.Group(); // rolls and falls around the body centre
      const center = new T.Vector3(0, (def.baseY - def.bodyCy) * s, 0);
      pivot.position.copy(center);
      root.add(pivot);
      const inner = new T.Group(); // everything, offset back so the pivot is the centre
      inner.position.copy(center).multiplyScalar(-1);
      pivot.add(inner);
      const bodyWrap = new T.Group(); // squash and stretch
      inner.add(bodyWrap);
      const build = BODIES[f.id];
      const body = build ? build(def, s, mats) : cutout(def, s);
      bodyWrap.add(body);

      const limbGeom = new T.CylinderGeometry(def.limbW * s * 0.5, def.limbW * s * 0.5, 1, 8);
      const handGeom = new T.SphereGeometry(10 * s, 14, 10);
      const footGeom = new T.SphereGeometry(1, 14, 10);
      const arms = [0, 1].map((i) => {
        const upper = part(limbGeom, mats.limb, { ink: false });
        const lower = part(limbGeom, mats.limb, { ink: false });
        const hand = part(handGeom, mats.hand);
        inner.add(upper, lower, hand);
        return { upper, lower, hand, z: i ? 0.16 : -0.16 };
      });
      const legs = def.legs.map((_, i) => {
        const leg = part(limbGeom, mats.limb, { ink: false });
        const foot = part(footGeom, mats.hand);
        foot.scale.set(15 * s, 8 * s, 11 * s);
        inner.add(leg, foot);
        return { leg, foot, z: i ? 0.12 : -0.12 };
      });

      const shadow = new T.Mesh(new T.CircleGeometry(1, 24), new T.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.22, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.006;
      scene.add(shadow);
      scene.add(root);
      return { id: f.id, def, s, mats, root, pivot, bodyWrap, arms, legs, shadow, squash: 0, squashV: 0, wasGround: true };
    }

    const pa = new T.Vector3();
    const pb = new T.Vector3();
    const pm = new T.Vector3();

    function poseFighter(v, f, dt) {
      const d = v.def;
      const s = v.s;
      const P = SW.render.pose(f);
      const top = d.baseY; // art y of the feet: local y = (baseY - ay) * s
      const L = (ax, ay, z, out) => out.set((ax - 100) * s, (top - ay) * s, z);

      v.root.position.set(wx(f.x), wy(f.y) - (P.sink || 0) * (d.baseY - d.bodyTop || 0) * s, 0);
      v.root.scale.x = f.facing;
      v.pivot.rotation.z = 0;
      v.pivot.position.y = (d.baseY - d.bodyCy) * s;
      if (f.ko) {
        const k = clamp01(f.koTime * 3);
        v.pivot.rotation.z = (Math.PI / 2) * k;
        v.pivot.position.y -= (d.baseY - d.bodyCy - d.bodyHalfW) * s * k;
      } else if (P.rot) v.pivot.rotation.z = -P.rot;

      // Squash and stretch: a spring, kicked by landings and hits, stretched in the air.
      const target = f.onGround || f.ko ? 0 : -Math.min(0.16, Math.abs(f.vy) / 4200);
      if (!reduceMotion) {
        v.squashV += ((target - v.squash) * 220 - v.squashV * 14) * dt;
        v.squash += v.squashV * dt;
      } else v.squash = 0;
      const q = v.squash;
      v.bodyWrap.scale.set(1 + q, 1 - q, 1 + q);
      v.bodyWrap.position.y = -P.bodyDy * s;

      for (let i = 0; i < 2; i++) {
        const arm = v.arms[i];
        const sh = d.arms[i].sh;
        const hand = P.hands[i];
        const c = SW.art.armCurve(sh, hand);
        L(c.x1, c.y1 + P.bodyDy, arm.z, pa);
        L(c.x2, c.y2 + P.bodyDy, arm.z, pb);
        // The elbow: the middle of the 2D arm curve.
        L(0.25 * c.x1 + 0.5 * c.cx + 0.25 * c.x2, 0.25 * c.y1 + 0.5 * (c.cy + P.bodyDy) + 0.25 * c.y2, arm.z, pm);
        segment(arm.upper, pa, pm);
        segment(arm.lower, pm, pb);
        arm.hand.position.copy(pb);
      }
      d.legs.forEach((leg, i) => {
        const l = SW.art.legLine(leg, P.legs[i]);
        const g = v.legs[i];
        L(l.x1, l.y1, g.z, pa);
        L(l.x2, l.y2, g.z, pb);
        segment(g.leg, pa, pb);
        L(l.fx, l.fy, g.z, pm);
        g.foot.position.copy(pm);
      });

      // Hit flash.
      const glow = f.flash > 0 ? 0.28 : 0;
      v.mats.main.emissive.setRGB(glow, glow * 0.9, glow * 0.8);
      v.mats.hand.emissive.setRGB(glow, glow * 0.9, glow * 0.8);

      // Shadow on the board, smaller when jumping.
      const lift = Math.max(0, wy(f.y));
      v.shadow.position.x = wx(f.x);
      const w = (d.box.w / 2) * U * Math.max(0.4, 1 - lift / 4);
      v.shadow.scale.set(w, w * 0.35, 1);
    }

    // ---------- particles: juice, dust, flames ----------
    const MAXP = reduceMotion ? 60 : 320;
    const pGeom = new T.IcosahedronGeometry(1, 1);
    const pMat = new T.MeshBasicMaterial({ color: '#FFFFFF' });
    const pMesh = new T.InstancedMesh(pGeom, pMat, MAXP);
    pMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    pMesh.frustumCulled = false;
    scene.add(pMesh);
    const ps = [];
    const col = new T.Color();
    for (let i = 0; i < MAXP; i++) pMesh.setColorAt(i, col.set('#FFFFFF'));

    function emit(x, y, z, vx, vy, vz, color, size, life, grav) {
      if (ps.length >= MAXP) ps.shift();
      ps.push({ x, y, z, vx, vy, vz, color, size, life, t: 0, grav: grav === undefined ? -9 : grav });
    }
    function burst(ex, ey, color, n, speed, size, grav) {
      const k = reduceMotion ? 0.3 : 1;
      for (let i = 0; i < Math.ceil(n * k); i++) {
        const a = Math.random() * Math.PI * 2;
        const e = (Math.random() - 0.3) * 1.2;
        const v = speed * U * (0.4 + Math.random() * 0.6);
        emit(wx(ex), wy(ey), 0, Math.cos(a) * v, Math.sin(a) * v + 1.2, e * v, color, size * U * (0.5 + Math.random() * 0.7), 0.45 + Math.random() * 0.35, grav);
      }
    }
    function updateParticles(dt) {
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.t += dt;
        if (p.t >= p.life) {
          ps.splice(i, 1);
          continue;
        }
        p.vy += p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.02 && p.grav < 0) {
          p.y = 0.02;
          p.vy *= -0.3;
          p.vx *= 0.6;
        }
      }
      const m = new T.Matrix4();
      for (let i = 0; i < MAXP; i++) {
        const p = ps[i];
        if (p) {
          const k = p.size * (1 - (p.t / p.life) * 0.7);
          m.makeScale(k, k, k).setPosition(p.x, p.y, p.z);
          pMesh.setColorAt(i, col.set(p.color));
        } else m.makeScale(0, 0, 0);
        pMesh.setMatrixAt(i, m);
      }
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
    }

    // ---------- projectiles ----------
    const shots = [];
    function shotMesh(p) {
      const g = new T.Group();
      if (p.kind === 'wave') {
        const plate = new T.CylinderGeometry(p.r * 1.5 * U, p.r * 1.5 * U, 0.06, 24);
        for (let i = 0; i < 3; i++) {
          const m = part(plate, toon(i % 2 ? '#F3E3C3' : '#FFFFFF'));
          m.position.y = i * 0.08;
          g.add(m);
        }
      } else if (p.kind === 'puddle') {
        const m = new T.Mesh(new T.CylinderGeometry(p.r * 1.8 * U, p.r * 1.9 * U, 0.03, 24), toon('#C3DA55'));
        m.scale.z = 0.6;
        m.position.y = 0.02;
        m.receiveShadow = true;
        g.add(m);
        const rim = new T.Mesh(new T.CylinderGeometry(p.r * 1.98 * U, p.r * 2.02 * U, 0.015, 24), new T.MeshBasicMaterial({ color: INK }));
        rim.scale.z = 0.62;
        rim.position.y = 0.01;
        g.add(rim);
      } else {
        const color = p.kind === 'tears' ? '#9ED8F7' : p.kind === 'brine' ? '#C3DA55' : '#E5412D';
        const m = part(new T.SphereGeometry(p.r * U * 1.2, 16, 12), toon(color), { thick: true });
        if (p.kind === 'tears') m.scale.set(1, 1.3, 1);
        g.add(m);
      }
      scene.add(g);
      return g;
    }
    function drawShots(list, dt) {
      while (shots.length < list.length) shots.push(null);
      for (let i = 0; i < shots.length; i++) {
        const p = list[i];
        if (!p) {
          if (shots[i]) {
            scene.remove(shots[i]);
            shots[i] = null;
          }
          continue;
        }
        if (!shots[i] || shots[i].userData.kind !== p.kind) {
          if (shots[i]) scene.remove(shots[i]);
          shots[i] = shotMesh(p);
          shots[i].userData.kind = p.kind;
        }
        const m = shots[i];
        m.position.set(wx(p.x), wy(p.y), 0);
        if (p.kind === 'puddle') {
          m.rotation.z = 0;
          continue;
        }
        m.rotation.z -= Math.sign(p.vx) * dt * (p.kind === 'wave' ? 2 : 8);
        if (!reduceMotion && Math.random() < 0.5) emit(wx(p.x), wy(p.y), 0, -Math.sign(p.vx) * 0.6, 0.3, 0, p.kind === 'tears' ? '#CDEEFF' : p.kind === 'brine' ? '#DDEB8C' : p.kind === 'wave' ? '#FFFFFF' : '#F58A78', 0.035, 0.3, 0);
      }
    }

    // ---------- who is who, when both are the same vegetable ----------
    const tags = [null, null];
    function drawTags(s, labels) {
      const same = s.fighters[0].id === s.fighters[1].id;
      for (const f of s.fighters) {
        let tag = tags[f.side];
        if (same && (!tag || tag.userData.text !== labels[f.side])) {
          if (tag) {
            scene.remove(tag);
            tag.material.map.dispose();
            tag.material.dispose();
          }
          const map = canvasTexture(320, 80, (g) => {
            g.scale(2, 2);
            SW.render.nameTag(g, labels[f.side], f.side, 80, 20);
          });
          tag = tags[f.side] = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthTest: false }));
          tag.scale.set(1.6, 0.4, 1);
          tag.userData.text = labels[f.side];
          scene.add(tag);
        }
        if (!tag) continue;
        tag.visible = same && !f.ko;
        tag.position.set(wx(f.x), wy(f.y - f.def.box.h - 34), 0.6);
      }
    }

    // ---------- state ----------
    let views = [];
    let viewKey = '';
    let tWorld = 0;

    function syncFighters(s) {
      const key = s.fighters.map((f) => f.id).join('|');
      if (key === viewKey) return;
      for (const v of views) {
        scene.remove(v.root);
        scene.remove(v.shadow);
      }
      views = s.fighters.map(makeFighter);
      viewKey = key;
    }

    function onEvents(events, s) {
      hud.onEvents(events, s);
      if (!s || !s.fighters) return;
      syncFighters(s);
      for (const e of events) {
        if (e.type === 'hit') {
          const big = e.kind === 'roll' || e.kind === 'finisher';
          burst(e.x, e.y, e.color, big ? 30 : 16, big ? 460 : 380, 7);
          const v = views[e.target];
          if (v) v.squashV += big ? 9 : 6;
          kick(big ? 0.14 : e.counter ? 0.1 : 0.07, big ? 0.22 : 0.16);
          if (e.kind === 'finisher' && !reduceMotion) {
            cam.zoom = Math.max(cam.zoom, 0.45);
            cam.zoomX = wx(e.x);
          }
        } else if (e.type === 'armor') {
          burst(e.x, e.y, '#BFE3A0', 14, 280, 6);
          kick(0.04, 0.1);
        } else if (e.type === 'dodge') {
          burst(e.x, e.y, '#FFFFFF', 16, 280, 5, 0);
          const v = views[e.target];
          if (v) v.squashV -= 6;
        } else if (e.type === 'lemonTake') {
          burst(e.x, e.y, '#FFE23B', 26, 340, 7);
          burst(e.x, e.y, '#FFFFFF', 10, 240, 5, 0);
        } else if (e.type === 'lemonLand') {
          burst(e.x, e.y, world.dust, 10, 180, 5);
        } else if (e.type === 'parry') {
          burst(e.x, e.y, '#7FDBFF', 22, 360, 6, 0);
          burst(e.x, e.y, '#FFFFFF', 12, 240, 5, 0);
          const v = views[e.target];
          if (v) v.squashV -= 4;
        } else if (e.type === 'block') {
          burst(e.x, e.y, '#FFFFFF', 10, 280, 5);
        } else if (e.type === 'ko') {
          burst(e.x, e.y, s.fighters[e.target].def.color, 40, 520, 9);
          kick(0.2, 0.45);
          cam.zoom = 1;
          cam.zoomX = wx(e.x);
        } else if (e.type === 'land') {
          const f = s.fighters[e.owner];
          const v = views[e.owner];
          if (v) v.squashV += 5;
          if (f) for (let i = 0; i < 6; i++) emit(wx(f.x) + (Math.random() - 0.5) * 0.5, 0.04, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 1.2, 0.4, 0, world.dust, 0.05, 0.4, 0);
        } else if (e.type === 'jump') {
          const v = views[e.owner];
          if (v) v.squashV -= 4;
        } else if (e.type === 'clash') {
          burst(e.x, e.y, '#FFFFFF', 16, 320, 6);
        } else if (e.type === 'digOut') {
          burst(e.x, e.y, '#8A5A34', 26, 380, 7);
          kick(0.07, 0.15);
        } else if (e.type === 'splash') {
          burst(e.x, e.y, '#C3DA55', 14, 220, 5);
        }
      }
    }

    function kick(amp, dur) {
      if (reduceMotion) return;
      cam.amp = Math.max(cam.amp, amp);
      cam.shake = Math.max(cam.shake, dur);
    }

    function effects(s, dt) {
      for (const f of s.fighters) {
        if (f.ko) continue;
        const x = wx(f.x);
        const y = wy(f.y - f.def.box.h * 0.45);
        if (f.burn > 0 && Math.random() < dt * 30) emit(x + (Math.random() - 0.5) * 0.4, y + 0.3, 0.2, 0, 1.4, 0, Math.random() < 0.5 ? '#FFD23F' : '#FF7A1A', 0.06, 0.5, 0);
        if (f.slow > 0 && Math.random() < dt * 8) emit(x + (Math.random() - 0.5) * 0.5, y + 0.2, 0.3, 0, -0.6, 0, '#7EC8F2', 0.05, 0.6, 0);
        const sp = f.def.special;
        if (f.action === 'special' && sp.kind === 'flame' && f.actionTime >= sp.startup && f.actionTime < sp.startup + sp.active) {
          const mouthX = x + f.facing * 0.35;
          for (let i = 0; i < 4; i++) {
            const v = 3 + Math.random() * 3;
            emit(mouthX, y + 0.35, 0.1, f.facing * v, (Math.random() - 0.3) * 0.8, (Math.random() - 0.5) * 0.6, Math.random() < 0.5 ? '#FFD23F' : '#FF7A1A', 0.07 + Math.random() * 0.05, 0.32, 0.5);
          }
        }
        if (SW.engine.under(f) && Math.random() < dt * 50) emit(x + (Math.random() - 0.5) * 0.7, 0.05, 0.2, (Math.random() - 0.5) * 1.5, 1.8, 0.4, '#8A5A34', 0.06, 0.4);
        if (f.action === 'walk' && f.onGround && Math.random() < dt * 6) emit(x, 0.03, 0, -f.facing * 0.4, 0.3, 0, world.dust, 0.04, 0.35, 0);
      }
    }

    function updateCamera(s, dt) {
      const xs = s.fighters.map((f) => wx(f.x));
      const mid = (xs[0] + xs[1]) / 2;
      const sep = Math.abs(xs[0] - xs[1]);
      const k = 1 - Math.exp(-dt * 3.5);
      cam.x += (Math.max(-2.4, Math.min(2.4, mid)) - cam.x) * k;
      cam.dist += (Math.max(6.4, Math.min(9.6, 5.2 + sep * 0.7)) - cam.dist) * k;
      cam.zoom = Math.max(0, cam.zoom - dt * 0.7);
      const z = reduceMotion ? 0 : cam.zoom;
      const sway = reduceMotion ? 0 : Math.sin(tWorld * 0.35) * 0.12;
      let x = cam.x + (cam.zoomX - cam.x) * z * 0.5 + sway;
      const high = Math.max(0, ...s.fighters.map((f) => (f.ko ? 0 : wy(f.y) - 0.7)));
      cam.lift += (high * 0.55 - cam.lift) * (1 - Math.exp(-dt * 9));
      let y = 1.9 + cam.lift - z * 0.5;
      const d = cam.dist - z * 2;
      if (cam.shake > 0) {
        cam.shake -= dt;
        const a = cam.amp * clamp01(cam.shake / 0.15);
        x += (Math.random() - 0.5) * a;
        y += (Math.random() - 0.5) * a;
        if (cam.shake <= 0) cam.amp = 0;
      }
      camera.position.set(x, y, d);
      camera.lookAt(x - sway * 0.5, 1.3 + cam.lift - z * 0.25, 0);
    }

    function resize() {
      const w = canvas.clientWidth || C.W;
      const h = canvas.clientHeight || C.H;
      gl.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      hud.resize();
    }
    resize();

    function draw(s, labels, dt) {
      if (canvas.width !== Math.round(canvas.clientWidth * gl.getPixelRatio())) resize();
      syncFighters(s);
      tWorld += dt;
      setWorld(s.arena);
      world.update(dt, s);
      const order = views;
      for (let i = 0; i < order.length; i++) poseFighter(order[i], s.fighters[i], dt);
      effects(s, dt);
      drawShots(s.projectiles, dt);
      drawTags(s, labels);
      updateParticles(dt);
      updateCamera(s, dt);
      gl.render(scene, camera);
      hud.draw(s, labels, dt);
    }

    function reset() {
      ps.length = 0;
      hud.reset();
    }

    return { draw, onEvents, showBanner: hud.showBanner, callout: hud.callout, resize, reset, lower, is3d: true };
  }

  SW.render3d = { available, create };
})((globalThis.SW = globalThis.SW || {}));
