
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const canvas = document.querySelector('#game');
const loading = document.querySelector('#loading');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8295a9);
scene.fog = new THREE.Fog(0x8295a9, 35, 180);

const camera = new THREE.PerspectiveCamera(
  65, window.innerWidth / window.innerHeight, 0.1, 500
);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

scene.add(new THREE.HemisphereLight(0xc5dcff, 0x38402e, 2));

const sun = new THREE.DirectionalLight(0xffedcf, 3);
sun.position.set(35, 60, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);

// Ground
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(500, 500),
  new THREE.MeshStandardMaterial({ color: 0x53634d, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Road
const road = new THREE.Mesh(
  new THREE.PlaneGeometry(18, 300),
  new THREE.MeshStandardMaterial({ color: 0x292d33, roughness: 0.9 })
);
road.rotation.x = -Math.PI / 2;
road.position.y = 0.025;
scene.add(road);

// Road markings
for (let z = -140; z < 150; z += 12) {
  const mark = new THREE.Mesh(
    new THREE.PlaneGeometry(0.25, 5),
    new THREE.MeshBasicMaterial({ color: 0xe8e8df })
  );
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(0, 0.04, z);
  scene.add(mark);
}

// Player
const player = new THREE.Group();
scene.add(player);

let character = null;
let mixer = null;
let activeAction = null;
const actions = {};

const loader = new FBXLoader();

function playAnimation(name) {
  if (!mixer) return;

  const key = Object.keys(actions).find(k =>
    k.toLowerCase().includes(name.toLowerCase())
  );

  if (!key || activeAction === actions[key]) return;

  const next = actions[key];
  next.reset();
  next.fadeIn(0.2);
  if (activeAction) activeAction.fadeOut(0.2);
  next.play();
  activeAction = next;
}

function loadCharacter() {
  loading.querySelector('p').textContent = 'Loading Aya...';

  loader.load(
    './assets/characters/Eve%20By%20J.Gonzales.fbx',

    (fbx) => {
      character = fbx;

      character.traverse((object) => {
        if (object.isMesh) {
          object.castShadow = true;
          object.receiveShadow = true;
          if (object.material) object.material.needsUpdate = true;
        }
      });

      const bounds = new THREE.Box3().setFromObject(character);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());

      const scale = 1.8 / Math.max(size.y, 0.001);
      character.scale.setScalar(scale);
      character.position.set(
        -center.x * scale,
        -bounds.min.y * scale,
        -center.z * scale
      );

      player.add(character);

      mixer = new THREE.AnimationMixer(character);

      fbx.animations.forEach((clip) => {
        actions[clip.name.toLowerCase()] = mixer.clipAction(clip);
      });

      const first = Object.keys(actions)[0];
      if (first) playAnimation(first);

      loading.querySelector('p').textContent =
        'Aya is ready! Use WASD or arrow keys.';
      setTimeout(() => loading.style.display = 'none', 1200);
    },

    undefined,

    (error) => {
      console.error(error);
      loading.querySelector('p').textContent =
        'Could not load Aya. Check the FBX file.';
    }
  );
}

// Keyboard
const keys = {};

window.addEventListener('keydown', (event) => {
  keys[event.key.toLowerCase()] = true;
});

window.addEventListener('keyup', (event) => {
  keys[event.key.toLowerCase()] = false;
});

// Camera controls
let cameraAngle = 0;
let cameraDistance = 6;
let dragging = false;
let lastX = 0;

canvas.addEventListener('pointerdown', (event) => {
  dragging = true;
  lastX = event.clientX;
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointerup', () => dragging = false);
canvas.addEventListener('pointercancel', () => dragging = false);

canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  cameraAngle -= (event.clientX - lastX) * 0.006;
  lastX = event.clientX;
});

canvas.addEventListener('wheel', (event) => {
  cameraDistance = THREE.MathUtils.clamp(
    cameraDistance + event.deltaY * 0.008, 3, 12
  );
});

// Movement
const clock = new THREE.Clock();
const direction = new THREE.Vector3();

function updatePlayer(delta) {
  direction.set(0, 0, 0);

  if (keys.w || keys.arrowup) direction.z -= 1;
  if (keys.s || keys.arrowdown) direction.z += 1;
  if (keys.a || keys.arrowleft) direction.x -= 1;
  if (keys.d || keys.arrowright) direction.x += 1;

  const moving = direction.lengthSq() > 0;

  if (moving) {
    direction.normalize();
    direction.applyAxisAngle(new THREE.Vector3(0, 1, 0), cameraAngle);
    player.position.addScaledVector(direction, 5 * delta);
    player.rotation.y = Math.atan2(direction.x, direction.z);
    playAnimation('walk');
  } else {
    playAnimation('idle');
  }

  if (mixer) mixer.update(delta);
}

const cameraTarget = new THREE.Vector3();

function updateCamera() {
  const offset = new THREE.Vector3(
    Math.sin(cameraAngle) * cameraDistance,
    3,
    Math.cos(cameraAngle) * cameraDistance
  );

  camera.position.copy(player.position).add(offset);
  cameraTarget.copy(player.position);
  cameraTarget.y += 1.5;
  camera.lookAt(cameraTarget);
}

// Day and night
let dayTime = 0;

function updateEnvironment(delta) {
  dayTime += delta * 0.015;
  const daylight = (Math.sin(dayTime) + 1) / 2;

  sun.intensity = 0.3 + daylight * 2.7;

  scene.background.setRGB(
    0.025 + daylight * 0.48,
    0.04 + daylight * 0.55,
    0.10 + daylight * 0.62
  );
}

// Main loop
function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.05);

  updatePlayer(delta);
  updateCamera();
  updateEnvironment(delta);

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

camera.position.set(0, 4, 7);
camera.lookAt(0, 1, 0);

loadCharacter();
animate();
