import { REQUIRED_FACE_DESCRIPTORS, isEnrollmentComplete } from "./face-attendance-logic.js";

(() => {
  const config = globalThis.GUFA_SCHEDULE;
  if (!config?.members) return;
  const $ = id => document.getElementById(id);
  const video = $("camera");
  const message = text => { $("face-message").textContent = text; };
  const members = config.members.filter(m => m.status === "Active").sort((a,b) => [a.lastName,a.firstName].join(" ").localeCompare([b.lastName,b.firstName].join(" ")));
  const memberSelect = $("member-select");
  const memberSearch = $("member-search");
  const memberResults = $("member-search-results");
  const clearMemberSearch = $("clear-member-search");
  const renderMemberOptions = (query = "") => {
    const normalized = query.trim().toLocaleLowerCase();
    memberResults.replaceChildren();
    const filtered = members.filter(member =>
      !normalized || [member.firstName, member.lastName, member.id, member.address]
        .some(value => String(value || "").toLocaleLowerCase().includes(normalized))
    );
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "face-member-empty";
      empty.textContent = "No matching active members found.";
      memberResults.append(empty);
    } else {
      filtered.slice(0, 30).forEach(member => {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "face-member-result";
        option.setAttribute("role", "option");
        option.innerHTML = "";
        const name = document.createElement("strong");
        name.textContent = `${member.firstName} ${member.lastName}`;
        const details = document.createElement("small");
        details.textContent = `${member.id} · ${member.address || "No address"}`;
        option.append(name, details);
        option.addEventListener("click", () => {
          // Add a real option before setting the hidden select value; otherwise
          // select.value stays empty and the enrollment button remains disabled.
          memberSelect.replaceChildren(new Option("Select a member", ""), new Option(
            `${member.firstName} ${member.lastName} · ${member.id}`,
            member.id,
            true,
            true
          ));
          memberSearch.value = `${member.firstName} ${member.lastName} · ${member.id}`;
          memberSearch.dataset.selectedLabel = memberSearch.value;
          memberResults.hidden = true;
          memberSearch.setAttribute("aria-expanded", "false");
          clearMemberSearch.hidden = false;
          refreshActionButtons();
        });
        memberResults.append(option);
      });
    }
    memberResults.hidden = false;
    memberSearch.setAttribute("aria-expanded", "true");
  };
  memberSearch.addEventListener("focus", () => {
    if (!memberSelect.value) renderMemberOptions(memberSearch.value);
  });
  memberSearch.addEventListener("input", () => {
    if (memberSelect.value) {
      memberSelect.value = "";
      delete memberSearch.dataset.selectedLabel;
      clearMemberSearch.hidden = true;
      refreshActionButtons();
    }
    renderMemberOptions(memberSearch.value);
  });
  clearMemberSearch.addEventListener("click", () => {
    memberSelect.replaceChildren(new Option("Select a member", ""));
    memberSearch.value = "";
    delete memberSearch.dataset.selectedLabel;
    clearMemberSearch.hidden = true;
    renderMemberOptions("");
    memberSearch.focus();
    refreshActionButtons();
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".face-member-picker")) {
      memberResults.hidden = true;
      memberSearch.setAttribute("aria-expanded", "false");
    }
  });
  renderMemberOptions("");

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
  let detectionTimer = null, detectionBusy = false, lastDetectedId = null, detectionCooldownUntil = 0;
  let selectedAlreadyPresent = false;
  const speakAnnouncement = text => {
    if (!("speechSynthesis" in globalThis) || !("SpeechSynthesisUtterance" in globalThis)) return;
    globalThis.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-PH";
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;
    globalThis.speechSynthesis.speak(utterance);
  };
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
    // Camera access must not depend on IndexedDB; storage is only required to save templates.
    $("camera-start").disabled = Boolean(stream) || !globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia;
    $("camera-stop").disabled = !stream;
    $("enroll-button").disabled = !unlocked || !cameraReady || !memberSelect.value || !modelsReady;
    $("export-vault").disabled = !unlocked;
    $("import-vault").disabled = !unlocked;
  };
  memberSelect.addEventListener("change", refreshActionButtons);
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
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera access requires HTTPS or localhost and a supported browser.");
    }
    if (!stream) {
      stream = await navigator.mediaDevices.getUserMedia({
        video:{facingMode:"user",width:{ideal:640},height:{ideal:480}},
        audio:false
      });
      video.srcObject = stream;
      $("camera-placeholder").hidden = true;
      $("camera-status").textContent = "Camera is running.";
      await video.play();
      refreshActionButtons();
    }
    // Start the live preview first. A slow or unavailable model CDN must not
    // prevent the camera from opening; enrollment is enabled after models load.
    await loadModels();
    refreshActionButtons();
  };
  const stopCamera = () => {
    stopContinuousDetection();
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
      const id = document.createElement("small");
      const descriptorCount = Array.isArray(record.descriptors) ? record.descriptors.length : 0;
      id.textContent = Array.isArray(record.descriptors)
        ? `${member.id} · ${descriptorCount}/${REQUIRED_FACE_DESCRIPTORS} face captures${!isEnrollmentComplete(record.descriptors) ? " · Enrollment incomplete" : " · Ready for attendance"}`
        : `${member.id} · Legacy encrypted template — delete and re-enroll`;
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
  $("camera-start").addEventListener("click",async()=>{
    const button = $("camera-start");
    button.disabled = true;
    message("Starting camera…");
    try {
      await startCamera();
      message("Camera and face recognition are ready. Choose a member to enroll or start a scan.");
    } catch(error) {
      $("camera-status").textContent = stream ? "Camera is running; face recognition is not ready." : "Camera could not start.";
      message(error.message || "Could not start the camera. Check browser camera permission and try again.");
    } finally {
      refreshActionButtons();
    }
  });
  $("camera-stop").addEventListener("click",()=>{stopCamera();message("Camera stopped.");});
  const captureSelectedMember = async () => {
    try {
      if (!db) throw new Error("Local face storage is not ready.");
      const memberId = $("member-select").value;
      if (!memberId) throw new Error("Search for and select an active GUFA member first.");
      if (!stream || video.readyState < 2) throw new Error("Start the camera and wait until the live preview is visible.");
      const descriptor = await getDescriptor();
      const existing = await txRequest(STORE,"readonly",store=>store.get(memberId));
      if (existing && !Array.isArray(existing.descriptors)) throw new Error("This member has an older password-encrypted template. Delete that legacy template from the enrolled list, then enroll the member again.");
      const current = existing ? readDescriptors(existing).descriptors : [];
      if (current.length >= REQUIRED_FACE_DESCRIPTORS) throw new Error("This member already has all 5 required face captures. Delete the template to enroll again.");
      const descriptors = [...current,descriptor];
      const localRecord = storeDescriptors({descriptors});
      await txRequest(STORE,"readwrite",store=>store.put({memberId,...localRecord,enrolledAt:new Date().toISOString()}));
      await renderEnrolled();
      const remaining = REQUIRED_FACE_DESCRIPTORS - descriptors.length;
      message(remaining
        ? `Capture ${descriptors.length} of 5 saved. Please change the face angle slightly, then capture again. ${remaining} more needed before attendance recognition is enabled.`
        : "All 5 face captures are saved. This member is now ready for face attendance.");
    } catch(error) { message(error.message || "Could not enroll this member."); }
  };
  const consentDialog = $("consent-dialog");
  $("enroll-button").addEventListener("click", () => {
    const member = members.find(item => item.id === memberSelect.value);
    if (!member) { message("Search for and select an active GUFA member first."); return; }
    $("consent-member-name").textContent = `${member.firstName} ${member.lastName} · ${member.id}`;
    consentDialog.hidden = false;
    $("confirm-member-consent").focus();
  });
  $("cancel-member-consent").addEventListener("click", () => { consentDialog.hidden = true; $("enroll-button").focus(); });
  $("confirm-member-consent").addEventListener("click", async () => {
    consentDialog.hidden = true;
    await captureSelectedMember();
  });
  const attendanceIsVisible = () => !$("attendance-panel").hidden;
  const hideMemberConfirmation = () => {
    $("member-confirmation").hidden = true;
    selectedMatch = null;
    selectedAlreadyPresent = false;
    detectionCooldownUntil = Date.now() + 2500;
    $("live-detection-status").textContent = "Looking for the next member…";
  };
  const showMemberConfirmation = (member, distance, alreadyPresent = false) => {
    selectedMatch = member;
    selectedAlreadyPresent = alreadyPresent;
    $("confirmation-heading").textContent = alreadyPresent ? "Attendance already recorded" : "Member detected";
    $("already-present-banner").hidden = !alreadyPresent;
    $("confirm-present").hidden = alreadyPresent;
    $("cancel-confirmation").hidden = alreadyPresent;
    $("already-present-ok").hidden = !alreadyPresent;
    const photo = $("confirmation-photo");
    photo.src = member.photo ? `../${member.photo}` : "";
    photo.onerror = () => { photo.onerror = null; photo.removeAttribute("src"); photo.alt = "No member photo available"; };
    photo.alt = `Photo of ${member.firstName} ${member.lastName}`;
    $("confirmation-name").textContent = `${member.firstName} ${member.lastName}`;
    $("confirmation-details").replaceChildren();
    [[ "Member ID", member.id ], [ "Address", member.address || "Not provided" ], [ "Position", member.position || "Member" ], [ "Match distance", distance.toFixed(3) ]].forEach(([label,value]) => {
      const line = document.createElement("p"), strong = document.createElement("strong");
      strong.textContent = `${label}: `;
      line.append(strong, document.createTextNode(value));
      $("confirmation-details").append(line);
    });
    $("member-confirmation").hidden = false;
    $("live-detection-status").textContent = alreadyPresent
      ? `${member.firstName} ${member.lastName} is already marked Present today.`
      : "Member detected. Confirm attendance or cancel.";
    if (!alreadyPresent) speakAnnouncement(`${member.firstName} ${member.lastName}`);
    (alreadyPresent ? $("already-present-ok") : $("confirm-present")).focus();
  };
  const detectMember = async () => {
    if (detectionBusy || !stream || !attendanceIsVisible() || !$("member-confirmation").hidden || Date.now() < detectionCooldownUntil || video.readyState < 2) return;
    detectionBusy = true;
    try {
      const result = await faceapi.detectSingleFace(video,new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.5})).withFaceLandmarks().withFaceDescriptor();
      if (!result) { lastDetectedId = null; return; }
      const descriptor = Array.from(result.descriptor), records = await allRecords(), candidates = [];
      for (const record of records) {
        const member = members.find(m => m.id === record.memberId);
        if (!member) continue;
        const saved = readDescriptors(record);
        if (!isEnrollmentComplete(saved.descriptors)) continue;
        const distances = saved.descriptors.map(value => faceapi.euclideanDistance(new Float32Array(descriptor),new Float32Array(value)));
        candidates.push({member,distance:Math.min(...distances)});
      }
      candidates.sort((a,b) => a.distance-b.distance);
      const best = candidates[0];
      if (!best || best.distance > 0.48) {
        const incompleteCount = records.filter(record => Array.isArray(record.descriptors) && record.descriptors.length < REQUIRED_FACE_DESCRIPTORS).length;
        $("live-detection-status").textContent = incompleteCount
          ? `No match. ${incompleteCount} member enrollment(s) still need 5 face captures.`
          : "Face detected, but no confident member match. Please try again.";
        lastDetectedId = null;
        return;
      }
      if (best.member.id === lastDetectedId) return;
      lastDetectedId = best.member.id;
      const today = dateKey(), key = `gufa-fish-share-attendance:${today}`;
      let attendance = {};
      try { attendance = JSON.parse(localStorage.getItem(key) || "{}"); } catch (error) { console.warn("Could not read today's attendance.", error); }
      if (attendance[best.member.id] === "present") {
        showMemberConfirmation(best.member,best.distance,true);
        return;
      }
      showMemberConfirmation(best.member,best.distance,false);
    } catch(error) {
      $("live-detection-status").textContent = error.message || "Face recognition failed. Try again.";
    } finally {
      detectionBusy = false;
    }
  };
  const startContinuousDetection = () => {
    if (detectionTimer || !stream || !modelsReady) return;
    $("live-detection-status").textContent = "Camera is ready. Looking for members…";
    detectionTimer = globalThis.setInterval(detectMember,1000);
  };
  const stopContinuousDetection = () => {
    if (detectionTimer) globalThis.clearInterval(detectionTimer);
    detectionTimer = null;
    detectionBusy = false;
  };
  $("already-present-ok").addEventListener("click", hideMemberConfirmation);
  $("confirm-present").addEventListener("click", () => {
    if (!selectedMatch || selectedAlreadyPresent) return;
    const today = dateKey(), storageKey = `gufa-fish-share-attendance:${today}`, lockKey = `gufa-fish-share-attendance-locked:${today}`;
    if (localStorage.getItem(lockKey) === "true") {
      $("live-detection-status").textContent = "Today's attendance is locked. Unlock it on the Fish Share page before marking attendance.";
      hideMemberConfirmation(); return;
    }
    let attendance = {};
    try { attendance = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch (error) { console.warn("Could not read today's attendance; starting with an empty list.", error); }
    if (attendance[selectedMatch.id] === "present") {
      $("live-detection-status").textContent = `${selectedMatch.firstName} ${selectedMatch.lastName} is already marked Present today.`;
      hideMemberConfirmation(); return;
    }
    const announcedName = `${selectedMatch.firstName} ${selectedMatch.lastName}`;
    attendance[selectedMatch.id] = "present";
    localStorage.setItem(storageKey,JSON.stringify(attendance));
    speakAnnouncement(`${announcedName} — Present`);
    $("live-detection-status").textContent = `${announcedName} marked Present.`;
    $("member-confirmation").hidden = true;
    selectedMatch = null; selectedAlreadyPresent = false; detectionCooldownUntil = Date.now() + 3000; lastDetectedId = null;
  });
  $("cancel-confirmation").addEventListener("click", hideMemberConfirmation);
  tabs[1].button.addEventListener("click", () => { if (stream) startContinuousDetection(); });
  tabs[0].button.addEventListener("click", () => { $("member-confirmation").hidden = true; selectedMatch = null; selectedAlreadyPresent = false; });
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
  globalThis.GUFA_PAGE_SESSION_LOCK = () => { stopCamera(); selectedMatch = null; $("member-confirmation").hidden = true; message("Page session expired. Enter the page password to continue."); };
  initializeLocalStorage();
  if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) message("Camera access requires HTTPS or localhost and a supported browser.");
})();