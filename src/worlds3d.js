// 3D worlds that have their own rule (the rule itself is in engine.js, WORLDS).
// Hidden behind the "worlds" feature in config.js. Each builder gets the 3D
// renderer's tools and returns { root, background, fog, dust, live, update }.
// live: objects that move. Everything else is joined into one mesh and cannot.
(function (SW) {
  'use strict';

  // Inside a fridge: an icy glass shelf, giant groceries, icicles and cold mist.
  function fridge({ T, toon, part, canvasTexture, touch, reduceMotion }) {
    const root = new T.Group();
    const add = (mesh, x, y, z) => {
      mesh.position.set(x, y, z);
      root.add(mesh);
      return mesh;
    };
    const box = (w, h, d, mat, opts) => part(new T.BoxGeometry(w, h, d), mat, opts);
    const still = { shadow: false };

    root.add(new T.HemisphereLight('#F4FBFF', '#8FB4CC', 1.35));
    const lamp = new T.DirectionalLight('#FFFFFF', 1.7);
    lamp.position.set(-3, 9, 6);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(touch ? 512 : 1024, touch ? 512 : 1024);
    Object.assign(lamp.shadow.camera, { left: -7, right: 7, top: 5, bottom: -3, near: 1, far: 25 });
    lamp.shadow.bias = -0.0015;
    root.add(lamp);

    // The shell: ribbed back wall, side walls, floor.
    const ribs = canvasTexture(256, 64, (g, w, h) => {
      g.fillStyle = '#DDEDF6';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#C7DFEC';
      for (let i = 0; i < 8; i++) g.fillRect(i * (w / 8), 0, 5, h);
    });
    ribs.repeat.set(3, 1);
    add(new T.Mesh(new T.PlaneGeometry(24, 16), toon('#FFFFFF', { map: ribs })), 0, 4, -7);
    const side = toon('#CFE3EF');
    for (const s of [-1, 1]) add(box(0.5, 16, 14, side, still), s * 10, 4, -1);
    const bottom = add(new T.Mesh(new T.PlaneGeometry(24, 20), toon('#B4D0E0')), 0, -0.6, 0);
    bottom.rotation.x = -Math.PI / 2;
    bottom.receiveShadow = true;

    // The shelf they fight on: ice with scratches and a frosty rim.
    const ice = canvasTexture(512, 256, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#CDEBFA');
      grad.addColorStop(1, '#9FD3EE');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 26; i++) {
        const x = (i * 97) % w;
        const y = (i * 53) % h;
        g.lineWidth = 1 + (i % 3);
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 40, y - 8, x + 60 + (i % 5) * 14, y + 5);
        g.stroke();
      }
    });
    const shelf = add(box(10.6, 0.22, 4.4, toon('#FFFFFF', { map: ice }), { thick: true }), 0, -0.11, 0.7);
    shelf.receiveShadow = true;
    const frost = toon('#FFFFFF');
    const lump = new T.SphereGeometry(0.2, 10, 8);
    for (let i = 0; i < 15; i++) {
      const m = part(lump, frost, still);
      m.scale.set(1.5 + (i % 3) * 0.4, 0.45, 0.8);
      add(m, -5 + i * 0.715, -0.02, -1.5);
    }

    // Back shelves: one at floor level, one high up with icicles under it.
    const glass = toon('#A9D3E6');
    add(box(19.4, 0.16, 2.6, glass, still), 0, -0.1, -5.4);
    add(box(19.4, 0.16, 2.6, glass, still), 0, 3.5, -5.4);
    const icicle = new T.ConeGeometry(0.1, 1, 6);
    const icy = toon('#E9F8FF');
    for (let i = 0; i < 24; i++) {
      const len = 0.35 + ((i * 7) % 5) * 0.13;
      const m = part(icicle, icy, still);
      m.scale.set(1, len, 1);
      m.rotation.x = Math.PI;
      add(m, -9 + i * 0.78, 3.42 - len / 2, -4.2);
    }

    // Groceries.
    const milk = new T.Group();
    const body = box(1.5, 2.1, 1.3, toon('#FFFFFF'), still);
    body.position.y = 1.05;
    const band = box(1.53, 0.7, 1.33, toon('#3D8BD4'), { shadow: false, ink: false });
    band.position.y = 0.85;
    const roof = part(new T.CylinderGeometry(0.02, 1.02, 0.65, 4), toon('#DCEBFA'), still);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 2.42;
    milk.add(body, band, roof);
    milk.rotation.y = 0.3;
    add(milk, -7.2, 0, -5.2);

    const jar = new T.Group();
    const brine = part(new T.CylinderGeometry(0.85, 0.85, 1.9, 24), toon('#B9CF6A'), still);
    brine.position.y = 0.95;
    const lid = part(new T.CylinderGeometry(0.92, 0.92, 0.3, 24), toon('#E5412D'), still);
    lid.position.y = 2.05;
    jar.add(brine, lid);
    for (let i = 0; i < 4; i++) {
      const pickle = part(new T.CapsuleGeometry(0.15, 0.8, 4, 10), toon('#4F8A34'), still);
      pickle.position.set(-0.5 + i * 0.34, 0.9 + (i % 2) * 0.15, 0.78);
      pickle.rotation.z = (i % 2 ? -1 : 1) * 0.14;
      jar.add(pickle);
    }
    add(jar, -4.3, 0, -5.3);

    const tray = box(4, 0.45, 1.5, toon('#C9B79C'), still);
    add(tray, -0.6, 0.22, -5.2);
    const egg = new T.SphereGeometry(0.36, 16, 12);
    for (let i = 0; i < 5; i++) {
      const m = part(egg, toon(i % 2 ? '#FFF3E0' : '#EBC9A0'), still);
      m.scale.y = 1.3;
      add(m, -2.2 + i * 0.8, 0.75, -5.1);
    }

    const wedge = new T.Shape();
    wedge.moveTo(0, 0);
    wedge.lineTo(2.6, 0);
    wedge.lineTo(2.6, 1.5);
    wedge.closePath();
    const cheese = part(new T.ExtrudeGeometry(wedge, { depth: 1.1, bevelEnabled: false }), toon('#FFCB3D'), still);
    add(cheese, 2.2, 0, -5.8);
    const hole = new T.MeshBasicMaterial({ color: '#E39F1E' });
    for (const [x, y, r] of [[1.2, 0.35, 0.14], [1.9, 0.8, 0.19], [2.2, 0.32, 0.12]]) {
      add(new T.Mesh(new T.CircleGeometry(r, 18), hole), 2.2 + x, y, -4.68);
    }

    const juice = part(new T.CylinderGeometry(0.62, 0.7, 2, 20), toon('#FF9A2E'), still);
    add(juice, 6.4, 1, -5.3);
    add(part(new T.CylinderGeometry(0.3, 0.55, 0.5, 20), toon('#FF9A2E'), still), 6.4, 2.25, -5.3);
    add(part(new T.CylinderGeometry(0.34, 0.34, 0.25, 20), toon('#2E8B47'), still), 6.4, 2.6, -5.3);
    const lemon = part(new T.SphereGeometry(0.6, 20, 14), toon('#FFE14D'), still);
    lemon.scale.set(1.25, 1, 1);
    add(lemon, 8, 0.6, -4.9);

    // Cold mist creeping over the shelf.
    const mist = [];
    const fogTex = canvasTexture(128, 64, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.setTransform(1, 0, 0, 0.5, 0, h / 4);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });
    for (let i = 0; i < 7; i++) {
      const m = new T.Mesh(
        new T.PlaneGeometry(4.5, 1.1),
        new T.MeshBasicMaterial({ map: fogTex, transparent: true, depthWrite: false, opacity: 0.7, fog: false }),
      );
      add(m, -9 + i * 3, 0.1, i % 2 ? -1.9 : -2.6);
      mist.push(m);
    }

    return {
      root,
      background: new T.Color('#D5E9F3'),
      fog: null,
      dust: '#FFFFFF', // ice chips
      update(dt) {
        if (reduceMotion) return;
        for (let i = 0; i < mist.length; i++) {
          mist[i].position.x += dt * (0.25 + (i % 3) * 0.1);
          if (mist[i].position.x > 11) mist[i].position.x = -11;
        }
      },
    };
  }

  // A kitchen table in the morning sun, set for breakfast. The rolling pin is the rule.
  function kitchen({ T, toon, part, canvasTexture, touch, reduceMotion, wx, U }) {
    const root = new T.Group();
    const still = { shadow: false };
    const add = (mesh, x, y, z) => {
      mesh.position.set(x, y, z);
      root.add(mesh);
      return mesh;
    };
    const box = (w, h, d, color, opts) => part(new T.BoxGeometry(w, h, d), toon(color), opts || still);
    const tube = (top, bottom, h, color, seg) => part(new T.CylinderGeometry(top, bottom, h, seg || 24), toon(color), still);
    const ball = (r, color) => part(new T.SphereGeometry(r, 20, 14), toon(color), still);

    root.add(new T.HemisphereLight('#FFF6E4', '#B98B5E', 1.2));
    const sun = new T.DirectionalLight('#FFEBC2', 1.9);
    sun.position.set(5, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(touch ? 512 : 1024, touch ? 512 : 1024);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 5, bottom: -3, near: 1, far: 25 });
    sun.shadow.bias = -0.0015;
    root.add(sun);

    // Tiled wall with a window.
    const tiles = canvasTexture(128, 128, (g, w, h) => {
      g.fillStyle = '#FBE9C6';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#EBCF9C';
      g.lineWidth = 5;
      g.strokeRect(0, 0, w, h);
    });
    tiles.repeat.set(20, 10);
    add(new T.Mesh(new T.PlaneGeometry(40, 20), toon('#FFFFFF', { map: tiles })), 0, 4, -12);
    const view = canvasTexture(256, 192, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#7CC8F2');
      sky.addColorStop(1, '#DFF3FB');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#FFE27A';
      g.beginPath();
      g.arc(196, 50, 24, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#8CC665';
      g.beginPath();
      g.ellipse(70, h + 10, 130, 60, 0, 0, Math.PI * 2);
      g.ellipse(210, h + 20, 110, 60, 0, 0, Math.PI * 2);
      g.fill();
    });
    add(new T.Mesh(new T.PlaneGeometry(7, 5), new T.MeshBasicMaterial({ map: view })), 0, 4.6, -11.9);
    for (const [w, h, x, y] of [[7.5, 0.3, 0, 7.2], [7.9, 0.36, 0, 2], [0.3, 5.2, -3.6, 4.6], [0.3, 5.2, 3.6, 4.6], [0.16, 5, 0, 4.6], [7, 0.16, 0, 4.9]]) {
      add(box(w, h, 0.3, '#FFFFFF'), x, y, -11.8);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const fold = tube(0.36, 0.46, 5.8, i % 2 ? '#E5412D' : '#F06A55', 10);
        add(fold, s * (3.5 + i * 0.6), 4.6, -11.4);
      }
    }

    // The counter at the back, with a pot and a kettle.
    add(box(30, 2.4, 2.6, '#7FB3A6'), 0, -0.7, -10);
    add(box(30.4, 0.25, 2.9, '#F4EFE6'), 0, 0.6, -10);
    add(tube(1.3, 1.2, 1.5, '#D9483B'), -7.6, 1.5, -10);
    add(tube(1.38, 1.38, 0.16, '#8E2A22'), -7.6, 2.3, -10);
    add(ball(0.18, '#2B2118'), -7.6, 2.5, -10);
    const kettle = add(ball(1, '#B9C7D1'), 7.4, 1.6, -10);
    kettle.scale.y = 0.95;
    const spout = add(tube(0.14, 0.26, 1.2, '#B9C7D1', 12), 6.3, 1.9, -10);
    spout.rotation.z = 0.8;
    const grip = add(part(new T.TorusGeometry(0.7, 0.1, 8, 20, Math.PI), toon('#2B2118'), still), 7.4, 2.4, -10);
    grip.rotation.z = 0;

    // The table: warm wood under a checked cloth.
    const wood = canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = '#B97A42';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(84,48,20,0.4)';
      g.lineWidth = 3;
      for (let i = 0; i < 6; i++) g.strokeRect(-4, i * (h / 6), w + 8, h / 6);
    });
    wood.repeat.set(2, 1);
    const table = add(part(new T.BoxGeometry(24, 0.4, 9), toon('#FFFFFF', { map: wood }), { thick: true, shadow: false }), 0, -0.24, -1.8);
    table.receiveShadow = true;
    const check = canvasTexture(128, 128, (g, w, h) => {
      g.fillStyle = '#FFFFFF';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(62,124,196,0.42)';
      g.fillRect(0, 0, w / 2, h);
      g.fillRect(0, 0, w, h / 2);
    });
    check.repeat.set(13, 5);
    const cloth = add(part(new T.BoxGeometry(11.4, 0.06, 4.4), toon('#FFFFFF', { map: check }), still), 0, -0.032, 0.7);
    cloth.receiveShadow = true;

    // Breakfast, seen from a vegetable's height.
    const shaker = (x, color, holes) => {
      add(tube(0.5, 0.62, 1.7, '#F3FBFF'), x, 0.85, -3.6);
      add(tube(0.56, 0.64, 1, color), x, 0.5, -3.6);
      const cap = add(part(new T.SphereGeometry(0.52, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon('#C9D3DA'), still), x, 1.7, -3.6);
      cap.scale.y = 0.85;
      for (let i = 0; i < holes; i++) add(new T.Mesh(new T.SphereGeometry(0.05, 8, 6), new T.MeshBasicMaterial({ color: '#2B2118' })), x - 0.16 * (holes - 1) * 0.5 + i * 0.16, 2.02, -3.22);
    };
    shaker(-2.9, '#FFFFFF', 3);
    shaker(-1.5, '#4A4038', 2);
    const mugX = 1.4;
    add(tube(0.85, 0.78, 1.7, '#FFC21A'), mugX, 0.85, -3.8);
    add(tube(0.76, 0.76, 0.06, '#5B3418'), mugX, 1.69, -3.8);
    add(part(new T.TorusGeometry(0.42, 0.11, 10, 20), toon('#FFC21A'), still), mugX + 1.05, 0.9, -3.8);
    const loaf = add(ball(1, '#C98438'), -5.8, 0.75, -4);
    loaf.scale.set(1.6, 0.85, 0.8);
    for (let i = 0; i < 3; i++) {
      const cut = add(new T.Mesh(new T.CapsuleGeometry(0.06, 0.6, 4, 8), toon('#F2D19A')), -6.5 + i * 0.7, 1.4, -3.45);
      cut.rotation.z = -0.5;
    }
    const bowl = add(part(new T.SphereGeometry(1.5, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), toon('#3E7CC4', { side: T.DoubleSide }), still), 5.3, 1.2, -4);
    bowl.scale.y = 0.8;
    for (const [x, y, r, color] of [[4.6, 1.5, 0.62, '#D6362B'], [5.7, 1.55, 0.66, '#FF9A2E'], [5.15, 2.05, 0.55, '#8CC63F'], [6.25, 1.7, 0.5, '#D6362B']]) add(ball(r, color), x, y, -4);

    // Steam over the mug.
    const puffTex = canvasTexture(64, 64, (g) => {
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255,255,255,0.8)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
    });
    const steam = [0, 1, 2].map((i) => {
      const m = add(new T.Mesh(new T.PlaneGeometry(0.8, 0.8), new T.MeshBasicMaterial({ map: puffTex, transparent: true, depthWrite: false })), mugX, 2 + i * 0.5, -3.7);
      m.userData.t = i / 3;
      return m;
    });

    // The rolling pin: lies across the table and rolls along it.
    const R = SW.engine.WORLDS.kitchen.pin.r * U * 1.15;
    const pin = new T.Group();
    const grain = canvasTexture(64, 64, (g, w, h) => {
      g.fillStyle = '#E2AC68';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#B97A3C';
      g.fillRect(0, 0, 10, h);
      g.fillRect(32, 0, 10, h);
    });
    const roll = part(new T.CylinderGeometry(R, R, 2.6, 20), toon('#FFFFFF', { map: grain }), { thick: true });
    roll.rotation.x = Math.PI / 2;
    pin.add(roll);
    for (const s of [-1, 1]) {
      const handle = part(new T.CylinderGeometry(R * 0.42, R * 0.42, 0.6, 12), toon('#C0392B'));
      handle.rotation.x = Math.PI / 2;
      handle.position.z = s * 1.6;
      pin.add(handle);
    }
    pin.position.y = R;
    pin.visible = false;
    root.add(pin);

    return {
      root,
      background: new T.Color('#FBE9C6'),
      fog: null,
      dust: '#FFFFFF', // flour
      live: [pin],
      update(dt, s) {
        const p = s.pin;
        pin.visible = !!p;
        if (p) {
          const x = wx(p.x);
          pin.position.x = x;
          // Rocks in place as a warning, then rolls.
          pin.rotation.z = p.warn > 0 ? (reduceMotion ? 0 : Math.sin(p.warn * 22) * 0.35) : -x / R;
        }
        if (reduceMotion) return;
        for (const m of steam) {
          m.userData.t = (m.userData.t + dt * 0.35) % 1;
          const t = m.userData.t;
          m.position.set(mugX + Math.sin(t * 6) * 0.15, 1.9 + t * 1.8, -3.7);
          m.material.opacity = Math.sin(t * Math.PI) * 0.7;
        }
      },
    };
  }

  // A fruit and vegetable market. The greengrocer throws in a lemon: that is the rule.
  function market({ T, toon, part, canvasTexture, touch, reduceMotion, wx, U }) {
    const root = new T.Group();
    const still = { shadow: false };
    const add = (mesh, x, y, z) => {
      mesh.position.set(x, y, z);
      root.add(mesh);
      return mesh;
    };
    const box = (w, h, d, color, opts) => part(new T.BoxGeometry(w, h, d), toon(color), opts || still);

    root.add(new T.HemisphereLight('#FFF8E8', '#B59A7A', 1.25));
    const sun = new T.DirectionalLight('#FFF0CC', 1.9);
    sun.position.set(-5, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(touch ? 512 : 1024, touch ? 512 : 1024);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 5, bottom: -3, near: 1, far: 25 });
    sun.shadow.bias = -0.0015;
    root.add(sun);

    // Old stone houses at the end of the street.
    const stone = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#EAD6AE';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#CDB486';
      g.lineWidth = 3;
      for (let r = 0; r < 8; r++) {
        for (let c = -1; c < 4; c++) g.strokeRect(c * 64 + (r % 2) * 32, r * 32, 64, 32);
      }
    });
    stone.repeat.set(2, 2);
    for (const [x, w, h, z] of [[-9, 8, 10, -12], [-1.2, 7, 8.4, -13], [6, 6.6, 9.6, -12.5], [12, 6, 8, -12]]) {
      add(part(new T.BoxGeometry(w, h, 2), toon('#FFFFFF', { map: stone }), still), x, h / 2 - 0.6, z);
      for (const s of [-1, 1]) {
        add(box(1, 1.5, 0.1, '#3E7CA8'), x + s * w * 0.22, 5.6, z + 1.05);
        add(box(1.3, 0.14, 0.3, '#F7EBCF'), x + s * w * 0.22, 4.75, z + 1.1);
      }
    }

    // Stalls: crates of produce under striped awnings.
    const stripes = (color) => {
      const tex = canvasTexture(128, 32, (g, w, h) => {
        g.fillStyle = '#FFFFFF';
        g.fillRect(0, 0, w, h);
        g.fillStyle = color;
        g.fillRect(0, 0, w / 2, h);
      });
      tex.repeat.set(5, 1);
      return tex;
    };
    const pieces = []; // every fruit on the stalls: drawn together, see below
    const stall = (x, color, kinds) => {
      const awning = add(part(new T.BoxGeometry(5, 0.12, 2.2), toon('#FFFFFF', { map: stripes(color) }), still), x, 4.5, -5);
      awning.rotation.x = 0.35;
      for (const s of [-1, 1]) add(box(0.14, 5.2, 0.14, '#8A5A2E'), x + s * 2.3, 1.95, -4.4);
      add(box(4.7, 1, 1.7, '#A86E3A'), x, 0, -5);
      kinds.forEach((kind, i) => {
        const cx = x + (i - (kinds.length - 1) / 2) * 1.52;
        const crate = add(box(1.42, 0.5, 1.25, '#D79B58'), cx, 0.78, -4.55);
        crate.rotation.x = 0.25;
        // A pile: five in front, then four, then three.
        for (let row = 0; row < 3; row++) {
          const n = (kind.n || 4) - row;
          for (let k = 0; k < n; k++) {
            pieces.push({ color: kind.color, r: kind.r, tall: kind.tall || 1, x: cx + (k - (n - 1) / 2) * (1.25 / (kind.n || 4)), y: 1.12 + row * 0.23, z: -4.1 - row * 0.28 });
          }
        }
        // A price sign, with the shekel mark.
        const sign = canvasTexture(96, 64, (g, w, h) => {
          g.fillStyle = '#FFF8DC';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#C0392B';
          g.font = '800 40px Rubik, Arial, sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.direction = 'ltr';
          g.fillText('₪' + kind.price, w / 2, h / 2 + 3);
        });
        add(box(0.04, 0.6, 0.04, '#8A5A2E'), cx + 0.45, 1.85, -4.75);
        add(part(new T.BoxGeometry(0.66, 0.44, 0.04), toon('#FFFFFF', { map: sign }), still), cx + 0.45, 2.2, -4.72);
      });
    };
    stall(-5, '#D9483B', [{ color: '#FF9A2E', r: 0.2, price: 5 }, { color: '#5B2A6E', r: 0.17, tall: 1.6, price: 4 }, { color: '#8CC63F', r: 0.2, price: 7 }]);
    stall(0.2, '#2E8B57', [{ color: '#FFE23B', r: 0.18, tall: 1.15, price: 3 }, { color: '#D6362B', r: 0.2, price: 6 }, { color: '#F2B63C', r: 0.2, price: 8 }]);
    stall(5.4, '#3E7CC4', [{ color: '#4E9A3B', r: 0.16, tall: 1.7, price: 4 }, { color: '#B3204D', r: 0.21, price: 9 }, { color: '#F7C59F', r: 0.2, price: 6 }]);

    // One draw for all the fruit and one for their ink lines, instead of two for each.
    const pieceGeo = new T.SphereGeometry(1, 14, 10);
    const fruit = new T.InstancedMesh(pieceGeo, toon('#FFFFFF'), pieces.length);
    const line = new T.InstancedMesh(pieceGeo, new T.MeshBasicMaterial({ color: '#2B2118', side: T.BackSide }), pieces.length);
    const m4 = new T.Matrix4();
    const tint = new T.Color();
    const INK = 0.013;
    pieces.forEach((p, i) => {
      fruit.setMatrixAt(i, m4.makeScale(p.r, p.r * p.tall, p.r).setPosition(p.x, p.y, p.z));
      fruit.setColorAt(i, tint.set(p.color));
      line.setMatrixAt(i, m4.makeScale(p.r + INK, p.r * p.tall + INK, p.r + INK).setPosition(p.x, p.y, p.z));
    });
    root.add(fruit, line);

    // Lights on a string across the street.
    const bulbs = [];
    for (let i = 0; i < 15; i++) {
      const t = i / 14;
      const bulb = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), new T.MeshBasicMaterial({ color: ['#FFD84A', '#FF7B54', '#7FD1AE'][i % 3] }));
      bulbs.push(add(bulb, -7 + t * 14, 5.3 - Math.sin(t * Math.PI) * 0.7, -3.6));
    }
    const cord = [];
    for (let i = 0; i <= 28; i++) cord.push(new T.Vector3(-7 + i * 0.5, 5.4 - Math.sin((i / 28) * Math.PI) * 0.7, -3.6));
    root.add(new T.Line(new T.BufferGeometry().setFromPoints(cord), new T.LineBasicMaterial({ color: '#4A3826' })));

    // Paved street, and the big crate they fight on.
    const paving = canvasTexture(128, 128, (g, w, h) => {
      g.fillStyle = '#C9B694';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#A8936E';
      g.lineWidth = 4;
      g.strokeRect(0, 0, w, h / 2);
      g.strokeRect(-w / 2, h / 2, w, h / 2);
      g.strokeRect(w / 2, h / 2, w, h / 2);
    });
    paving.repeat.set(16, 12);
    const street = add(new T.Mesh(new T.PlaneGeometry(36, 24), toon('#FFFFFF', { map: paving })), 0, -0.6, -4);
    street.rotation.x = -Math.PI / 2;
    street.receiveShadow = true;
    const planks = canvasTexture(512, 256, (g, w, h) => {
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#DDAA6B' : '#E7B97C';
        g.fillRect(0, (i * h) / 6, w, h / 6);
        g.fillStyle = 'rgba(96,58,22,0.55)';
        g.fillRect(0, (i * h) / 6, w, 4);
        for (const x of [24, w - 24]) {
          g.beginPath();
          g.arc(x, ((i + 0.5) * h) / 6, 4, 0, Math.PI * 2);
          g.fill();
        }
      }
    });
    const floor = add(part(new T.BoxGeometry(10.6, 0.22, 4.4), toon('#FFFFFF', { map: planks }), { thick: true, shadow: false }), 0, -0.11, 0.7);
    floor.receiveShadow = true;

    // The lemon, and the mark that shows where it will land.
    const R = SW.engine.WORLDS.market.lemon.r * U * 1.2;
    const lemon = new T.Group();
    const peel = part(new T.SphereGeometry(R, 22, 16), toon('#FFE23B'), { thick: true });
    peel.scale.x = 1.25;
    lemon.add(peel);
    for (const s of [-1, 1]) {
      const tip = part(new T.SphereGeometry(R * 0.3, 10, 8), toon('#F2CC1E'), still);
      tip.position.x = s * R * 1.25;
      lemon.add(tip);
    }
    const leaf = part(new T.SphereGeometry(R * 0.5, 10, 8), toon('#4E9A3B'), still);
    leaf.scale.set(1, 0.25, 0.5);
    leaf.position.set(R * 1.3, R * 0.45, 0);
    leaf.rotation.z = 0.6;
    lemon.add(leaf);
    lemon.visible = false;
    root.add(lemon);
    const mark = new T.Group();
    const flat = (geo, color, opacity) => {
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      mark.add(m);
      return m;
    };
    flat(new T.CircleGeometry(0.42, 32), '#FFE23B', 0.55);
    flat(new T.RingGeometry(0.42, 0.5, 32), '#2B2118', 0.9);
    const closing = flat(new T.RingGeometry(0.94, 1, 40), '#2B2118', 0.9);
    mark.position.set(0, 0.012, 0.5);
    mark.visible = false;
    root.add(mark);

    let clock = 0;
    return {
      root,
      background: new T.Color('#9ED8F5'),
      fog: null,
      dust: '#E9C9A0',
      live: [lemon, mark],
      update(dt, s) {
        clock += dt;
        const l = s.lemon;
        mark.visible = !!l;
        // Blinks in its last two seconds (steady when motion is reduced).
        lemon.visible = !!l && l.warn <= 0 && (reduceMotion || l.stay > 2 || Math.floor(clock * 8) % 2 === 0);
        if (l) {
          mark.position.x = wx(l.x);
          closing.visible = l.warn > 0;
          closing.scale.setScalar(0.5 + Math.max(0, l.warn) * 0.8);
          lemon.position.set(wx(l.x), (SW.engine.C.GROUND - l.y) * U, 0.5);
          if (!reduceMotion) lemon.rotation.z = l.stay < SW.engine.WORLDS.market.lemon.stay ? 0.15 : clock * 7;
        }
        if (!reduceMotion) bulbs.forEach((b, i) => b.scale.setScalar(1 + Math.sin(clock * 3 + i) * 0.15));
      },
    };
  }

  SW.worlds3d = { fridge, kitchen, market };
})((globalThis.SW = globalThis.SW || {}));
