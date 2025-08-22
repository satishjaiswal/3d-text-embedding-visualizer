let scene, camera, renderer, controls;
let raycaster, mouse, tooltip;
let currentDS = null;

const api = (p, o={}) => fetch(p, {headers:{}, ...o}).then(r => {
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json().catch(()=> ({}));
});

async function refreshDatasets(){
  const list = await api('/api/datasets');
  const wrap = document.getElementById('datasets');
  wrap.innerHTML = '';
  list.forEach(ds => {
    const b = document.createElement('button');
    b.className = 'ds-btn' + (currentDS === ds.id ? ' selected' : '');
    b.textContent = ds.name;
    b.onclick = () => {
      currentDS = ds.id;
      refreshDatasets();
    };
    wrap.appendChild(b);
  });
}

async function createDataset(e){
  e.preventDefault();
  const name = document.getElementById('ds-name').value.trim();
  if (!name) return;
  await api('/api/datasets', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({name})
  });
  document.getElementById('ds-name').value = '';
  await refreshDatasets();
}

async function deleteSelectedDataset(){
  if (!currentDS) return alert('Select a dataset first.');
  if (!confirm('Delete selected dataset?')) return;
  await api(`/api/datasets/${currentDS}`, {method:'DELETE'});
  currentDS = null;
  await refreshDatasets();
}

/* ---------- 3D demo scene (unchanged) ---------- */
function initThree(){
  const root = document.getElementById('three-root');
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f17);

  camera = new THREE.PerspectiveCamera(60, root.clientWidth/root.clientHeight, 0.1, 10000);
  camera.position.set(0, 0, 180);

  renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setSize(root.clientWidth, root.clientHeight);
  root.appendChild(renderer.domElement);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 20;
  controls.maxDistance = 2000;

  const ambient = new THREE.AmbientLight(0xffffff, 0.8);
  scene.add(ambient);

  const geo = new THREE.TorusKnotGeometry(20, 6, 200, 32);
  const mat = new THREE.MeshStandardMaterial({metalness: 0.3, roughness: 0.2, color: 0x7aa2f7});
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'demo-mesh';
  scene.add(mesh);

  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();
  tooltip = document.getElementById('tooltip');

  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('mousemove', onHover);

  window.addEventListener('keydown', (e) => {
    if (e.key === '+') camera.position.multiplyScalar(0.9);
    if (e.key === '-') camera.position.multiplyScalar(1.1);
  });

  animate();
}

function onResize(){
  const root = document.getElementById('three-root');
  camera.aspect = root.clientWidth / root.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(root.clientWidth, root.clientHeight);
}

function onHover(e){
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = - ((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  const obj = scene.getObjectByName('demo-mesh');
  if (!obj) { tooltip.style.display = 'none'; return; }
  const inter = raycaster.intersectObject(obj);
  if (inter.length > 0){
    tooltip.style.display = 'block';
    tooltip.style.left = (e.clientX + 12) + 'px';
    tooltip.style.top = (e.clientY + 12) + 'px';
    tooltip.innerText = currentDS ? `Selected Dataset: ${currentDS}` : 'Select or create a dataset.';
  } else {
    tooltip.style.display = 'none';
  }
}

function animate(){
  requestAnimationFrame(animate);
  const obj = scene.getObjectByName('demo-mesh');
  if (obj){
    obj.rotation.x += 0.005;
    obj.rotation.y += 0.007;
  }
  controls.update();
  renderer.render(scene, camera);
}

/* ---------- UI bindings ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  const panel = document.getElementById('left-panel');
  document.getElementById('btn-panel').addEventListener('click', () => panel.classList.toggle('open'));
  document.getElementById('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  });
  document.getElementById('new-ds-form').addEventListener('submit', createDataset);
  document.getElementById('btn-delete-ds').addEventListener('click', deleteSelectedDataset);

  initThree();
  await refreshDatasets();
});
