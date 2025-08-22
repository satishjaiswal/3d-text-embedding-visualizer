let scene, camera, renderer, controls;
let raycaster, mouse, tooltip;
let currentDS = null;
let nodes = [];
let points, pointGeo, pointMat, positions, colors, baseColors;
let pidToIndex = new Map();
let lastMatches = [];
let colorMode = 'vibrant';
let clusterAssign = new Map(); // pid -> cluster
let hoverRAF = false;

const api = (p, o={}) => fetch(p, {headers:{}, ...o}).then(r => {
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json().catch(()=> ({}));
});

/* ---------- Toasts ---------- */
let toastTimer = null;
function showToast(msg, ms=2000){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>{ t.style.display='none'; }, ms);
}

/* ---------- Dataset UI ---------- */
async function refreshDatasets(){
  const list = await api('/api/datasets');
  const wrap = document.getElementById('datasets');
  wrap.innerHTML = '';
  list.forEach(ds => {
    const b = document.createElement('button');
    b.className = 'ds-btn' + (currentDS === ds.id ? ' selected' : '');
    b.textContent = ds.name;
    b.onclick = async () => {
      currentDS = ds.id;
      refreshDatasets();
      await refreshStats();
      clusterAssign.clear();
      await tryLoadGraph();
      await refreshFiles();
    };
    wrap.appendChild(b);
  });
  if (currentDS) await refreshStats();
  if (currentDS) await refreshFiles();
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
  clearScene();
}

async function refreshStats(){
  if (!currentDS) return;
  const s = await api(`/api/datasets/${currentDS}/stats`);
  document.getElementById('chunk-count').innerText = s.chunks ?? 0;
}

/* ---------- Ingestion actions ---------- */
async function uploadPDF(){
  if (!currentDS) return alert('Select a dataset first.');
  const f = document.getElementById('pdf-file').files[0];
  if (!f) return alert('Choose a PDF file.');
  const fd = new FormData();
  fd.append('file', f);
  showToast('Uploading PDF…');
  await fetch(`/api/datasets/${currentDS}/upload_pdf`, {method:'POST', body: fd})
    .then(r => { if (!r.ok) throw new Error(`${r.status} ${r.statusText}`); return r.json(); })
    .then(()=>{})
    .catch(e => { throw e; });
  document.getElementById('pdf-file').value = '';
  await refreshStats();
  await refreshFiles();
  showToast('PDF processed and chunks added.');
}

async function addManualText(){
  if (!currentDS) return alert('Select a dataset first.');
  const text = document.getElementById('manual-text').value.trim();
  if (!text) return;
  showToast('Adding text…');
  await api(`/api/datasets/${currentDS}/add_text`, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({text})
  });
  document.getElementById('manual-text').value = '';
  await refreshStats();
  showToast('Text added as chunks.');
}

async function buildEmbeddings(){
  if (!currentDS) return alert('Select a dataset first.');
  const btn = document.getElementById('btn-build');
  btn.disabled = true; showToast('Building embeddings… this can take a bit.');
  try {
    const res = await api(`/api/datasets/${currentDS}/build`, {method:'POST'});
    await tryLoadGraph();
    showToast(`Built ${res.emb.embeddings} embeddings; indexed ${res.index.count}.`);
  } catch (e){
    alert(e);
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Artifacts & point removal ---------- */
async function clearArtifacts(){
  if (!currentDS) return alert('Select a dataset first.');
  if (!confirm('Clear embeddings/UMAP/FAISS/clusters for this dataset?')) return;
  await api(`/api/datasets/${currentDS}/artifacts`, {method:'DELETE'});
  clearScene();
  clusterAssign.clear();
  showToast('Artifacts cleared. Build again to visualize.');
}

async function removeMatches(){
  if (!currentDS) return alert('Select a dataset first.');
  if (!lastMatches.length) return alert('No matches to remove. Run a query first.');
  if (!confirm(`Remove ${lastMatches.length} matched points from dataset? This clears artifacts.`)) return;
  const res = await api(`/api/datasets/${currentDS}/points`, {
    method:'DELETE',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({pids: lastMatches})
  });
  await refreshStats();
  clearScene();
  clusterAssign.clear();
  lastMatches = [];
  showToast(`Removed ${res.removed} points; artifacts cleared. Rebuild to refresh graph.`);
}

/* ---------- Files UI ---------- */
async function refreshFiles(){
  if (!currentDS) { document.getElementById('files-list').innerHTML = ''; return; }
  const data = await api(`/api/datasets/${currentDS}/files`);
  const list = data.files || [];
  const wrap = document.getElementById('files-list');
  wrap.innerHTML = '';
  list.forEach(f => {
    const row = document.createElement('div');
    row.className = 'file-row';
    const meta = document.createElement('div');
    meta.innerHTML = `<strong>${f.filename}</strong><div class="fmeta">${f.pages} pages • ${(f.size_bytes/1024).toFixed(1)} KB</div>`;
    const a = document.createElement('a');
    a.href = `/api/datasets/${currentDS}/files/${encodeURIComponent(f.filename)}`;
    a.textContent = 'Download';
    a.setAttribute('target','_blank');
    const btnRe = document.createElement('button');
    btnRe.textContent = 'Re-ingest (purge)';
    btnRe.onclick = () => reingestFile(f.filename, true);
    const btnPurge = document.createElement('button');
    btnPurge.className = 'danger';
    btnPurge.textContent = 'Purge Chunks';
    btnPurge.onclick = () => purgeFileChunks(f.filename);
    row.appendChild(meta); row.appendChild(a); row.appendChild(btnRe); row.appendChild(btnPurge);
    wrap.appendChild(row);
  });
}

async function reingestFile(filename, purgeExisting=true){
  if (!currentDS) return;
  showToast(`Re-ingesting ${filename}…`);
  await api(`/api/datasets/${currentDS}/reingest_file`, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({filename, purge_existing: purgeExisting, max_chars: 600, overlap: 80})
  });
  await refreshStats();
  showToast('Re-ingest complete. Rebuild to update graph.');
}

async function purgeFileChunks(filename){
  if (!currentDS) return;
  if (!confirm(`Purge all chunks originating from ${filename}? This clears artifacts.`)) return;
  await api(`/api/datasets/${currentDS}/chunks_by_file?filename=${encodeURIComponent(filename)}`, {method:'DELETE'});
  await refreshStats();
  clearScene();
  showToast('Chunks purged. Rebuild if needed.');
}

/* ---------- Clustering ---------- */
function computeClusterPalette(k){
  const colors = [];
  for (let i=0;i<k;i++){
    const hue = Math.round((360 * i) / k);
    const c = new THREE.Color(`hsl(${hue}, 85%, 60%)`);
    colors.push(c);
  }
  return colors;
}
function renderClusterLegend(k, palette){
  const wrap = document.getElementById('cluster-legend');
  wrap.innerHTML = '';
  for (let i=0;i<k;i++){
    const chip = document.createElement('div');
    chip.className = 'chip';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const c = palette[i];
    const css = `rgb(${Math.round(c.r*255)}, ${Math.round(c.g*255)}, ${Math.round(c.b*255)})`;
    dot.style.background = css;
    const label = document.createElement('span');
    label.textContent = `Cluster ${i}`;
    chip.appendChild(dot); chip.appendChild(label);
    wrap.appendChild(chip);
  }
}

async function computeClusters(){
  if (!currentDS) return alert('Select a dataset first.');
  const k = parseInt(document.getElementById('cluster-k').value || '8', 10);
  showToast(`Computing clusters (k=${k})…`);
  const res = await api(`/api/datasets/${currentDS}/cluster`, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({k})
  });
  clusterAssign.clear();
  res.assignments.forEach(a => clusterAssign.set(a.pid, a.cluster));
  const palette = computeClusterPalette(res.k);
  renderClusterLegend(res.k, palette);
  if (colorMode === 'cluster') {
    colorByCluster(res.k, palette);
  }
  showToast(`Clusters ready (k=${res.k}).`);
}

function colorByCluster(k, palette){
  if (!points || !baseColors) return;
  
  points.children.forEach((mesh, i) => {
    const pid = mesh.userData.pid;
    const cid = clusterAssign.get(pid);
    let c = null;
    if (cid != null) {
      c = palette[cid % palette.length];
    } else {
      // fallback vibrant if no cluster assignment
      const {x,y,z} = nodes[i];
      const hue = (Math.abs(Math.sin(x+y+z))*360)|0;
      c = new THREE.Color(`hsl(${hue}, 90%, 60%)`);
    }
    
    // Update base colors array
    const baseIdx = i*3;
    baseColors[baseIdx+0] = c.r; 
    baseColors[baseIdx+1] = c.g; 
    baseColors[baseIdx+2] = c.b;
    
    // Update mesh material
    mesh.material.color.copy(c);
    mesh.material.emissive.copy(c).multiplyScalar(0.1);
    mesh.userData.baseColor = c.clone();
  });
}

function setColorMode(mode){
  colorMode = mode;
  if (!points || !nodes.length) return;
  resetColors(); // rebuild from base
  if (mode === 'cluster'){
    // try load clusters; if absent, prompt
    api(`/api/datasets/${currentDS}/clusters`).then(res => {
      clusterAssign.clear();
      res.assignments.forEach(a => clusterAssign.set(a.pid, a.cluster));
      const palette = computeClusterPalette(res.k);
      renderClusterLegend(res.k, palette);
      colorByCluster(res.k, palette);
    }).catch(()=> {
      showToast('No clusters yet. Choose k and Compute Clusters.');
    });
  } else {
    document.getElementById('cluster-legend').innerHTML = '';
  }
}

/* ---------- Graph/query ---------- */
async function tryLoadGraph(){
  if (!currentDS) return;
  try {
    const data = await api(`/api/datasets/${currentDS}/graph`);
    nodes = data.nodes || [];
    drawPoints(nodes);
    if (colorMode === 'cluster'){
      // best-effort recolor if clusters exist
      api(`/api/datasets/${currentDS}/clusters`).then(res => {
        clusterAssign.clear();
        res.assignments.forEach(a => clusterAssign.set(a.pid, a.cluster));
        const palette = computeClusterPalette(res.k);
        renderClusterLegend(res.k, palette);
        colorByCluster(res.k, palette);
      }).catch(()=>{ /* ignore */ });
    }
  } catch {
    clearScene();
  }
}

async function doQuery(q){
  if (!currentDS) return;
  if (!q) { resetColors(); lastMatches=[]; return; }
  const res = await api(`/api/datasets/${currentDS}/query`, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({query:q, top_k:50})
  });
  lastMatches = (res.matches || []).map(m => m.pid);
  highlightMatches(lastMatches);
  showToast(`Matched ${lastMatches.length} points.`);
}

/* ---------- Three.js rendering ---------- */
function initThree(){
  const root = document.getElementById('three-root');
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f17);

  camera = new THREE.PerspectiveCamera(60, root.clientWidth/root.clientHeight, 0.1, 10000);
  camera.position.set(0, 0, 300);

  renderer = new THREE.WebGLRenderer({antialias: true});
  // cap pixel ratio for perf
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(root.clientWidth, root.clientHeight);
  root.appendChild(renderer.domElement);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 50;
  controls.maxDistance = 800;

  // Enhanced lighting setup
  const ambient = new THREE.AmbientLight(0x404040, 0.4);
  scene.add(ambient);
  
  const directional = new THREE.DirectionalLight(0xffffff, 0.8);
  directional.position.set(100, 100, 50);
  scene.add(directional);
  
  const pointLight = new THREE.PointLight(0x7aa2f7, 0.6, 1000);
  pointLight.position.set(-100, -100, 100);
  scene.add(pointLight);

  // Create sphere grid
  createSphereGrid();

  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();
  tooltip = document.getElementById('tooltip');

  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('mousemove', e => {
    if (hoverRAF) return;
    hoverRAF = true;
    requestAnimationFrame(()=>{ onHover(e); hoverRAF=false; });
  });

  // Keyboard zoom +/-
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

let sphereGrid = null;
let sphereRadius = 120;

function createSphereGrid(){
  if (sphereGrid) {
    scene.remove(sphereGrid);
    // Properly dispose of all children
    sphereGrid.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }

  const gridGroup = new THREE.Group();
  
  // Create wireframe sphere
  const sphereGeometry = new THREE.SphereGeometry(sphereRadius, 32, 16);
  const sphereMaterial = new THREE.MeshBasicMaterial({ 
    color: 0x2b3142, 
    wireframe: true, 
    transparent: true, 
    opacity: 0.3 
  });
  const sphereMesh = new THREE.Mesh(sphereGeometry, sphereMaterial);
  gridGroup.add(sphereMesh);

  // Create latitude lines
  for (let i = 1; i < 8; i++) {
    const phi = (Math.PI * i) / 8;
    const radius = sphereRadius * Math.sin(phi);
    const y = sphereRadius * Math.cos(phi);
    
    const circleGeometry = new THREE.RingGeometry(radius - 0.5, radius + 0.5, 64);
    const circleMaterial = new THREE.MeshBasicMaterial({ 
      color: 0x7aa2f7, 
      transparent: true, 
      opacity: 0.2,
      side: THREE.DoubleSide
    });
    const circle = new THREE.Mesh(circleGeometry, circleMaterial);
    circle.position.y = y;
    circle.rotation.x = Math.PI / 2;
    gridGroup.add(circle);
    
    // Mirror for negative y
    if (i !== 4) {
      const circle2 = circle.clone();
      circle2.position.y = -y;
      gridGroup.add(circle2);
    }
  }

  // Create longitude lines
  for (let i = 0; i < 12; i++) {
    const theta = (2 * Math.PI * i) / 12;
    const points = [];
    for (let j = 0; j <= 32; j++) {
      const phi = (Math.PI * j) / 32;
      const x = sphereRadius * Math.sin(phi) * Math.cos(theta);
      const y = sphereRadius * Math.cos(phi);
      const z = sphereRadius * Math.sin(phi) * Math.sin(theta);
      points.push(new THREE.Vector3(x, y, z));
    }
    
    const lineGeometry = new THREE.BufferGeometry().setFromPoints(points);
    const lineMaterial = new THREE.LineBasicMaterial({ 
      color: 0x7aa2f7, 
      transparent: true, 
      opacity: 0.3 
    });
    const line = new THREE.Line(lineGeometry, lineMaterial);
    gridGroup.add(line);
  }

  sphereGrid = gridGroup;
  scene.add(sphereGrid);
}

function clearScene(){
  if (points){
    scene.remove(points);
    if (points.children) {
      points.children.forEach(child => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
    }
    if (points.geometry) points.geometry.dispose();
    if (points.material) points.material.dispose();
    points = null;
  }
}

function drawPoints(n){
  clearScene();
  pidToIndex.clear();
  const N = n.length;
  if (N === 0) return;

  // Create a group to hold all 3D shapes
  points = new THREE.Group();
  baseColors = new Float32Array(N*3);
  
  // Define different 3D shapes to use
  const shapeTypes = ['sphere', 'cube', 'octahedron', 'tetrahedron', 'dodecahedron'];
  const shapeSize = N > 5000 ? 1.2 : N > 1000 ? 1.8 : 2.5;

  for (let i=0;i<N;i++){
    const {x,y,z,pid} = n[i];
    
    // Map coordinates to sphere surface for better distribution
    const spherePos = mapToSphere(x, y, z, sphereRadius * 0.95);
    
    // Generate vibrant color based on position
    const hue = (Math.abs(Math.sin(x+y+z))*360)|0;
    const saturation = 85 + Math.random() * 15; // 85-100%
    const lightness = 55 + Math.random() * 20; // 55-75%
    const color = new THREE.Color(`hsl(${hue}, ${saturation}%, ${lightness}%)`);
    
    // Store base color
    baseColors[i*3+0] = color.r;
    baseColors[i*3+1] = color.g; 
    baseColors[i*3+2] = color.b;
    
    // Choose shape type based on data characteristics
    const shapeIndex = Math.abs(Math.floor(Math.sin(x*y*z) * shapeTypes.length)) % shapeTypes.length;
    const shapeType = shapeTypes[shapeIndex];
    
    // Create geometry based on shape type
    let geometry;
    switch(shapeType) {
      case 'cube':
        geometry = new THREE.BoxGeometry(shapeSize, shapeSize, shapeSize);
        break;
      case 'octahedron':
        geometry = new THREE.OctahedronGeometry(shapeSize * 0.8);
        break;
      case 'tetrahedron':
        geometry = new THREE.TetrahedronGeometry(shapeSize * 0.9);
        break;
      case 'dodecahedron':
        geometry = new THREE.DodecahedronGeometry(shapeSize * 0.7);
        break;
      default: // sphere
        geometry = new THREE.SphereGeometry(shapeSize * 0.8, 8, 6);
    }
    
    // Create material with vibrant color and some emission for glow effect
    const material = new THREE.MeshPhongMaterial({ 
      color: color,
      emissive: color.clone().multiplyScalar(0.1),
      shininess: 100,
      transparent: true,
      opacity: 0.9
    });
    
    // Create mesh
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(spherePos.x, spherePos.y, spherePos.z);
    
    // Add slight random rotation for visual variety
    mesh.rotation.x = Math.random() * Math.PI;
    mesh.rotation.y = Math.random() * Math.PI;
    mesh.rotation.z = Math.random() * Math.PI;
    
    // Store reference data
    mesh.userData = { pid, originalIndex: i, baseColor: color.clone() };
    
    points.add(mesh);
    pidToIndex.set(pid, i);
  }

  scene.add(points);

  // If cluster mode, recolor if assignments known
  if (colorMode === 'cluster' && clusterAssign.size){
    api(`/api/datasets/${currentDS}/clusters`).then(res => {
      clusterAssign.clear();
      res.assignments.forEach(a => clusterAssign.set(a.pid, a.cluster));
      const palette = computeClusterPalette(res.k);
      renderClusterLegend(res.k, palette);
      colorByCluster(res.k, palette);
    }).catch(()=>{ /* ignore */ });
  }
}

// Helper function to map flat coordinates to sphere surface
function mapToSphere(x, y, z, radius) {
  // Normalize the input coordinates
  const length = Math.sqrt(x*x + y*y + z*z);
  if (length === 0) return { x: 0, y: radius, z: 0 };
  
  // Project onto sphere surface
  const scale = radius / length;
  return {
    x: x * scale,
    y: y * scale, 
    z: z * scale
  };
}

function resetColors(){
  if (!points || !baseColors) return;
  
  points.children.forEach((mesh, i) => {
    const baseIdx = i*3;
    const baseColor = new THREE.Color(baseColors[baseIdx], baseColors[baseIdx+1], baseColors[baseIdx+2]);
    mesh.material.color.copy(baseColor);
    mesh.material.emissive.copy(baseColor).multiplyScalar(0.1);
    mesh.material.opacity = 0.9;
    mesh.userData.baseColor = baseColor.clone();
  });
}

function highlightMatches(pids){
  if (!points || !baseColors) return;
  const selectedPids = new Set(pids);
  
  points.children.forEach((mesh, i) => {
    const pid = mesh.userData.pid;
    const isSelected = selectedPids.has(pid);
    const baseIdx = i*3;
    const baseColor = new THREE.Color(baseColors[baseIdx], baseColors[baseIdx+1], baseColors[baseIdx+2]);
    
    if (isSelected) {
      // Highlight selected meshes
      mesh.material.color.copy(baseColor);
      mesh.material.emissive.copy(baseColor).multiplyScalar(0.3);
      mesh.material.opacity = 1.0;
      // Add slight scale animation for emphasis
      mesh.scale.setScalar(1.2);
    } else {
      // Dim non-selected meshes
      mesh.material.color.copy(baseColor).multiplyScalar(0.3);
      mesh.material.emissive.copy(baseColor).multiplyScalar(0.05);
      mesh.material.opacity = 0.4;
      mesh.scale.setScalar(1.0);
    }
  });
}

function onHover(e){
  if (!points) { tooltip.style.display = 'none'; return; }
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = - ((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  const intersects = raycaster.intersectObjects(points.children);
  
  if (intersects.length > 0){
    const mesh = intersects[0].object;
    const pid = mesh.userData.pid;
    const node = nodes.find(n => n.pid === pid);
    
    if (node) {
      tooltip.style.display = 'block';
      tooltip.style.left = (e.clientX + 12) + 'px';
      tooltip.style.top = (e.clientY + 12) + 'px';
      tooltip.innerText = node.label;
    }
  } else {
    tooltip.style.display = 'none';
  }
}

function animate(){
  requestAnimationFrame(animate);
  
  // Add subtle rotation animation to shapes for visual appeal
  if (points && points.children.length > 0) {
    const time = Date.now() * 0.0005;
    points.children.forEach((mesh, i) => {
      // Very subtle rotation based on original position
      mesh.rotation.x += 0.002 * Math.sin(time + i * 0.1);
      mesh.rotation.y += 0.001 * Math.cos(time + i * 0.1);
    });
  }
  
  controls.update();
  renderer.render(scene, camera);
}

/* ---------- Panel Section Toggle ---------- */
function initPanelSections() {
  const sectionHeaders = document.querySelectorAll('.section-header');
  
  sectionHeaders.forEach(header => {
    header.addEventListener('click', () => {
      const sectionName = header.getAttribute('data-section');
      const content = document.getElementById(`${sectionName}-section`);
      const icon = header.querySelector('.toggle-icon');
      
      // Toggle collapsed state
      const isCollapsed = content.classList.contains('collapsed');
      
      if (isCollapsed) {
        content.classList.remove('collapsed');
        header.classList.remove('collapsed');
        icon.textContent = '▼';
      } else {
        content.classList.add('collapsed');
        header.classList.add('collapsed');
        icon.textContent = '▶';
      }
    });
  });
  
  // Initially collapse some sections for better organization
  const sectionsToCollapse = ['files', 'advanced'];
  sectionsToCollapse.forEach(sectionName => {
    const header = document.querySelector(`[data-section="${sectionName}"]`);
    const content = document.getElementById(`${sectionName}-section`);
    const icon = header.querySelector('.toggle-icon');
    
    content.classList.add('collapsed');
    header.classList.add('collapsed');
    icon.textContent = '▶';
  });
}

/* ---------- UI bindings ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  const panel = document.getElementById('left-panel');
  document.getElementById('btn-panel').addEventListener('click', () => panel.classList.toggle('open'));
  document.getElementById('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  });
  
  // Initialize collapsible sections
  initPanelSections();
  document.getElementById('new-ds-form').addEventListener('submit', createDataset);
  document.getElementById('btn-delete-ds').addEventListener('click', deleteSelectedDataset);
  document.getElementById('btn-upload').addEventListener('click', uploadPDF);
  document.getElementById('btn-add-text').addEventListener('click', addManualText);
  document.getElementById('btn-build').addEventListener('click', buildEmbeddings);
  document.getElementById('btn-reset-colors').addEventListener('click', resetColors);
  document.getElementById('btn-clear-artifacts').addEventListener('click', clearArtifacts);
  document.getElementById('btn-remove-matches').addEventListener('click', removeMatches);
  document.getElementById('btn-cluster').addEventListener('click', computeClusters);
  document.getElementById('color-mode').addEventListener('change', (e)=> setColorMode(e.target.value));
  document.getElementById('query-box').addEventListener('keydown', (e) => {
    if (e.key === 'Enter'){
      const q = e.target.value.trim();
      doQuery(q);
    }
  });

  initThree();
  await refreshDatasets();
});
