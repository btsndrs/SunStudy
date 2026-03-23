import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';

export function createScene(canvas) {
  // Renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Scene
  const scene = new THREE.Scene();

  // Camera
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000);
  camera.position.set(35, 22, 35);
  camera.lookAt(0, 0, 0);

  // Controls
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minDistance = 2;
  controls.maxDistance = 500;

  // Sky
  const sky = new Sky();
  sky.scale.setScalar(1200);
  scene.add(sky);
  const skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 8;
  skyUniforms.rayleigh.value = 3;
  skyUniforms.mieCoefficient.value = 0.005;
  skyUniforms.mieDirectionalG.value = 0.8;

  // Sun light
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 300;
  sunLight.shadow.camera.left   = -50;
  sunLight.shadow.camera.right  =  50;
  sunLight.shadow.camera.top    =  50;
  sunLight.shadow.camera.bottom = -50;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.radius = 3;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Hemisphere (sky/ground) light for soft fill
  const hemiLight = new THREE.HemisphereLight(0x8ab4d4, 0x6b7a3e, 0.6);
  scene.add(hemiLight);

  // Ground
  const groundGeo = new THREE.PlaneGeometry(300, 300, 1, 1);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x7a7a68 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  // Grid
  const gridHelper = new THREE.GridHelper(120, 24, 0x3a3a3a, 0x2e2e2e);
  gridHelper.name = 'grid';
  scene.add(gridHelper);

  // Compass rose
  const compass = createCompassRose();
  compass.name = 'compass';
  scene.add(compass);

  // Resize handler
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return { renderer, scene, camera, controls, sky, skyUniforms, sunLight, hemiLight, ground, gridHelper, compass };
}

function createCompassRose() {
  const group = new THREE.Group();
  group.position.y = 0.05;

  const dirs = [
    { label: 'N', pos: [0, 0, -18], color: '#ff5555' },
    { label: 'S', pos: [0, 0,  18], color: '#aaaaaa' },
    { label: 'E', pos: [ 18, 0, 0], color: '#aaaaaa' },
    { label: 'W', pos: [-18, 0, 0], color: '#aaaaaa' },
  ];

  dirs.forEach(({ label, pos, color }) => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.font = 'bold 72px sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(...pos);
    sprite.scale.set(4, 4, 1);
    group.add(sprite);
  });

  // Cross lines
  const lineMat = new THREE.LineBasicMaterial({ color: 0x444444 });
  [[[-14, 0, 0], [14, 0, 0]], [[0, 0, -14], [0, 0, 14]]].forEach(([a, b]) => {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
    group.add(new THREE.Line(geo, lineMat));
  });

  return group;
}
