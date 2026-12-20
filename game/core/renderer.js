import { PALETTE } from './theme.js';
// Without WebGL nothing can draw, so say so in the window rather than show a title screen that never starts.
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (error) {
  for (const screen of document.querySelectorAll('.screen, #hud')) screen.remove();
  document.body.insertAdjacentHTML('beforeend', '<div class="screen show"><div><h1>NO 3D</h1><p>This game needs WebGL, and the browser could not start it on this computer.</p><p class="dim"></p></div></div>');
  document.querySelector('.screen .dim').textContent = error.message;
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.background);
scene.fog = new THREE.Fog(PALETTE.background, 60, 140);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);

// Lit this way, a MeshStandardMaterial shows close to its PALETTE colour in dark and light themes alike.
const _light = PALETTE.mode === 'light';
scene.add(new THREE.HemisphereLight('#ffffff', PALETTE.background, _light ? 0.7 : 0.9));
const sun = new THREE.DirectionalLight('#ffffff', _light ? 1.2 : 1.5);
sun.position.set(6, 15, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 60 });
scene.add(sun);

// Aim the camera down at a width × depth area around target, tilted from the horizontal, and back it
// off until all four corners of the area are inside the window with a margin. Call it from resized().
function fitCamera(width, depth, { tilt = 0.9, target = [0, 0, 0], margin = 0.9 } = {}) {
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => new THREE.Vector3(target[0] + x * width / 2, target[1], target[2] + z * depth / 2));
  const place = distance => {
    camera.position.set(target[0], target[1] + distance * Math.sin(tilt), target[2] + distance * Math.cos(tilt));
    camera.lookAt(...target);
    camera.updateMatrixWorld();
  };
  const fits = () => corners.every(corner => {
    if (corner.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) return false;   // behind the camera
    const p = corner.clone().project(camera);
    return Math.abs(p.x) <= margin && Math.abs(p.y) <= margin;
  });
  let near = 0.5, far = 1000;
  for (let i = 0; i < 40; i++) {
    const distance = (near + far) / 2;
    place(distance);
    if (fits()) far = distance; else near = distance;
  }
  place(far);
}

export { renderer, scene, camera, fitCamera, sun };
