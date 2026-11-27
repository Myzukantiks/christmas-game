import * as THREE from 'three';

export function createFestival(scene: THREE.Scene) {
  const park = new THREE.Group();
  const material = new Map<number, THREE.MeshStandardMaterial>();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  function block(parent: THREE.Object3D, color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    if (!material.has(color)) material.set(color, new THREE.MeshStandardMaterial({ color, roughness: .72 }));
    const mesh = new THREE.Mesh(geometry, material.get(color)!);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const snow = 0xe6f4ff, pine = 0x175348, gold = 0xffc35f, red = 0xba4943;
  block(park, 0xb5d2da, 0, .08, 0, 36, .16, 27);
  block(park, 0x71513b, 0, 1, 0, 1.1, 2, 1.1);
  for (let i = 0; i < 5; i++) {
    const width = 6.8 - i * 1.15;
    block(park, pine, 0, 2.4 + i * 2, 0, width, 2.1, width);
    block(park, snow, 0, 3.48 + i * 2, 0, width * .95, .14, width * .95);
    for (let j = 0; j < 9; j++) {
      const angle = j * Math.PI * 2 / 9 + i;
      block(park, [gold, red, 0x74bdec][(j + i) % 3], Math.cos(angle) * width * .48, 2.8 + i * 2, Math.sin(angle) * width * .48, .22, .22, .22);
    }
  }
  block(park, gold, 0, 11.7, 0, .52, 1.1, .5);
  block(park, gold, 0, 10.3, 0, 1.1, .35, .5);
  const lights = [new THREE.PointLight(0xffbf68, 45, 14), new THREE.PointLight(0xffd889, 32, 14)];
  lights[0].position.set(0, 7, 0); lights[1].position.set(0, 2.5, 4);
  park.add(...lights);
  const carousels: THREE.Group[] = [];
  for (const x of [-12, 12]) {
    const ride = new THREE.Group(); ride.position.set(x, 0, -3); park.add(ride);
    block(ride, 0x915747, 0, .35, 0, 6.2, .7, 6.2);
    block(ride, gold, 0, .76, 0, 5.9, .12, 5.9);
    block(ride, gold, 0, 2.6, 0, .32, 3.8, .32);
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4, px = Math.cos(angle) * 2, pz = Math.sin(angle) * 2;
      block(ride, gold, px, 2.5, pz, .12, 3.2, .12);
      block(ride, i % 2 ? red : 0x6fb3c4, px, 1.2, pz, .72, .62, .55);
      block(ride, snow, px, 1.65, pz, .42, .42, .42);
    }
    block(ride, red, 0, 4.35, 0, 6.5, .42, 6.5);
    block(ride, snow, 0, 4.62, 0, 5.5, .2, 5.5);
    block(ride, red, 0, 5.1, 0, 3.6, .78, 3.6);
    block(ride, snow, 0, 5.55, 0, 3.2, .18, 3.2);
    block(ride, gold, 0, 6, 0, .5, .85, .5);
    carousels.push(ride);
  }
  const rink = new THREE.Group(); rink.position.set(0, .12, 8); park.add(rink);
  block(rink, 0x87c6d6, 0, .04, 0, 9, .16, 4.5);
  for (const side of [-1, 1]) block(rink, snow, 0, .35, side * 2.3, 9.3, .58, .2);
  const skaters: THREE.Group[] = [];
  function animal(parent: THREE.Group, color: number, x: number, z: number, scarf: number) {
    const g = new THREE.Group(); g.position.set(x, .16, z); parent.add(g);
    block(g, color, 0, .5, 0, .65, .72, .5);
    block(g, color, 0, 1.08, .08, .63, .55, .53);
    for (const side of [-1, 1]) {
      block(g, color, side * .23, 1.46, .08, .16, .27, .2);
      block(g, 0x253238, side * .14, 1.13, .36, .07, .08, .04);
    }
    block(g, scarf, 0, .82, .12, .7, .13, .55);
    return g;
  }
  for (let i = 0; i < 5; i++) skaters.push(animal(rink, [0xb57c56, 0xf4e9db, 0x777987][i % 3], 0, 0, red));
  for (let i = 0; i < 10; i++) animal(park, [0xcb9863, 0xe9dfd0, 0x776b64][i % 3], (i % 5 - 2) * 3.8, 4 + Math.floor(i / 5) * 9, i % 2 ? red : 0x477e8a);
  for (const x of [-8, 8]) {
    block(park, 0x80533d, x, .65, 10, .2, 1.3, .2);
    block(park, 0xd8b585, x, 1.35, 10, 2.1, .18, 1.5);
    for (const z of [8.7, 11.3]) {
      block(park, 0x63867b, x, .62, z, 1.8, .15, .5);
      animal(park, 0xc98e64, x, z + (z < 10 ? -.45 : .45), 0x719e9a);
    }
  }
  const count = 540;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const velocities = Array.from({ length: count }, () => new THREE.Vector3());
  const lives = new Float32Array(count);
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({ size: 5, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  particles.frustumCulled = false; park.add(particles);
  const shades = [0xffd784, 0xff7581, 0x8ae8d8, 0xb4a4ff];
  let cursor = 0, nextBurst = 0, nextFountain = 0;
  function emit(x: number, y: number, z: number, fountain: boolean) {
    const color = new THREE.Color(shades[Math.floor(Math.random() * shades.length)]);
    for (let j = 0; j < (fountain ? 9 : 90); j++) {
      const i = cursor++ % count, offset = i * 3;
      positions[offset] = x; positions[offset + 1] = y; positions[offset + 2] = z;
      colors[offset] = color.r; colors[offset + 1] = color.g; colors[offset + 2] = color.b;
      if (fountain) velocities[i].set((Math.random() - .5) * 2, 3 + Math.random() * 4, (Math.random() - .5) * 2);
      else velocities[i].setFromSphericalCoords(3 + Math.random() * 7, Math.acos(2 * Math.random() - 1), Math.random() * Math.PI * 2);
      lives[i] = fountain ? .6 + Math.random() * .5 : 1.2 + Math.random();
    }
  }
  function update(time: number, delta: number, reduced: boolean) {
    if (!reduced) {
      carousels.forEach((ride, i) => ride.rotation.y += delta * (i ? -.2 : .2));
      skaters.forEach((animal, i) => {
        const angle = time * .22 + i * Math.PI * 2 / skaters.length;
        animal.position.set(Math.cos(angle) * 3.3, .16, Math.sin(angle) * 1.5);
        animal.rotation.y = -angle;
      });
    }
    if (time > 8 && time < 25 && time >= nextBurst) {
      nextBurst = time + 1.25; emit((Math.random() - .5) * 35, 15 + Math.random() * 8, -10, false);
    }
    if (time < 27 && time >= nextFountain) {
      nextFountain = time + .12;
      for (const x of [-6, 6]) emit(x, .3, 11, true);
    }
    for (let i = 0; i < count; i++) {
      if (lives[i] <= 0) continue;
      lives[i] -= delta;
      const o = i * 3;
      if (lives[i] <= 0) { positions[o + 1] = -100; continue; }
      velocities[i].y -= 4.8 * delta;
      positions[o] += velocities[i].x * delta;
      positions[o + 1] += velocities[i].y * delta;
      positions[o + 2] += velocities[i].z * delta;
    }
    particleGeometry.attributes.position.needsUpdate = true;
    particleGeometry.attributes.color.needsUpdate = true;
  }
  park.visible = false; scene.add(park);
  return { park, update };
}
