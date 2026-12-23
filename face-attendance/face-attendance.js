(() => {
  const config = window.GUFA_SCHEDULE;
  if (!config?.members) return;
  const $ = id => document.getElementById(id);
  const video = $("camera");
  const message = text => { $("face-message").textContent = text; };
  const members = config.members.filter(m => m.status === "Active").sort((a,b) => [a.lastName,a.firstName].join(" ").localeCompare([b.lastName,b.firstName].join(" ")));
  const memberSelect = $("member-select");
  const memberSearch = $("member-search");
  const renderMemberOptions = (query = "") => {
    const normalized = query.trim().toLocaleLowerCase();
    const current = memberSelect.value;
    memberSelect.replaceChildren(new Option("Select a member", ""));
    const filtered = members.filter(member =>
      !normalized || [member.firstName, member.lastName, member.id, member.address]
        .some(value => String(value || "").toLocaleLowerCase().includes(normalized))
    );
    filtered.forEach(member => {
      const option = new Option(
        `${member.lastName}, ${member.firstName} (${member.id}) · ${member.address || "No address"}`,
        member.id
      );
      memberSelect.add(option);
    });
    if (filtered.some(member => member.id === current)) memberSelect.value = current;
    if (filtered.length === 0) memberSelect.add(new Option("No matching active members", ""));
  };
  renderMemberOptions();
  memberSearch.addEventListener("input", () => renderMemberOptions(memberSearch.value));

  // Explicit tab switching: do not rely on Bootstrap or browser-specific tab behavior.
  const tabs = [
    { button: $("enrollment-tab"), panel: $("enrollment-panel") },
    { button: $("attendance-tab"), panel: $("attendance-panel") }
  ];
  const switchTab = activeIndex => {
    tabs.forEach((tab, index) => {
      const active = index === activeIndex;
      tab.button.classList.toggle("is-active", active);
      tab.button.setAttribute("aria-selected", String(active));
      tab.button.tabIndex = active ? 0 : -1;
      tab.panel.hidden = !active;
    });
  };
  tabs.forEach((tab, index) => {
    tab.button.addEventListener("click", () => switchTab(index));
    tab.button.addEventListener("keydown", event => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : (index + tabs.length - 1) % tabs.length;
        switchTab(next);
        tabs[next].button.focus();
      }
    });
  });
  switchTab(0);

  const DB_NAME = "gufa-face-vault";
  const STORE = "templates";
  const META = "vault-meta";
  const DB_VERSION = 1;
  const MODEL_URL = "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights";
  let db, cryptoKey, salt, stream, modelsReady = false, selectedMatch = null;
  const dateKey = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  };
  const openDb = () => new Promise((resolve,reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE,{keyPath:"memberId"});
      if (!database.objectStoreNames.contains(META)) database.createObjectStore(META,{keyPath:"id"});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const txRequest = (store, mode, action) => new Promise((resolve,reject) => {
    const tx = db.transaction(store,mode), request = action(tx.objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.onabort = () => reject(tx.error);
  });
  const deriveKey = async (password, keySalt) => {
    const material = await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",salt:keySalt,iterations:310000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  };
  const encrypt = async value => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({name:"AES-GCM",iv},cryptoKey,new TextEncoder().encode(JSON.stringify(value)));
    return {iv:Array.from(iv),ciphertext:Array.from(new Uint8Array(data))};
  };
  const decrypt = async record => {
    const data = await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(record.iv)},cryptoKey,new Uint8Array(record.ciphertext));
    return JSON.parse(new TextDecoder().decode(data));
  };
  const refreshActionButtons = () => {
    const unlocked = Boolean(cryptoKey);
    const cameraReady = Boolean(stream && video.readyState >= 2);
    $("camera-start").disabled = !unlocked || Boolean(stream);
    $("camera-stop").disabled = !unlocked || !stream;
    $("enroll-button").disabled = !unlocked || !cameraReady || !memberSelect.value || !$("consent-check").checked;
    $("scan-button").disabled = !unlocked || !cameraReady;
    $("export-vault").disabled = !unlocked;
    $("import-vault").disabled = !unlocked;
  };
  memberSelect.addEventListener("change", refreshActionButtons);
  $("consent-check").addEventListener("change", refreshActionButtons);
  const setVaultUi = unlocked => {
    $("vault-state").textContent = unlocked ? "Unlocked" : "Locked";
    $("vault-state").classList.toggle("is-ready",unlocked);
    $("vault-password").disabled = unlocked;
    $("vault-unlock").disabled = unlocked;
    $("vault-lock").disabled = !unlocked;
    if (!unlocked) { $("enrolled-list").innerHTML = '<p class="face-muted">Unlock the vault to view enrolled members.</p>'; $("enrolled-count").textContent = "Locked"; }
    refreshActionButtons();
  };
  const loadModels = async () => {
    if (modelsReady) return;
    if (!window.faceapi) throw new Error("Face recognition library did not load. Check your internet connection and reload.");
    $("model-state").textContent = "Loading models…";
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
    ]);
    modelsReady = true;
    $("model-state").textContent = "Models ready";
    $("model-state").classList.add("is-ready");
  };
  const startCamera = async () => {
    await loadModels();
    if (stream) return;
    stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:640},height:{ideal:480}},audio:false});
    video.srcObject = stream;
    $("camera-placeholder").hidden = true;
    $("camera-status").textContent = "Camera is running.";
    await video.play();
    refreshActionButtons();
  };
  const stopCamera = () => {
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null; video.srcObject = null;
    $("camera-placeholder").hidden = false;
    $("camera-status").textContent = "Camera is off.";
    refreshActionButtons();
  };
  const getDescriptor = async () => {
    if (!stream || video.readyState < 2) throw new Error("Start the camera and wait for the preview.");
    const result = await faceapi.detectSingleFace(video,new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.5})).withFaceLandmarks().withFaceDescriptor();
    if (!result) throw new Error("No clear face detected. Face the camera and improve the lighting.");
    return Array.from(result.descriptor);
  };
  const allRecords = async () => txRequest(STORE,"readonly",store => store.getAll());
  const renderEnrolled = async () => {
    const records = await allRecords();
    $("enrolled-count").textContent = `${records.length} enrolled`;
    const root = $("enrolled-list"); root.replaceChildren();
    if (!records.length) { root.innerHTML = '<p class="face-muted">No members enrolled yet.</p>'; return; }
    records.sort((a,b)=>a.memberId.localeCompare(b.memberId)).forEach(record => {
      const member = members.find(m=>m.id===record.memberId);
      if (!member) return;
      const row = document.createElement("div"); row.className = "face-enrolled-row";
      const detail = document.createElement("div");
      const name = document.createElement("strong"); name.textContent = `${member.firstName} ${member.lastName}`;
      const id = document.createElement("small"); id.textContent = member.id;
      detail.append(name,id);
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "face-remove-button"; remove.textContent = "Delete template";
      remove.addEventListener("click",async()=>{
        if (!confirm(`Delete the stored face template for ${member.firstName} ${member.lastName}? Attendance history will remain unchanged.`)) return;
        await txRequest(STORE,"readwrite",store=>store.delete(member.id));
        await renderEnrolled(); message("Face template deleted. Historical attendance was not changed.");
      });
      row.append(detail,remove); root.append(row);
    });
  };
  $("vault-unlock").addEventListener("click",async()=>{
    try {
      const password = $("vault-password").value;
      if (password.length < 10) { message("Vault password must be at least 10 characters. This is separate from the page password (gufa)."); $("vault-password").focus(); return; }
      db = await openDb();
      const meta = await txRequest(META,"readonly",store=>store.get("vault"));
      if (meta) {
        salt = new Uint8Array(meta.salt);
        cryptoKey = await deriveKey(password,salt);
        // Verify both decryption and the expected verifier value before unlocking.
        const verifier = await decrypt(meta.verifier);
        if (verifier?.check !== "GUFA face vault") throw new Error("Vault password verification failed. Use the password that created this vault.");
      } else {
        salt = crypto.getRandomValues(new Uint8Array(16));
        cryptoKey = await deriveKey(password,salt);
        const verifier = await encrypt({check:"GUFA face vault"});
        await txRequest(META,"readwrite",store=>store.put({id:"vault",salt:Array.from(salt),verifier}));
      }
      setVaultUi(true); await renderEnrolled(); message("Vault unlocked. Now start the camera, search for a member, select them, confirm consent, then capture the face.");
    } catch (error) {
      cryptoKey = null;
      setVaultUi(false);
      message(error.name === "OperationError" ? "Incorrect vault password. Use the same vault password created on this device." : error.message || "Could not unlock the vault.");
    }
  });
  $("vault-lock").addEventListener("click",()=>{cryptoKey=null;stopCamera();setVaultUi(false);message("Vault locked.");});
  $("camera-start").addEventListener("click",async()=>{try{await startCamera();message("Camera ready. Choose a member to enroll or start a scan.");}catch(error){message(error.message);}});
  $("camera-stop").addEventListener("click",()=>{stopCamera();message("Camera stopped.");});
  $("enroll-button").addEventListener("click",async()=>{
    try {
      if (!cryptoKey) throw new Error("Unlock the vault first.");
      const memberId = $("member-select").value;
      if (!memberId) throw new Error("Search for and select an active GUFA member first.");
      if (!stream || video.readyState < 2) throw new Error("Start the camera and wait until the live preview is visible.");
      if (!$("consent-check").checked) throw new Error("Member consent confirmation is required before enrollment.");
      const descriptor = await getDescriptor();
      const existing = await txRequest(STORE,"readonly",store=>store.get(memberId));
      const encrypted = await encrypt({descriptors:[...(existing ? (await decrypt(existing)).descriptors : []),descriptor].slice(-5)});
      await txRequest(STORE,"readwrite",store=>store.put({memberId,...encrypted,enrolledAt:new Date().toISOString()}));
      $("consent-check").checked = false;
      await renderEnrolled(); message("Face template saved securely. You may capture additional angles for this member.");
    } catch(error) { message(error.message || "Could not enroll this member."); }
  });
  $("scan-button").addEventListener("click",async()=>{
    try {
      selectedMatch = null; $("mark-present").disabled = true; $("match-result").hidden = true;
      const descriptor = await getDescriptor(), records = await allRecords();
      if (!records.length) throw new Error("No face templates are enrolled yet.");
      const candidates = [];
      for (const record of records) {
        const member = members.find(m=>m.id===record.memberId);
        if (!member) continue;
        const saved = await decrypt(record);
        const distances = saved.descriptors.map(value=>faceapi.euclideanDistance(new Float32Array(descriptor),new Float32Array(value)));
        candidates.push({member,distance:Math.min(...distances)});
      }
      candidates.sort((a,b)=>a.distance-b.distance);
      const best = candidates[0];
      if (!best || best.distance > 0.48) throw new Error("No confident match. Use manual attendance or try again with better lighting.");
      selectedMatch = best.member;
      const result = $("match-result"); result.hidden = false; result.replaceChildren();
      const strong = document.createElement("strong"); strong.textContent = `${best.member.firstName} ${best.member.lastName}`;
      const detail = document.createElement("small"); detail.textContent = `${best.member.id} · Match distance ${best.distance.toFixed(3)}`;
      result.append(strong,detail);
      $("mark-present").disabled = false;
      message("Member recognized. Verify the name before confirming attendance.");
    } catch(error) { message(error.message || "Face scan failed."); }
  });
  $("mark-present").addEventListener("click",()=>{
    if (!selectedMatch) return;
    const today = dateKey();
    const storageKey = `gufa-fish-share-attendance:${today}`;
    const lockKey = `gufa-fish-share-attendance-locked:${today}`;
    if (localStorage.getItem(lockKey) === "true") { message("Today's attendance is locked. Unlock it on the Fish Share page before marking attendance."); return; }
    let attendance = {};
    try { attendance = JSON.parse(localStorage.getItem(storageKey)||"{}"); } catch {}
    if (attendance[selectedMatch.id] === "present") { message(`${selectedMatch.firstName} is already marked Present today.`); return; }
    attendance[selectedMatch.id] = "present";
    localStorage.setItem(storageKey,JSON.stringify(attendance));
    message(`${selectedMatch.firstName} ${selectedMatch.lastName} marked Present for ${today}.`);
    $("mark-present").disabled = true;
    selectedMatch = null;
    $("match-result").hidden = true;
  });
  $("export-vault").addEventListener("click",async()=>{
    try {
      const records = await allRecords();
      const meta = await txRequest(META,"readonly",store=>store.get("vault"));
      const blob = new Blob([JSON.stringify({format:"gufa-face-vault-v1",meta,records},null,2)],{type:"application/json"});
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href=url;link.download=`gufa-face-vault-${dateKey()}.json`;link.click();URL.revokeObjectURL(url);
      message("Encrypted backup exported. Keep it in a secure location.");
    } catch(error) { message(error.message); }
  });
  $("import-vault").addEventListener("change",async event=>{
    try {
      const file = event.target.files[0]; if (!file) return;
      const backup = JSON.parse(await file.text());
      if (backup.format !== "gufa-face-vault-v1" || !Array.isArray(backup.records) || !backup.meta) throw new Error("This is not a valid GUFA face vault backup.");
      const tx = db.transaction([STORE,META],"readwrite");
      backup.records.forEach(record=>tx.objectStore(STORE).put(record));
      tx.objectStore(META).put(backup.meta);
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
      message("Encrypted backup imported. Lock the vault and unlock using the backup's password.");
      cryptoKey=null;stopCamera();setVaultUi(false);
    } catch(error) { message(error.message || "Could not import backup."); }
    finally { event.target.value=""; }
  });
  $("vault-password").addEventListener("keydown",event=>{if(event.key==="Enter")$("vault-unlock").click();});
  // Keep controls in sync if the browser reports video readiness after the stream starts.
  video.addEventListener("loadedmetadata", refreshActionButtons);
  video.addEventListener("playing", refreshActionButtons);
  $("vault-lock").disabled = true;
  window.addEventListener("pagehide",stopCamera);
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) message("Camera access requires HTTPS or localhost and a supported browser.");
  else message("Create or unlock the encrypted face vault to begin.");
})();