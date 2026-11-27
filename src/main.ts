import * as THREE from 'three';
import { createMound, depthToIce, dig, layerAt, nextColumn, type Column } from './game';
import './style.css';
import { createFestival } from './festival';

const surface = document.querySelector<HTMLDivElement>('#scene')!;
const balance = document.querySelector<HTMLElement>('#balance')!;
const layerName = document.querySelector<HTMLElement>('#layer-name')!;
const swatch = document.querySelector<HTMLElement>('#swatch')!;
const depthLabel = document.querySelector<HTMLElement>('#depth-label')!;
const progress = document.querySelector<HTMLProgressElement>('#depth')!;
const digButton = document.querySelector<HTMLButtonElement>('#dig')!;
const sound = document.querySelector<HTMLButtonElement>('#sound')!;
const message = document.querySelector<HTMLElement>('#message')!;
const rewards = document.querySelector<HTMLElement>('#rewards')!;

const step = .56;
const columns = createMound();
let selected = nextColumn(columns, { x: 2, z: 4, height: 0, removed: 0, hits: 0 });
let currency = 0;
let deepest = 0;
let muted = false;
let audio: AudioContext | undefined;
const music = new Audio(import.meta.env.BASE_URL + 'audio/jingle-bells-small.mp3');
music.loop = true;
music.volume = .18;
function startMusic() { if (!muted && music.paused) void music.play().catch(() => {}); }
document.addEventListener('pointerdown', startMusic);
document.addEventListener('keydown', startMusic);
let messageTimer = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function announce(value: string) {
  message.textContent = value;
  clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => { message.textContent = ''; }, 3500);
}

function playHit(broken: boolean, icy: boolean) {
  if (muted || !window.AudioContext) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume().catch(() => {});
  const duration = broken ? .18 : .12;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / audio.sampleRate;
    const envelope = Math.sin(Math.PI * i / samples.length) ** 2;
    const grains = .22 + .78 * Math.max(0, Math.sin(t * 210) * Math.sin(t * 137));
    samples[i] = (Math.random() * 2 - 1) * envelope * grains;
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = icy ? 3400 : 2200;
  filter.Q.value = .7;
  const gain = audio.createGain();
  gain.gain.value = .012;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
}

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  surface.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x483d50, .009);
  const camera = new THREE.OrthographicCamera();
  const focus = new THREE.Vector3(2, 2, 6);
  const cameraDestination = focus.clone();
  const sky = new THREE.HemisphereLight(0xe5efff, 0x777892, 2.4);
  scene.add(sky);
  const moon = new THREE.DirectionalLight(0xffdcc0, 2.1);
  moon.position.set(-24, 38, -19);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  moon.castShadow = true;
  Object.assign(moon.shadow.camera,{left:-66,right:66,top:66,bottom:-66,far:145});
  moon.shadow.camera.updateProjectionMatrix();
  moon.shadow.mapSize.set(1024,1024);
  moon.shadow.bias=-.0005;
  moon.shadow.normalBias=.05;
  scene.add(moon);
  const warm = new THREE.DirectionalLight(0xffb76e, .6);
  warm.position.set(14, 4, 12);
  scene.add(warm);

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  function box(color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    let material = materials.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness: .86 });
      materials.set(color, material);
    }
    const mesh = new THREE.Mesh(cube, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    scene.add(mesh);
    return mesh;
  }

  box(0xc4cee1, 0, -.27, 0, 420, .5, 420);
  function tree(x: number, z: number, size: number) {
    box(0x493b35, x, .45 * size, z, .32 * size, .9 * size, .32 * size);
    for (let tier = 0; tier < 3 + Math.floor(size * 2) % 3; tier++) {
      const width = (1.85 - tier * .32) * size;
      const height = (.91 + tier * .58) * size;
      box((size > 1.4 ? 0x234d43 : 0x123a3e), x, height, z, width, .64 * size, width);
      box(0xa7c4ce, x, height + .31 * size, z, width * .95, .13 * size, width * .95);
    }
  }
  // Fixed seed keeps the same clearing every time the map opens.
  let seed = 4312;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const trunks: THREE.Vector2[] = [];
  for (let attempt=0; attempt<600 && trunks.length<57; attempt++) {
    const x=random()*108-54, z=random()*100-50;
    if ((x/39)**2+(z/36)**2<1 || (Math.abs(x)<29 && z>20 && z<42)) continue;
    const point=new THREE.Vector2(x,z);
    if (trunks.some(other=>other.distanceTo(point)<3.8)) continue;
    trunks.push(point);
    tree(x,z,.8+random()*1.55);
  }

  let shop: Record<string, unknown> = {};
  try {
    const data = JSON.parse(localStorage.getItem('snow.shop.v1') || '{}');
    if (data && typeof data === 'object') shop = data;
  } catch {}
  function savedLevel(key: string) {
    const value = shop[key];
    return typeof value === 'number' && Number.isInteger(value) ? THREE.MathUtils.clamp(value, 0, 3) : 0;
  }
  const totalBlocks=columns.reduce((n,c)=>n+c.height,0);
  const terrain=shop.terrain;
  if(Array.isArray(terrain) && terrain.length===columns.length){
    columns.forEach((c,i)=>{
      const value=terrain[i];
      if(Number.isInteger(value) && value>=0 && value<=c.height*64){
        c.removed=Math.floor(value/64); c.hits=Math.min(value%64,layerAt(c.removed).strength-1);
      }
    });
    selected=nextColumn(columns,selected || columns[0]);
    deepest=Math.min(depthToIce,Math.max(...columns.map(c=>c.removed)));
  }
  currency=Number.isSafeInteger(shop.balance) && Number(shop.balance)>=0 ? Number(shop.balance):0;
  let cleared=columns.reduce((n,c)=>n+c.removed,0);
  const percent=()=>100*cleared/totalBlocks;
  const tools=['Лопата','Ледокол','Ледобур','Кристальный бур'];
  const toolGates=[4,38,72], toolCosts=[850,12000,48000];
  const powerGates=[0,3,12,28,48,65,80,88],powerCosts=[45,260,1200,4200,11000,22000,38000,60000];
  let tier=savedLevel('tier'), force=Math.min(powerCosts.length,Math.max(0,Math.trunc(Number(shop.force)||0)));
  const baseDamage=()=>1+tier*2+force;
  const damage=()=>baseDamage()*(elapsed<powerUntil?2:1);
  const widthGates=[1,19,52],buildingGates=[0,13,45],trainingGates=[0,10,35];
  const gateText=(gate:number)=>percent()<gate?' · расчистить '+gate+'%':'';
  const levels = [savedLevel('rink'), savedLevel('buffet')];
  const names = ['Каток','Буфет'];
  const sites = [new THREE.Vector3(-19,0,28), new THREE.Vector3(21,0,25)];
  const structures = sites.map(pos=>{
    const group=new THREE.Group();
    group.position.copy(pos);
    scene.add(group);
    return group;
  });
  function sign(text: string, x: number, z: number) {
    const entrance = text === 'Новогодняя ярмарка';
    const width = entrance ? 2.6 : 1.75;
    const height = entrance ? .79 : .52;
    const middle = 1.08;
    const post = new THREE.Group();
    post.position.set(x, 0, z);
    // The front face points along the approach to the plots (+Z).
    post.rotation.y = -.12;
    scene.add(post);

    function timber(color: number, y: number, offset: number, w: number, h: number, d: number) {
      const piece = new THREE.Mesh(cube, new THREE.MeshStandardMaterial({color, roughness: 1}));
      piece.scale.set(w, h, d);
      piece.position.set(0, y, offset);
      post.add(piece);
    }
    timber(0x61402f, .62, -.1, .17, 1.24, .18);
    timber(0x956642, middle, 0, width, height, .14);
    timber(0xd1dce0, middle + height / 2 + .018, -.015, width * .96, .045, .15);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.round(512 * height / width);
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#ab794e';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 4; y < canvas.height; y += 5) {
      const start = (y * 43) % 180;
      pen.fillStyle = y % 2 ? '#a57348' : '#b68457';
      pen.fillRect(start, y, 70 + (y * 17) % 245, 2);
    }
    pen.fillStyle = '#69492f';
    for (const nail of [18, 494]) pen.fillRect(nail - 3, canvas.height / 2 - 3, 6, 6);
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.font = 'bold 68px Georgia, serif';
    pen.fillStyle = '#fff0cb';
    const lines = entrance ? text.split(' ') : [text];
    lines.forEach((line, i) => pen.fillText(line, 256, canvas.height * (i + .5) / lines.length, 420));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshStandardMaterial({map, roughness: 1}));
    face.position.set(0, middle, .071);
    post.add(face);
  }
  sites.forEach((pos,index)=>{
    sign(names[index],pos.x,pos.z+5);
    for(const dx of [-6,6]) for(const dz of [-4,4]){
      box(0x916546,pos.x+dx,.38,pos.z+dz,.34,.76,.34);
      box(0xf2e4cb,pos.x+dx,.78,pos.z+dz,.4,.09,.4);
    }
    box(0xa9b6bc,pos.x,.02,pos.z,12,.09,8);
  });
  sign('Новогодняя ярмарка',0,35);
  const lamp = new THREE.PointLight(0xffad62,0,9);
  lamp.position.set(sites[1].x,2.8,sites[1].z+2); scene.add(lamp);
  const fairSkaters: THREE.Group[] = [];
  function buildSite(index:number){
    const group=structures[index], level=levels[index];
    group.clear();
    if(index===0) fairSkaters.length=0;
    function part(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
      const mesh=box(color,x,y,z,w,h,d);
      group.add(mesh);
      return mesh;
    }
    function guest(color:number, scarf:number, x:number, z:number, seated=false){
      const guest=new THREE.Group();
      guest.position.set(x,seated?.44:0,z);
      function piece(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
        const mesh=box(color,x,y,z,w,h,d);guest.add(mesh);
      }
      piece(color,0,.44,0,.54,.6,.43);
      piece(color,0,.96,.06,.58,.5,.5);
      for(const side of [-1,1]){
        piece(color,side*.19,1.29,.04,.14,.22,.18);
        piece(0x252c30,side*.13,1.01,.32,.065,.07,.045);
      }
      piece(scarf,0,.72,.06,.61,.12,.53);
      if(!seated)for(const side of [-1,1])piece(0x50453c,side*.15,.08,.02,.16,.17,.27);
      group.add(guest);return guest;
    }
    const wood=0x92684b, trim=0xe7d9bb, pine=0x2c6257, red=0xb14d45;
    if(index===0){
      const w=5+level*2,d=2.5+level*1.35;
      part(0x7bbbd1,0,.18,0,w,.3,d);
      for(const side of [-1,1]){
        part(trim,0,.45,side*d/2,w,.5,.15);
        part(red,0,.73,side*d/2,w,.1,.19);
        part(trim,side*w/2,.45,0,.15,.5,d);
        for(let x=-w/2;x<=w/2;x+=1)part(pine,x,.49,side*d/2,.095,.56,.21);
      }
      for(let i=0;i<level+1;i++){
        const skater=guest([0xc68b60,0xe7dfd0,0x86786d,0xc6b7a5][i],i%2?0x467b83:0xb94740,0,0);
        skater.position.y=.34;
        const angle=i*Math.PI*2/(level+1);
        skater.position.x=Math.cos(angle)*(w/2-.75);
        skater.position.z=Math.sin(angle)*(d/2-.55);
        fairSkaters.push(skater);
      }
      if(level>=2) for(const x of [-w/2,w/2]){
        part(wood,x,1.35,-d/2,.18,2.7,.18);
        part(0xffdc99,x,2.8,-d/2,.65,.26,.4);
      }
      if(level===3){
        part(pine,0,1.5,-d/2,2.4,1.4,.32);
        for(const x of [-.56,0,.56])part(0xffd280,x,1.58,-d/2+.18,.28,.45,.05);
        for(const x of [-2,2])part(0xd7e6ed,x,.34,0,.07,.025,d-.16);
      }
    } else {
      const w=2+level*1.25,d=1.6+level*.48;
      for(let i=0;i<Math.round(w*4);i++)part(i%2?wood:0x825439,i*.25-w/2,.84,0,.25,1.6,d);
      for(const x of [-w/2,w/2])part(pine,x,2.1,0,.2,1.5,.24);
      part(trim,0,1.67,.3,w+.35,.17,d);
      for(let i=0;i<Math.ceil(w*3);i++){
        const x=i/3-w/2;
        part(i%2?red:trim,x,2.96,0,.34,.25,d+.75);
        part(0xe4edf1,x,3.12,-.25,.34,.11,d+.16);
      }
      for(let i=0;i<level+2;i++){
        part(i%2?red:pine,-w/2+.5+i*.6,1.92,.7,.28,.38,.29);
        part(trim,-w/2+.5+i*.6,2.13,.7,.3,.08,.31);
      }
      if(level>=2)part(0xffce91,0,2.7,.8,w-.3,.12,.15);
      if(level===3)for(const x of [-4,4]){
        part(wood,x,.65,1.4,.24,1.2,.24);
        part(trim,x,1.28,1.4,2,.16,1.3);
        for(const z of [.3,2.5]){
          part(pine,x,.55,z,1.65,.16,.5);
          for(const off of [-.58,.58])part(wood,x+off,.26,z,.14,.5,.25);
        }
      }
      if(level<3){
        for(let i=0;i<level+1;i++){
          const guestModel=guest([0xd39c68,0xe9dfd0,0x88766b][i],i%2?0x678e83:0xb94740,(i-(level/2))*1.1,d/2+1.25);
          guestModel.rotation.y=Math.PI;
        }
      }else{
        for(const x of [-4,4])for(const z of [.3,2.5]){
          const guestModel=guest(z<1?0xe9dfd0:0xc78e65,z<1?0xa74c40:0x477c80,x,z,true);
          guestModel.rotation.y=z<1?0:Math.PI;
        }
        const visitor=guest(0x99897a,0xc05245,0,d/2+1.3);
        visitor.rotation.y=Math.PI;
      }
      lamp.intensity=level*5;
    }
  }
  // Batch the stationary timber, snow caps and pines by material.
  for (const material of materials.values()) {
    const pieces = scene.children.filter((item): item is THREE.Mesh =>
      item instanceof THREE.Mesh && item.material === material);
    if (!pieces.length) continue;
    const batch = new THREE.InstancedMesh(cube, material, pieces.length);
    pieces.forEach((piece, index) => {
      piece.updateMatrix();
      batch.setMatrixAt(index, piece.matrix);
      scene.remove(piece);
    });
    batch.castShadow=true; batch.receiveShadow=true; scene.add(batch);
  }
  const columnByInstance: Column[] = [];

  const topInstances = new Map<Column, number>();
  const snow = new THREE.InstancedMesh(
    cube,
    new THREE.MeshStandardMaterial({ roughness: .86 }),
    columns.reduce((count, column) => count + column.height, 0),
  );
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  for (const column of columns) {
    topInstances.set(column, columnByInstance.length);
    for (let depth = 0; depth < column.height; depth++) {
      const index = columnByInstance.length;
      columnByInstance.push(column);

      matrix.makeScale(.997, step, .997);
      matrix.setPosition(column.x, (column.height - depth - .5) * step, column.z);
      if(depth<column.removed){matrix.makeScale(0,0,0);matrix.setPosition(column.x,-100,column.z);}
      snow.setMatrixAt(index, matrix);
      const variation = .89 + .11 * (Math.sin(column.x * 17 + column.z * 7 + depth) * .5 + .5);
      snow.setColorAt(index, tint.set(layerAt(depth).color).multiplyScalar(variation));
    }
  }
  snow.computeBoundingSphere();
  snow.castShadow=true; snow.receiveShadow=true; scene.add(snow);

  const marker = new THREE.Mesh(
    new THREE.BoxGeometry(1.04, .025, 1.04),
    new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: .74 }),
  );
  scene.add(marker);

  const shovel = new THREE.Group();
  const blade = box(0xa3c3d6, 0, .14, .01, .46, .37, .1);
  const shaft = box(0x9e5738, 0, .66, 0, .09, .83, .09);
  const handle = box(0xe38e51, 0, 1.08, 0, .26, .12, .14);
  shovel.add(blade, shaft, handle);
  scene.add(shovel);
  let strikeAt = -Infinity;
  const strikePoint = new THREE.Vector3();

  const flakesCount = 220;
  const flakes = new Float32Array(flakesCount * 3);
  for (let i = 0; i < flakes.length; i += 3) {
    flakes[i] = (Math.random() - .5) * 53;
    flakes[i + 1] = Math.random() * 19;
    flakes[i + 2] = (Math.random() - .5) * 53;
  }
  const flakeGeometry = new THREE.BufferGeometry();
  const flakePositions = new THREE.BufferAttribute(flakes, 3);
  flakeGeometry.setAttribute('position', flakePositions);
  scene.add(new THREE.Points(flakeGeometry, new THREE.PointsMaterial({
    color: 0xd9edfa, size: 1.7, transparent: true, opacity: .66, depthWrite: false,
  })));

  const debris = Array.from({ length: 56 }, () => {
    const mesh = new THREE.Mesh(cube, new THREE.MeshStandardMaterial());
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, velocity: new THREE.Vector3(), life: 0 };
  });

  function placeMarker() {
    marker.visible = Boolean(selected);
    if (!selected) return;
    marker.position.set(selected.x, (selected.height - selected.removed) * step + .025, selected.z);
    marker.material.opacity = .48 + selected.hits * .2;
  }

  const element = <T extends HTMLElement>(id:string) => document.getElementById(id) as T;
  const upgrade=element<HTMLButtonElement>('upgrade'), care=element<HTMLButtonElement>('care');
  const gift=element<HTMLButtonElement>('gift'), effects=element('effects');
  const nickname=element<HTMLInputElement>('nickname'), scarf=element<HTMLInputElement>('scarf');
  let shovelLevel=savedLevel('shovel'), happyUntil=0, goldenUntil=0, swings=0, combo=0, lastSwing=-Infinity;
  let elapsed=0, lastSecond=-1, present=false;
  const savedDuration=(value:unknown)=>typeof value==='number' && Number.isFinite(value) ? Math.max(0,Math.min(value,86400)) : 0;
  let powerUntil=savedDuration(shop.powerRemaining), recoveryUntil=savedDuration(shop.recoveryRemaining);
  const shovelPrices=[150,3600,16000];
  const pet=new THREE.Group();
  function fur(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    const mesh=box(color,x,y,z,w,h,d);
    pet.add(mesh);
    return mesh;
  }
  const species=element<HTMLInputElement>('species'), gear=element<HTMLInputElement>('gear');
  const coat=element<HTMLInputElement>('coat'), creator=element<HTMLDialogElement>('creator');
  const petForm=element<HTMLFormElement>('pet-form');
  const preview=new THREE.WebGLRenderer({canvas:element<HTMLCanvasElement>('portrait'),alpha:true,antialias:true});
  preview.setSize(280,180,false);
  const studio=new THREE.Scene(), lens=new THREE.OrthographicCamera(-1.85,1.85,1.19,-1.19,.1,20);
  lens.position.set(2.8,2,4);lens.lookAt(0,.85,0);
  studio.add(new THREE.HemisphereLight(0xfff5e1,0xb3cde2,2.5));
  const key=new THREE.DirectionalLight(0xffedce,2);key.position.set(2,4,2);studio.add(key);
  function shapePet(){
    pet.clear();
    const color=parseInt(coat.value.slice(1),16), trim=parseInt(scarf.value.slice(1),16);
    const hare=species.value==='hare', bear=species.value==='bear';
    fur(color,0,.41,0,bear?.88:.68,.68,.8);
    fur(color,0,.94,.17,bear?.92:.76,.64,.64);
    fur(0xffdbb2,0,.8,.54,.49,.26,.23);
    for(const x of [-.26,.26]){
      fur(color,x,hare?1.54:1.35,.1,bear?.29:.19,hare?.65:.27,.24);
      if(hare)fur(0xdfa49b,x,1.55,.235,.085,.47,.035);
      fur(0x292934,x*.86,1.02,.51,.085,.11,.07);
    }
    fur(0x33333f,0,.87,.67,.13,.095,.08);
    fur(hare?0xffece1:color,0,.47,-.52,.32,.35,bear||hare?.28:.65);
    if(gear.value==='scarf'){
      fur(trim,0,.66,.09,.79,.14,.72);fur(trim,.27,.47,.41,.19,.39,.12);
    }else if(gear.value==='hat'){
      fur(trim,0,1.35,.15,.92,.27,.68);
      for(const x of [-.41,.41])fur(trim,x,1.13,.13,.14,.36,.58);
      fur(0xdfc8a2,0,1.33,.51,.71,.18,.09);
    }
    const model=pet.clone();model.position.set(0,0,0);model.rotation.set(0,0,0);
    studio.add(model);preview.render(studio,lens);element<HTMLImageElement>("pet-mini").src=preview.domElement.toDataURL();studio.remove(model);
  }
  const fields=[nickname,species,coat,gear,scarf];
  let storedPet:Record<string,string>|undefined;
  try{storedPet=JSON.parse(localStorage.getItem('snow.pet.v1')||'null');}catch{}
  if(storedPet)for(const field of fields)if(storedPet[field.id])field.value=storedPet[field.id];
  shapePet();
  element('pet-name').textContent=nickname.value;
  type Choice = [string,string];
  const coats:Record<string,Choice[]> = {
    fox:[['#cc7948','Рыжий'],['#784938','Бурая лиса'],['#565768','Чернобурка'],['#ded9cc','Полярный']],
    hare:[['#eae6db','Беляк'],['#a69a8b','Русак'],['#707786','Дымчатый'],['#cfac87','Песочный']],
    bear:[['#82543b','Бурый'],['#d4ad6e','Медовый'],['#403b40','Угольный'],['#e8dfce','Белый']]
  };
  const remembered:Record<string,string> = {[species.value]:coat.value};
  function choices(id:string,options:Choice[],input:HTMLInputElement,palette=false){
    const row=element(id);
    row.replaceChildren();
    for(const [value,label] of options){
      const button=document.createElement('button');
      button.type='button';button.textContent=label;
      if(palette)button.style.setProperty('--chip',value);
      button.dataset.value=value;
      button.onclick=()=>{
        if(input===species){
          remembered[species.value]=coat.value;
          coat.value=remembered[value] || coats[value][0][0];
        }
        input.value=value;
        if(input===species)choices('coats',coats[value],coat,true);
        syncChoices();
        button.focus();
      };
      row.append(button);
    }
    row.dataset.field=input.id;
  }
  function syncChoices(){
    for(const row of petForm.querySelectorAll<HTMLElement>('[data-field]')){
      const value=element<HTMLInputElement>(row.dataset.field!).value;
      row.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value===value)));
    }
    element('gear-colors').hidden=gear.value==='none';
    shapePet();
  }
  choices('animals',[['fox','Лисёнок'],['hare','Заяц'],['bear','Медвежонок']],species);
  choices('outfits',[['scarf','Шарф'],['hat','Ушанка'],['none','Без аксессуара']],gear);
  choices('coats',coats[species.value] || coats.fox,coat,true);
  choices('trims',[['#c85b42','Рябина'],['#318772','Хвоя'],['#578dcd','Иней'],['#9d7199','Вереск']],scarf,true);
  syncChoices();
  petForm.oninput=syncChoices;
  petForm.onsubmit=e=>{
    e.preventDefault();nickname.value=nickname.value.trim()||'Иней';
    storedPet=Object.fromEntries(fields.map(f=>[f.id,f.value]));
    try{localStorage.setItem('snow.pet.v1',JSON.stringify(storedPet));}catch{}
    element('pet-name').textContent=nickname.value;creator.close();
  };
  creator.oncancel=e=>e.preventDefault();
  element('edit-pet').onclick=()=>creator.showModal();
  if(!storedPet)creator.showModal();
  scene.add(pet);
  let wander=columns.find(c=>c.x===-5 && c.z===4)!;
  pet.position.set(wander.x,(wander.height-wander.removed)*step,wander.z);
  let restUntil=4;
  const permanent={tea:0,nose:0,paws:0,palace:false,frost:false,figure:false};
  type Skill='tea'|'nose'|'paws';
  type Landmark='palace'|'frost'|'figure';
  try{
    const saved=JSON.parse(localStorage.getItem('snow.fair.v1')||'{}');
    for(const k of ['tea','nose','paws'] as const)if(Number.isInteger(saved[k])) permanent[k]=THREE.MathUtils.clamp(saved[k],0,3);
    for(const k of ['palace','frost','figure'] as const)permanent[k]=saved[k]===true;
  }catch{}
  function keep(){try{localStorage.setItem('snow.fair.v1',JSON.stringify(permanent));}catch{}}
  const training:Record<Skill,string>={tea:'Самовар',nose:'Чутьё',paws:'Запасливость'};
  const descriptions:Record<Skill,string>={tea:'+0,6 взмаха/с',nose:'на 8 взмахов меньше до подарка',paws:'+2 к запасу сил'};
  for(const k of ['tea','nose','paws'] as const){
    element(k).onclick=()=>{
      const level=permanent[k],price=[350,4000,18000][level];
      if(level>=3 || percent()<trainingGates[level] || currency<price)return;
      currency-=price;permanent[k]++;keep();refresh();
    };
  }
  const capacity=()=>8+permanent.paws*2+(permanent.palace?4:0);
  let energy=capacity(),giftProgress=Number(shop.giftProgress)||0,gifts=Number(shop.gifts)||0;
  let giftSeconds=Number(shop.giftSeconds)||0, lastProductive=-Infinity;
  let incomeRemainder=Number(shop.incomeRemainder)||0;
  present=gifts>0;gift.hidden=!present;
  function payout(base:number,manual:boolean){
    const town=10*levels[1]+(permanent.frost?10:0)+(aurora?15:0);
    const activity=manual?(elapsed<happyUntil?10:0)+Math.min(15,Math.floor(combo/5)*5)
      +(storm()?35:0)+(elapsed<goldenUntil?50:0):0;
    const cents=base*(100+town+activity)+incomeRemainder;
    incomeRemainder=cents%100;
    return Math.floor(cents/100);
  }
  upgrade.onclick=()=>{
    const price=shovelPrices[shovelLevel];
    if(price===undefined || currency<price || percent()<widthGates[shovelLevel])return;
    currency-=price;shovelLevel++;refresh();announce('Лопата стала шире');saveShop();
  };
  care.onclick=()=>{
    if(currency<8 || elapsed<happyUntil)return;
    currency-=8;happyUntil=elapsed+90;refresh();
  };
  let aurora=false, stormUntil=0;
  try{aurora=localStorage.getItem('snow.aurora.v1')==='1';}catch{}
  const auroraGroup = new THREE.Group();
  const auroraTexture = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'aurora-curtain.png');
  auroraTexture.colorSpace = THREE.SRGBColorSpace;
  const auroraUniforms = {
    map: { value: auroraTexture }, time: { value: 0 }, opacity: { value: .55 }
  };
  const auroraGeometry = new THREE.PlaneGeometry(95, 43, 90, 36);
  const auroraMaterial = new THREE.ShaderMaterial({
    uniforms: auroraUniforms, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 point;
      uniform float time;
      void main() {
        point = uv;
        vec3 p = position;
        float edge = sin(uv.x * 3.14159);
        p.x += sin(uv.y * 5.0 + time * .19 + uv.x * 4.0) * .48 * edge;
        p.y += sin(uv.x * 8.0 + time * .16) * 1.2 * edge;
        p.z += sin(uv.x * 10.0 - time * .17 + uv.y * 2.0) * 2.4 * edge;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      uniform float time;
      uniform float opacity;
      varying vec2 point;
      void main() {
        vec2 uv = point;
        float edge = sin(uv.x * 3.14159) * sin(uv.y * 3.14159);
        uv.x += sin(uv.y * 7.0 + time * .13 + uv.x * 5.0) * .012 * edge;
        uv.y += sin(uv.x * 10.0 - time * .11) * .014 * edge;
        vec4 tex = texture2D(map, uv);
        float shimmer = .88 + .12 * sin(point.x * 32.0 - time * .45)
          * sin(point.y * 4.0 + time * .15);
        gl_FragColor = vec4(tex.rgb * shimmer, tex.a * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const auroraVeil = new THREE.Mesh(auroraGeometry, auroraMaterial);
  auroraVeil.position.set(-8, 24, -45);
  auroraVeil.rotation.y = .35;
  auroraGroup.add(auroraVeil);

  // Several gently enlarged copies provide a diffuse halo around the textured veil.
  const auroraHaloMaterial = new THREE.ShaderMaterial({
    uniforms: auroraUniforms, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: auroraMaterial.vertexShader,
    fragmentShader: `
      uniform sampler2D map;
      uniform float opacity;
      varying vec2 point;
      void main() {
        vec2 d = vec2(.018, .035);
        vec4 glow = texture2D(map, point) * .2;
        glow += texture2D(map, point + vec2(d.x, 0.0)) * .12;
        glow += texture2D(map, point - vec2(d.x, 0.0)) * .12;
        glow += texture2D(map, point + vec2(0.0, d.y)) * .14;
        glow += texture2D(map, point - vec2(0.0, d.y)) * .14;
        glow += texture2D(map, point + d) * .07;
        glow += texture2D(map, point - d) * .07;
        glow += texture2D(map, point + vec2(d.x, -d.y)) * .07;
        glow += texture2D(map, point + vec2(-d.x, d.y)) * .07;
        gl_FragColor = vec4(glow.rgb * vec3(.65, 1.0, .85), glow.a * opacity * .24);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const auroraHalo = new THREE.Mesh(auroraGeometry, auroraHaloMaterial);
  auroraHalo.position.copy(auroraVeil.position);
  auroraHalo.rotation.copy(auroraVeil.rotation);
  auroraHalo.scale.set(1.12, 1.28, 1);
  auroraGroup.add(auroraHalo);
  const auroraLight = new THREE.PointLight(0x65e5bd, 52, 55, 2);
  auroraLight.position.set(0, 12, -25);
  auroraGroup.add(auroraLight);
  auroraGroup.visible = aurora;
  scene.add(auroraGroup);
  const wheel=element<HTMLDialogElement>('wheel'), reel=element('reel'), accept=element<HTMLButtonElement>('accept');
  const landmarkKeys:Landmark[]=['palace','frost','figure'];
  const prizeNames=['Снежинки','Вьюга','Золотая лопата','Северное сияние','Дворец Зимы','Дед Мороз','Ледяной олень','Морозная сила','Бодрящий чай'];
  const benefits=['+4 к запасу сил','+10% к добыче','+0,4 взмаха/с'];
  const prizeImages=['snow','storm','shovel','aurora'].map(id=>import.meta.env.BASE_URL+'prizes/'+id+'.png');
  const landmarks=landmarkKeys.map((key,index)=>{
    const g=new THREE.Group();
    function block(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
      g.add(box(color,x,y,z,w,h,d));
    }
    const ice=0x8ac5d7,white=0xe6f2ed,gold=0xffcc75;
    block(0xb7cada,0,.15,0,5.4,.3,3.8);
    if(key==='palace'){
      block(ice,0,1.8,0,3.7,3.3,2.5);
      for(const x of [-1.9,1.9])for(const z of [-1.15,1.15]){
        block(0xb8dce3,x,2.2,z,1.1,4,1.1);block(0x5794b0,x,4.36,z,1.35,.55,1.35);
        block(white,x,4.81,z,.82,.44,.82);block(gold,x,5.18,z,.25,.45,.25);
        block(gold,x,2.7,z+.57,.28,.68,.08);
      }
      block(0x52768b,0,.96,1.3,.9,1.54,.14);
      for(const x of [-1,0,1])block(gold,x,2.64,1.3,.45,.62,.12);
    }else if(key==='frost'){
      block(0x933c3a,0,1.65,0,1.8,2.65,1.2);block(white,0,.54,0,1.94,.28,1.34);
      block(0xe4b080,0,3.5,0,1.25,1.1,1.15);block(white,0,3.23,.57,1,.78,.25);
      block(0xbd4840,0,4.17,0,1.35,.6,1.25);block(white,0,3.94,0,1.46,.19,1.38);
      for(const x of [-.28,.28])block(0x373944,x,3.65,.59,.11,.12,.09);
      block(0xd8a75f,1.36,2,0,.12,3.8,.12);block(ice,1.36,4,0,.38,.48,.38);
      block(0xb44341,.96,2.45,0,.7,.58,.58);
    }else{
      block(ice,0,1.72,0,1.1,1,2);block(0xb2e4e8,0,2.42,.84,.7,1.14,.65);
      block(ice,0,3.06,1.07,.84,.67,.95);
      for(const x of [-.38,.38]){
        for(const z of [-.68,.68])block(ice,x,.83,z,.23,1.28,.23);
        block(gold,x,3.76,.78,.14,1.1,.16);block(gold,x*1.49,3.89,.78,.43,.15,.16);
        block(gold,x*1.9,4.11,.78,.12,.54,.16);
      }
    }
    const miniature=g.clone();miniature.scale.setScalar(.35);studio.add(miniature);
    preview.render(studio,lens);prizeImages.push(preview.domElement.toDataURL());studio.remove(miniature);
    g.position.set([-33,0,32][index],0,[16,-34,17][index]);g.visible=permanent[key];scene.add(g);
    return g;
  });
  function buffIcon(kind:'strength'|'recovery') {
    const icon=document.createElement('canvas');icon.width=160;icon.height=100;
    const ctx=icon.getContext('2d')!;
    if(kind==='strength'){
      ctx.save();ctx.translate(80,50);ctx.rotate(-Math.PI/4);
      ctx.fillStyle='#b77938';ctx.fillRect(-5,-38,10,53);
      ctx.fillStyle='#e5bd7c';ctx.fillRect(-10,-44,20,9);
      ctx.fillStyle='#a4ddf4';ctx.beginPath();ctx.moveTo(-21,12);ctx.lineTo(21,12);ctx.lineTo(18,32);ctx.lineTo(0,43);ctx.lineTo(-18,32);ctx.closePath();ctx.fill();
      ctx.strokeStyle='#efffff';ctx.lineWidth=3;ctx.stroke();ctx.restore();
      ctx.fillStyle='#f8e6a3';ctx.font='bold 21px sans-serif';ctx.fillText('×2',111,30);
    }else{
      ctx.fillStyle='#e6c28e';ctx.beginPath();ctx.roundRect(48,38,60,39,7);ctx.fill();
      ctx.strokeStyle='#e6c28e';ctx.lineWidth=7;ctx.beginPath();ctx.arc(110,54,12,-Math.PI/2,Math.PI/2);ctx.stroke();
      ctx.fillStyle='#a9573d';ctx.fillRect(48,44,60,7);
      ctx.strokeStyle='#b6edf1';ctx.lineWidth=3;
      for(const x of [62,77,92]){ctx.beginPath();ctx.moveTo(x,31);ctx.bezierCurveTo(x-8,23,x+8,18,x,9);ctx.stroke();}
    }
    return icon.toDataURL();
  }
  prizeImages.push(buffIcon('strength'),buffIcon('recovery'));
  shapePet();
  function drawPrize(){
    const eligible=[0,0,0,1,1,2,7,8,...(aurora?[]:[3])];
    landmarkKeys.forEach((key,index)=>{if(!permanent[key])eligible.push(4+index);});
    return eligible[Math.floor(Math.random()*eligible.length)];
  }
  let rolling=false;
  wheel.oncancel=e=>{if(rolling)e.preventDefault();};
  accept.onclick=()=>wheel.close();
  gift.onclick=async()=>{
    if(!present || rolling)return;
    gifts--;present=gifts>0;gift.hidden=!present;rolling=true;accept.disabled=true;
    const winner=drawPrize(), count=20, width=112;
    reel.replaceChildren();element('prize').textContent='Розыгрыш…';
    for(let i=0;i<count+2;i++){
      const tile=document.createElement('span');
      const prizeIndex=i===count?winner:drawPrize();
      const icon=document.createElement('img');
      icon.src=prizeImages[prizeIndex];
      icon.alt='';icon.width=96;icon.height=60;
      tile.append(icon,document.createTextNode(prizeNames[prizeIndex]));reel.append(tile);
    }
    wheel.showModal();
    const end='translateX(-'+count*width+'px)';
    reel.style.transform=end;
    const animation=reel.animate([{transform:'translateX(0)'},{transform:end}],{duration:reducedMotion.matches?100:2400,easing:'cubic-bezier(.12,.68,.17,1)'});
    await animation.finished;
    reel.children[count].classList.add("won");
    let result='';
    if(winner===7){
      powerUntil=Math.max(elapsed,powerUntil)+60;result='Морозная сила · двойная сила удара на 60 с';
    }else if(winner===8){
      recoveryUntil=Math.max(elapsed,recoveryUntil)+60;result='Бодрящий чай · восстановление сил вдвое быстрее на 60 с';
    }else if(winner>=4 && winner<=6){
      const index=winner-4;
      permanent[landmarkKeys[index]]=true;keep();landmarks[index].visible=true;
      cameraDestination.copy(landmarks[index].position);cameraDestination.y=2;
      result=prizeNames[winner]+' на ярмарке · '+benefits[index];
    }else if(winner===3){
      aurora=true;auroraGroup.visible=true;
      try{localStorage.setItem('snow.aurora.v1','1');}catch{}
      result='Северное сияние · навсегда +15% к добыче';
    }else if(winner===1){stormUntil=elapsed+25;result='Вьюга · +35% к ручной добыче на 25 с';}
    else if(winner===2){goldenUntil=elapsed+45;result='Золотая лопата · +50% к ручной добыче на 45 с';}
    else {const bonus=(30+Math.floor(Math.random()*51))*(1+shovelLevel);currency+=bonus;result='Получено '+bonus+' снежинок';}
    saveShop();rolling=false;accept.disabled=false;element('prize').textContent=result;refresh();
  };
  let hired=shop.helper === true,workTime=0;
  function saveShop() {
    try {
      localStorage.setItem('snow.shop.v1', JSON.stringify({
        powerRemaining:Math.max(0,powerUntil-elapsed),recoveryRemaining:Math.max(0,recoveryUntil-elapsed),parkOpened,giftProgress,giftSeconds,gifts,incomeRemainder,terrain:columns.map(c=>c.removed*64+c.hits),balance:currency,tier,force,rink:levels[0], buffet:levels[1], shovel:shovelLevel, helper:hired
      }));
    } catch { announce('Браузер не смог сохранить покупки ярмарки'); }
  }
  window.addEventListener('pagehide',saveShop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)saveShop();});
  element('tool-tier').onclick=()=>{
    if(tier>=3 || percent()<toolGates[tier] || currency<toolCosts[tier])return;
    currency-=toolCosts[tier];tier++;refresh();saveShop();
  };
  element('power').onclick=()=>{
    if(force>=powerCosts.length || percent()<powerGates[force] || currency<powerCosts[force])return;
    currency-=powerCosts[force];force++;refresh();saveShop();
  };
  const festival=createFestival(scene);
  const finale=element('finale'),finishFinale=element<HTMLButtonElement>('finish-finale');
  let celebrating=false, festivalTime=0, parkOpened=shop.parkOpened===true;
  const alreadyOpened=shop.parkOpened===true;
  function openPark(show: boolean){
    festival.park.visible=true;
    if(!show)return;
    celebrating=true;festivalTime=0;auto=false;
    finale.hidden=false;
    finale.classList.remove('show-message');
  }
  finishFinale.onclick=()=>{
    celebrating=false;parkOpened=true;finale.hidden=true;saveShop();
    cameraDestination.set(0,2,0);
  };

  const helperButton=element<HTMLButtonElement>('helper');
  const worker=new THREE.Group();
  for(const [y,size,color] of [[.47,.9,0xe7f3ff],[1.15,.58,0xf6faff],[1.52,.66,0x285048],[1.73,.43,0x285048]]){
    worker.add(box(color,0,y,0,size,size*.83,size));
  }
  worker.add(box(0xe38a41,0,1.16,.36,.12,.11,.25));
  worker.visible=hired;scene.add(worker);
  let workColumn=nextColumn(columns,{x:-6,z:5,height:0,removed:0,hits:0});
  helperButton.onclick=()=>{
    if(hired || currency<110)return;
    currency-=110;hired=true;worker.visible=true;workTime=elapsed;saveShop();refresh();
  };
  function work(){
    if(!workColumn)workColumn=selected;
    if(!workColumn)return;
    if(layerAt(workColumn.removed).tool>tier){
      workColumn=nextColumn(columns.filter(c=>layerAt(c.removed).tool<=tier),workColumn);
      if(!workColumn){workColumn=selected;return;}
    }
    const c=workColumn, depth=c.removed;
    worker.position.set(c.x,(c.height-depth)*step,c.z);
    if(c.height>depth){
      const income=dig(c,tier,baseDamage());
      if(income){
        cleared++;
        matrix.makeScale(0,0,0);matrix.setPosition(c.x,-100,c.z);
        snow.setMatrixAt(topInstances.get(c)!+depth,matrix);snow.instanceMatrix.needsUpdate=true;
        currency+=payout(income,false);
      }
    }
    if(cleared===totalBlocks && !festival.park.visible)openPark(true);
    if(c.removed===c.height){
      workColumn=nextColumn(columns,c);
      if(selected===c)selected=workColumn;
    }
    refresh();
  }
  const storm=()=>elapsed%110>=90 || elapsed<stormUntil;
  const prices=[80,2300,14000];
  const buyButtons=Array.from(document.querySelectorAll<HTMLButtonElement>('.build'));
  buyButtons.forEach((button,i)=>button.addEventListener('click',()=>{
    const price=prices[levels[i]];
    if(price===undefined || currency<price || percent()<buildingGates[levels[i]])return;
    currency-=price;levels[i]++;
    buildSite(i);
    cameraDestination.copy(sites[i]); cameraDestination.y=1.8;
    announce(names[i]+' · уровень '+levels[i]);saveShop();refresh();
  }));
  function refresh() {
    const pct=percent();
    element('stage').textContent=(pct<4?'Ранняя игра · снежная целина':pct<38?'Средняя игра · ледовые раскопки':'Поздняя игра · недра ледника')+' · '+pct.toFixed(1)+'% расчищено';
    const toolBtn=element<HTMLButtonElement>('tool-tier'), powerBtn=element<HTMLButtonElement>('power');
    toolBtn.textContent=tier===3?tools[tier]+' · максимум':tools[tier]+' → '+tools[tier+1]+' · '+toolCosts[tier]+' ❄'+gateText(toolGates[tier]);
    toolBtn.disabled=tier===3 || currency<toolCosts[tier] || pct<toolGates[tier];
    powerBtn.textContent='Заточка · сила '+baseDamage()+(force===powerCosts.length?' · максимум':' → '+(baseDamage()+1)+' · '+powerCosts[force]+' ❄'+gateText(powerGates[force]));
    powerBtn.disabled=force===powerCosts.length || currency<powerCosts[force] || pct<powerGates[force];
    for(const k of ['tea','nose','paws'] as const){
      const button=element<HTMLButtonElement>(k), level=permanent[k],price=[350,4000,18000][level];
      button.textContent=training[k]+' '+level+'/3 · '+descriptions[k]+(level<3?' · '+price+' ❄':'');
      button.textContent+=gateText(trainingGates[level]);
      button.disabled=level===3 || currency<price || pct<trainingGates[level];
    }
    element('energy').textContent='Силы '+Math.floor(energy)+' / '+capacity();
    buyButtons.forEach((button,i)=>{
      const level=levels[i],price=prices[level];
      button.disabled=price===undefined || currency<price || pct<buildingGates[level];
      button.textContent=names[i]+' · '+level+'/3'+(price===undefined?' · максимум':' → '+price+' ❄')+gateText(buildingGates[level]);
    });
    helperButton.disabled=hired || currency<110; helperButton.textContent=hired?"Снеговик работает":"Нанять снеговика · 110 ❄";
    const price=shovelPrices[shovelLevel];
    upgrade.disabled=price===undefined || currency<price || pct<widthGates[shovelLevel];
    upgrade.textContent=price===undefined?'Лопата 5×5 · максимум':'Лопата '+(3+shovelLevel)+'×'+(3+shovelLevel)+' · '+price+' ❄';
    upgrade.textContent+=gateText(widthGates[shovelLevel]);
    care.disabled=currency<8 || elapsed<happyUntil;
    element('mood').textContent=elapsed<happyUntil?'Доволен · +10% к добыче · '+Math.ceil(happyUntil-elapsed)+' с':(nickname.value || 'Спутник')+' ждёт угощение';
    effects.textContent=[elapsed<powerUntil?'Сила ×2 · '+Math.ceil(powerUntil-elapsed)+' с':'',elapsed<recoveryUntil?'Восстановление ×2 · '+Math.ceil(recoveryUntil-elapsed)+' с':'',aurora?'Сияние +15%':'',storm()?'Вьюга +35% · '+Math.ceil(Math.max(elapsed%110>=90?110-elapsed%110:0,stormUntil-elapsed))+' с':'',elapsed<goldenUntil?'Золото +50%':'',combo>=5?'Серия '+combo+' · +'+Math.min(15,Math.floor(combo/5)*5)+'%':''].filter(Boolean).join(' · ');
    balance.textContent = currency.toLocaleString('ru-RU');
    const layer = selected && layerAt(selected.removed);
    const hitsLeft = layer && selected ? Math.ceil((layer.strength - selected.hits)/damage()) : 0;
    layerName.textContent = layer
      ? layer.tool>tier ? layer.name+" · нужен "+tools[layer.tool] : layer.name + (layer.strength > 1 ? ' · ' + hitsLeft + (hitsLeft === 1 ? ' удар' : ' удара') : '')
      : 'Сугроб раскопан';
    swatch.style.backgroundColor = layer?.color ?? '#b5c8d2';
    const remaining = depthToIce - deepest;
    depthLabel.textContent = remaining > 0 ? 'До льда: ' + remaining + (remaining === 1 ? ' блок' : ' блока') : 'Лёд найден';
    progress.value = deepest;
    digButton.disabled = !selected || energy<1;
    placeMarker();
  }

  function hit(column: Column | undefined) {
    if (!column) return;
    selected = column;
    const depth = column.removed;
    const layer = layerAt(depth);
    const y = (column.height - depth) * step;
    strikeAt = performance.now();
    strikePoint.set(column.x, y, column.z);
    const baseReward = dig(column,tier,damage());
    if(baseReward)cleared++;
    const reward = baseReward ? payout(baseReward,true) : 0;


    if (!reducedMotion.matches) {
      let remaining = reward ? 8 : 3;
      for (const particle of debris) {
        if (particle.life > 0) continue;
        if (remaining-- <= 0) break;
        particle.life = .36 + Math.random() * .25;
        particle.mesh.visible = true;
        particle.mesh.material.color.set(layer.color);
        particle.mesh.position.set(column.x, y, column.z);
        particle.mesh.scale.setScalar(.095 + Math.random() * .14);
        particle.velocity.set((Math.random() - .5) * 5, 2 + Math.random() * 3, (Math.random() - .5) * 5);
      }
    }

    if (reward) {
      const index = topInstances.get(column)! + depth;
      matrix.makeScale(0, 0, 0);
      matrix.setPosition(column.x, -100, column.z);
      snow.setMatrixAt(index, matrix);
      snow.instanceMatrix.needsUpdate = true;
      currency += reward;
      if (column.height > depthToIce && column.removed > deepest && deepest < depthToIce) {
        deepest = Math.min(depthToIce, column.removed);
        if (deepest === depthToIce) announce('Ты добрался до льда!');
      }

      if (column.removed === column.height) {
        selected = nextColumn(columns, column);
        if (!selected && cleared===totalBlocks) openPark(true);
      }
    }
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const canvas=renderer.domElement;
  let auto=false, over=false, lastDig=0, dragging=false;
  let press: {x:number,y:number,fx:number,fz:number}|undefined;
  const bounds = new THREE.Box3();
  const intersection = new THREE.Vector3();
  function aim(e:PointerEvent){
    const rect=canvas.getBoundingClientRect();
    pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
    ray.setFromCamera(pointer,camera);
    let nearest: Column | undefined;
    let distance = Infinity;
    for (const column of columns) {
      if (column.removed === column.height) continue;
      bounds.min.set(column.x-.5, 0, column.z-.5);
      bounds.max.set(column.x+.5, (column.height-column.removed)*step, column.z+.5);
      if (!ray.ray.intersectBox(bounds, intersection)) continue;
      const d = intersection.distanceToSquared(ray.ray.origin);
      if (d < distance) { distance = d; nearest = column; }
    }
    over = Boolean(nearest);
    if (nearest && nearest !== selected) { selected = nearest; refresh(); }
  }
  const grid=new Map(columns.map(c=>[c.x+','+c.z,c]));
  function excavate(width=2+shovelLevel){
    if(!selected || energy<1)return;
    const center=selected;
    if(layerAt(center.removed).tool>tier){announce('Для этого слоя нужен '+tools[layerAt(center.removed).tool]+'. Продолжай на соседнем участке.');return;}
    energy--;
    const previous=currency, icy=center.removed>=depthToIce;
    combo=elapsed-lastSwing<1.4 ? Math.min(20,combo+1) : 1;
    lastSwing=elapsed;swings++;


    const strikeHeight = center.height - center.removed;
    for(let dx=0;dx<width;dx++)for(let dz=0;dz<width;dz++){
      if(!dx&&!dz)continue;
      const neighbor=grid.get((center.x+dx)+','+(center.z+dz));
      if (!neighbor || layerAt(neighbor.removed).tool>tier) continue;
      const surfaceHeight = neighbor.height - neighbor.removed;
      if (surfaceHeight > 0 && Math.abs(surfaceHeight - strikeHeight) <= 1) hit(neighbor);
    }
    hit(center);
    const reward=currency-previous;
    if(reward>0){
      giftProgress++;
      giftSeconds+=Math.min(2,elapsed-lastProductive);
      lastProductive=elapsed;
      if(giftProgress>=75-permanent.nose*8 && giftSeconds>=45){
        giftProgress=0;giftSeconds=0;gifts++;present=true;gift.hidden=false;
      }
    }
    playHit(reward>0,icy);
    if(reward){      const point = strikePoint.clone().project(camera);
      const label = document.createElement('span');
      label.className = 'reward';
      label.textContent = '+' + reward + ' ❄';
      label.style.left = (point.x + 1) * 50 + '%';
      label.style.top = (1 - point.y) * 50 + '%';
      rewards.append(label);
      label.addEventListener('animationend', () => label.remove(), { once: true });

    }

    refresh();
    if(center!==selected)over=false;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(celebrating || e.button!==0 || !e.isPrimary)return;
    cameraDestination.copy(focus);
    press={x:e.clientX,y:e.clientY,fx:focus.x,fz:focus.z};
    dragging=false;canvas.setPointerCapture(e.pointerId);aim(e);
  });
  canvas.addEventListener('pointermove',e=>{
    if(press){
      const dx=e.clientX-press.x,dy=e.clientY-press.y;
      if(Math.hypot(dx,dy)>4)dragging=true;
      if(dragging){
        const units = (camera.right-camera.left)/canvas.clientWidth;
        const offset = new THREE.Vector3(29,25,34);
        const horizontal = Math.hypot(offset.x,offset.z);
        const rightX = offset.z/horizontal, rightZ = -offset.x/horizontal;
        const verticalScale = offset.length()/offset.y;
        focus.x = THREE.MathUtils.clamp(press.fx-units*(dx*rightX-dy*rightZ*verticalScale),-72,72);
        focus.z = THREE.MathUtils.clamp(press.fz-units*(dx*rightZ+dy*rightX*verticalScale),-72,72);
        cameraDestination.copy(focus);
        positionCamera();over=false;return;
      }
    }
    aim(e);
  });
  canvas.addEventListener('pointerup',e=>{
    if(press && !dragging){aim(e);if(over)excavate();}
    press=undefined;dragging=false;
  });
  canvas.addEventListener('pointercancel',()=>{press=undefined;over=false;});
  canvas.addEventListener('pointerleave',()=>{over=false;});
  digButton.addEventListener('click',()=>excavate());
  const autoButton=document.querySelector<HTMLButtonElement>('#auto')!;
  function toggleAuto(){
    auto=!auto;autoButton.textContent=auto?'Авто: вкл':'Авто: выкл';
    autoButton.setAttribute('aria-pressed',String(auto));
  }
  autoButton.addEventListener('click',toggleAuto);
  window.addEventListener('keydown',e=>{
    if(e.code==='Space' && !celebrating && !creator.open && !wheel.open && !(e.target instanceof HTMLInputElement)){e.preventDefault();if(!e.repeat)toggleAuto();}
  });
  sound.addEventListener('click', () => {
    muted = !muted;
    if (muted) music.pause(); else startMusic();
    sound.textContent = muted ? 'Звук выкл.' : 'Звук вкл.';
    sound.setAttribute('aria-pressed', String(!muted));
  });

  function positionCamera(){
    camera.position.copy(focus).add(new THREE.Vector3(29, 25, 34));
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = surface;
    const aspect = width / height;
    const viewHeight = Math.max(44, 54 / aspect);
    camera.left = -viewHeight * aspect / 2;
    camera.right = -camera.left;
    camera.top = viewHeight / 2;
    camera.bottom = -camera.top;
    positionCamera();
    renderer.setSize(width, height, false);
  }
  new ResizeObserver(resize).observe(surface);
  resize();
  if(cleared===totalBlocks)openPark(!alreadyOpened);
  levels.forEach((level,index)=>{if(level>0)buildSite(index);});
  refresh();

  let previousFrame = performance.now();
  renderer.setAnimationLoop((time) => {
    const delta = Math.min(.05, (time - previousFrame) / 1000);
    previousFrame = time;
    const oldEnergy=Math.floor(energy);
    energy=Math.min(capacity(),energy+delta*(1+permanent.tea*.6+Number(permanent.figure)*.4)*(elapsed<recoveryUntil?2:1));
    if(Math.floor(energy)!==oldEnergy)refresh();
    elapsed+=delta;
    if(!reducedMotion.matches && fairSkaters.length){
      const width=5+levels[0]*2, depth=2.5+levels[0]*1.35;
      fairSkaters.forEach((skater,i)=>{
        const angle=elapsed*.28+i*Math.PI*2/fairSkaters.length;
        skater.position.x=Math.cos(angle)*(width/2-.75);
        skater.position.z=Math.sin(angle)*(depth/2-.55);
        skater.rotation.y=-angle;
      });
    }
    if(festival.park.visible){
      festivalTime+=delta;
      if(celebrating){
        const target=festivalTime<5?new THREE.Vector3(0,3,0):festivalTime<10?new THREE.Vector3(-10,2,-3):festivalTime<15?new THREE.Vector3(0,2,8):new THREE.Vector3(0,4,0);
        cameraDestination.copy(target);
        if(festivalTime>20)finale.classList.add('show-message');
      }
      festival.update(festivalTime,delta,reducedMotion.matches);
    }
    auroraUniforms.time.value = reducedMotion.matches ? 0 : elapsed;
    if(hired && elapsed>=workTime){workTime=elapsed+1.1;work();}
    if(elapsed-lastSwing>1.4)combo=0;
    if(lastSecond!==Math.floor(elapsed)){
      lastSecond=Math.floor(elapsed);refresh();
    }
    const daylight=(1+Math.cos(elapsed*Math.PI/100))/2;
    sky.intensity=.76+daylight*1.58;
    moon.intensity=.8+daylight*1.45;
    auroraUniforms.opacity.value=.40+(1-daylight)*.24;
    auroraLight.intensity=38+(1-daylight)*30;
    moon.color.setHSL(.09+(.62-.09)*(1-daylight),.19,.84);
    const dx=wander.x-pet.position.x,dz=wander.z-pet.position.z;
    const distance=Math.hypot(dx,dz), stride=Math.min(distance,delta*.8);
    if(distance>.01){
      pet.position.x+=dx/distance*stride;pet.position.z+=dz/distance*stride;
      pet.rotation.y=Math.atan2(dx,dz);restUntil=elapsed+1.6;
    }else if(elapsed>=restUntil){
      const moves=[[1,0],[-1,0],[0,1],[0,-1]].map(([x,z])=>grid.get((wander.x+x)+','+(wander.z+z)))
        .filter((c):c is Column=>!!c && c.height>c.removed && Math.abs(c.height-c.removed-wander.height+wander.removed)<=1);
      if(moves.length)wander=moves[Math.floor(Math.random()*moves.length)];
      restUntil=elapsed+2;
    }
    const under=grid.get(Math.round(pet.position.x)+','+Math.round(pet.position.z)) || wander;
    pet.position.y=THREE.MathUtils.lerp(pet.position.y,(under.height-under.removed)*step,1-Math.exp(-9*delta));
    if (focus.distanceToSquared(cameraDestination)>0.000001) {
      focus.lerp(cameraDestination,reducedMotion.matches ? 1 : 1-Math.exp(-6*delta));
      positionCamera();
    }
    if(auto && !celebrating && !creator.open && !wheel.open && over && !press && time-lastDig>=340-levels[0]*55){ lastDig=time; excavate(); }
    if (!reducedMotion.matches) {
      for (let i = 0; i < flakes.length; i += 3) {
        flakes[i] += delta * (storm()?5.8:.68);
        flakes[i + 1] -= delta * (1 + (i % 17) * .08);
        if (flakes[i] > 26.5) flakes[i] = -26.5;
        if (flakes[i + 1] < .1) flakes[i + 1] = 19;
      }
      flakePositions.needsUpdate = true;
      for (const particle of debris) {
        if (particle.life <= 0) continue;
        particle.life -= delta;
        particle.mesh.visible = particle.life > 0;
        particle.velocity.y -= 12 * delta;
        particle.mesh.position.addScaledVector(particle.velocity, delta);
        particle.mesh.rotation.x += delta * 8;
      }
    }
    const strike = (time - strikeAt) / 240;
    const swing = reducedMotion.matches ? 0 : Math.max(0, 1 - strike);
    shovel.visible = Boolean(selected) || swing > 0;
    shovel.position.copy(swing > 0 && !auto ? strikePoint : marker.position);
    shovel.position.add(new THREE.Vector3(.46, .06 + swing * .55, .43));
    shovel.rotation.z = -.58 - swing * 1.15;
    shovel.rotation.y = -.3;
    renderer.render(scene, camera);
  });
}

try {
  start();
} catch (error) {
  console.error(error);
  digButton.disabled = true;
  message.textContent = 'Не удалось запустить 3D. Проверь, включено ли аппаратное ускорение в браузере.';
}
