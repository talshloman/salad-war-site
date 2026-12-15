// 3D worlds that have their own rule (the rule itself is in engine.js, WORLDS).
// Hidden behind the "worlds" feature in config.js. Each builder gets the 3D
// renderer's tools and returns { root, background, fog, dust, update }.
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

  SW.worlds3d = { fridge };
})((globalThis.SW = globalThis.SW || {}));
