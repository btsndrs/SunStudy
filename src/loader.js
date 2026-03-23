import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

const gltfLoader = new GLTFLoader();
const objLoader  = new OBJLoader();

export function loadModelFile(file, scene, sunLight, onDone) {
  const url = URL.createObjectURL(file);
  const ext = file.name.split('.').pop().toLowerCase();

  const onLoad = (object) => {
    // Fit to ~20 units
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const scale = 20 / maxDim;

    object.scale.setScalar(scale);
    // Center XZ, sit on ground
    object.position.set(
      -center.x * scale,
      -box.min.y * scale,
      -center.z * scale
    );

    object.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow    = true;
      node.receiveShadow = true;
      if (Array.isArray(node.material)) {
        node.material.forEach(m => { m.side = THREE.DoubleSide; });
      } else if (node.material) {
        node.material.side = THREE.DoubleSide;
      }
    });

    // Expand shadow frustum to cover model + surroundings
    const pad = Math.max(size.x, size.z) * scale + 20;
    sunLight.shadow.camera.left   = -pad;
    sunLight.shadow.camera.right  =  pad;
    sunLight.shadow.camera.top    =  pad;
    sunLight.shadow.camera.bottom = -pad;
    sunLight.shadow.camera.far    = 300;
    sunLight.shadow.camera.updateProjectionMatrix();

    URL.revokeObjectURL(url);
    onDone(object);
  };

  const onError = (err) => {
    console.error('Model load error:', err);
    URL.revokeObjectURL(url);
    onDone(null, err);
  };

  if (ext === 'glb' || ext === 'gltf') {
    gltfLoader.load(url, gltf => onLoad(gltf.scene), undefined, onError);
  } else if (ext === 'obj') {
    objLoader.load(url, obj => onLoad(obj), undefined, onError);
  } else {
    onError(new Error(`Unsupported format: .${ext}`));
  }
}
