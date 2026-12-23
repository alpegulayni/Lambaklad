(() => {
  const config = globalThis.GUFA_SCHEDULE;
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
  const DB_VERSION = 1;
  const MODEL_URL = "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights";
  let db, stream, modelsReady = false, selectedMatch = null;
  const speakAnnouncement = text => {
    if (!$("voice-announcements").checked || !("speechSynthesis" in globalThis) || !("SpeechSynthesisUtterance" in globalThis)) return;
    globalThis.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-PH";
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;
    globalThis.speechSynthesis.speak(utterance);
  };
  $("voice-announcements").addEventListener("change", event => {
    if (!event.target.checked && "speechSynthesis" in globalThis) globalThis.speechSynthesis.cancel();
  });
  const dateKey = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  };
  const openDb = () => new Promise((resolve,reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE,{keyPath:"memberId"});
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
  const storeDescriptors = value => ({descriptors:value.descriptors});
  const readDescriptors = record => record;
  const refreshActionButtons = () => {
    const unlocked = Boolean(db);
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
  const setVaultUi = ready => {
    $("enrolled-count").textContent = ready ? "Ready" : "Unavailable";
    if (!ready) $("enrolled-list").innerHTML = '<p class="face-muted">Local storage is unavailable.</p>';
    refreshActionButtons();
  };
  const loadModels = async () => {
    if (modelsReady) return;
    if (!globalThis.faceapi) throw new Error("Face recognition library did not load. Check your internet connection and reload.");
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
  const allRecords = () => txRequest(STORE,"readonly",store => store.getAll());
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
      const id = document.createElement("small"); id.textContent = Array.isArray(record.descriptors) ? member.id : `${member.id} · Legacy encrypted template — delete and re-enroll`;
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
  const initializeLocalStorage = async () => {
    try {
      db = await openDb();
      setVaultUi(true);
      await renderEnrolled();
      message("Local face storage is ready. Start the camera to enroll or scan.");
    } catch (error) {
      db = null;
      setVaultUi(false);
      message("Could not open local face storage: " + (error.message || "storage unavailable"));
    }
  };
  $("camera-start").addEventListener("click",async()=>{try{await startCamera();message("Camera ready. Choose a member to enroll or start a scan.");}catch(error){message(error.message);}});
  $("camera-stop").addEventListener("click",()=>{stopCamera();message("Camera stopped.");});
  $("enroll-button").addEventListener("click",async()=>{
    try {
      if (!db) throw new Error("Local face storage is not ready.");
      const memberId = $("member-select").value;
      if (!memberId) throw new Error("Search for and select an active GUFA member first.");
      if (!stream || video.readyState < 2) throw new Error("Start the camera and wait until the live preview is visible.");
      if (!$("consent-check").checked) throw new Error("Member consent confirmation is required before enrollment.");
      const descriptor = await getDescriptor();
      const existing = await txRequest(STORE,"readonly",store=>store.get(memberId));
      if (existing && !Array.isArray(existing.descriptors)) throw new Error("This member has an older password-encrypted template. Delete that legacy template from the enrolled list, then enroll the member again.");
      const localRecord = storeDescriptors({descriptors:[...(existing ? readDescriptors(existing).descriptors : []),descriptor].slice(-5)});
      await txRequest(STORE,"readwrite",store=>store.put({memberId,...localRecord,enrolledAt:new Date().toISOString()}));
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
        const saved = readDescriptors(record);
        if (!Array.isArray(saved.descriptors)) continue;
        const distances = saved.descriptors.map(value=>faceapi.euclideanDistance(new Float32Array(descriptor),new Float32Array(value)));
        candidates.push({member,distance:Math.min(...distances)});
      }
      candidates.sort((a,b)=>a.distance-b.distance);
      const best = candidates[0];
      if (!candidates.length) throw new Error("Your saved templates were created with the old vault password. Delete and re-enroll those members to use passwordless local storage.");
      if (!best || best.distance > 0.48) throw new Error("No confident match. Use manual attendance or try again with better lighting.");
      selectedMatch = best.member;
      const result = $("match-result"); result.hidden = false; result.replaceChildren();
      const strong = document.createElement("strong"); strong.textContent = `${best.member.firstName} ${best.member.lastName}`;
      const detail = document.createElement("small"); detail.textContent = `${best.member.id} · Match distance ${best.distance.toFixed(3)}`;
      result.append(strong,detail);
      $("mark-present").disabled = false;
      speakAnnouncement(`${best.member.firstName} ${best.member.lastName}`);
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
    try { attendance = JSON.parse(localStorage.getItem(storageKey)||"{}"); } catch (error) { console.warn("Could not read today’s attendance; starting with an empty list.", error); }
    if (attendance[selectedMatch.id] === "present") { message(`${selectedMatch.firstName} is already marked Present today.`); return; }
    attendance[selectedMatch.id] = "present";
    localStorage.setItem(storageKey,JSON.stringify(attendance));
    speakAnnouncement(`${selectedMatch.firstName} ${selectedMatch.lastName} — Present`);
    message(`${selectedMatch.firstName} ${selectedMatch.lastName} marked Present for ${today}.`);
    $("mark-present").disabled = true;
    selectedMatch = null;
    $("match-result").hidden = true;
  });
  $("export-vault").addEventListener("click",async()=>{
    try {
      const records = await allRecords();
      const blob = new Blob([JSON.stringify({format:"gufa-face-local-v2",records},null,2)],{type:"application/json"});
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href=url;link.download=`gufa-face-vault-${dateKey()}.json`;link.click();URL.revokeObjectURL(url);
      message("Local backup exported. Store it securely; it contains biometric templates.");
    } catch(error) { message(error.message); }
  });
  $("import-vault").addEventListener("change",async event=>{
    try {
      const file = event.target.files[0]; if (!file) return;
      const backup = JSON.parse(await file.text());
      if (!["gufa-face-local-v2","gufa-face-vault-v1"].includes(backup.format) || !Array.isArray(backup.records)) throw new Error("This is not a valid GUFA face backup.");
      if (backup.format === "gufa-face-vault-v1") throw new Error("This backup is encrypted with the old vault password and cannot be imported without decrypting it first. Existing encrypted templates remain untouched.");
      const tx = db.transaction(STORE,"readwrite");
      backup.records.forEach(record=>tx.objectStore(STORE).put(record));
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
      await renderEnrolled();
      message("Local backup imported successfully.");
    } catch(error) { message(error.message || "Could not import backup."); }
    finally { event.target.value=""; }
  });
  // Keep controls in sync if the browser reports video readiness after the stream starts.
  video.addEventListener("loadedmetadata", refreshActionButtons);
  video.addEventListener("playing", refreshActionButtons);
  globalThis.addEventListener("pagehide",stopCamera);
  globalThis.GUFA_PAGE_SESSION_LOCK = () => { stopCamera(); selectedMatch = null; $("mark-present").disabled = true; message("Page session expired. Enter the page password to continue."); };
  initializeLocalStorage();
  if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) message("Camera access requires HTTPS or localhost and a supported browser.");
})();