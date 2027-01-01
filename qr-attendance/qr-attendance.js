(() => {
  const members = window.GUFA_SCHEDULE?.members || [];
  const $ = id => document.getElementById(id);
  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  };
  const date = today();
  const storageKey = `gufa-fish-share-attendance:${date}`;
  const lockKey = `gufa-fish-share-attendance-locked:${date}`;
  let scanner = null, selectedMember = null, processing = false;
  const fullName = member => [member.firstName,member.lastName].filter(Boolean).join(" ");
  const readAttendance = () => {
    try { return JSON.parse(localStorage.getItem(storageKey) || "{}"); }
    catch { return {}; }
  };
  const renderPresent = () => {
    const attendance = readAttendance();
    const present = members.filter(member => attendance[member.id] === "present");
    $("present-count").textContent = `${present.length} present`;
    const root = $("present-list");
    root.replaceChildren();
    if (!present.length) {
      const empty = document.createElement("p");
      empty.className = "qr-empty";
      empty.textContent = "No members marked present yet today.";
      root.append(empty);
      return;
    }
    present.sort((a,b)=>fullName(a).localeCompare(fullName(b))).forEach(member => {
      const row = document.createElement("div");
      row.className = "qr-present-row";
      const name = document.createElement("strong");
      name.textContent = fullName(member);
      const id = document.createElement("span");
      id.textContent = member.id;
      const status = document.createElement("b");
      status.textContent = "PRESENT";
      row.append(name,id,status);
      root.append(row);
    });
  };
  const setMessage = value => { $("scan-message").textContent = value; };
  const startScanner = async ({ automatic = false } = {}) => {
    if (scanner?.isScanning || $("start-scan").disabled) return;
    if (!window.Html5Qrcode) { setMessage("QR scanner library did not load. Refresh the page and try again."); return; }
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setMessage("Camera scanning requires HTTPS or localhost and a supported browser."); return; }
    $("start-scan").disabled = true;
    setMessage(automatic ? "Reopening camera for the next member…" : "Starting camera…");
    try {
      scanner = new Html5Qrcode("qr-reader", { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      const cameras = await Html5Qrcode.getCameras();
      if (!cameras.length) throw new Error("No camera was found on this device.");
      const preferred = cameras.find(camera => /back|rear|environment/i.test(camera.label)) || cameras[cameras.length-1];
      await scanner.start(preferred.id, {
        fps: 15,
        aspectRatio: 1.0,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        videoConstraints: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }
      }, handleScan, () => {});
      $("stop-scan").disabled = false;
      setMessage("Smart scan is active. QR codes can be small, tilted, or anywhere in the camera view.");
    } catch(error) {
      scanner = null;
      $("start-scan").disabled = false;
      $("stop-scan").disabled = true;
      setMessage(error.message || "Could not start camera. Check browser camera permission.");
    }
  };
  const stopScanner = async () => {
    if (!scanner) return;
    try { if (scanner.isScanning) await scanner.stop(); await scanner.clear(); }
    catch (error) { console.warn("QR scanner stop failed",error); }
    scanner = null;
    $("start-scan").disabled = false;
    $("stop-scan").disabled = true;
  };
  const showMember = member => {
    selectedMember = member;
    const attendance = readAttendance();
    const alreadyPresent = attendance[member.id] === "present";
    $("confirm-name").textContent = fullName(member);
    $("confirm-member-id").textContent = member.id;
    const photo = $("confirm-photo");
    photo.replaceChildren();
    if (member.photo) {
      const image = document.createElement("img");
      image.src = member.photo.startsWith("http") ? member.photo : "../" + member.photo.replace(/^\.\//, "");
      image.alt = fullName(member);
      image.onerror = () => { photo.textContent = "👤"; };
      photo.append(image);
    } else photo.textContent = "👤";
    const details = $("confirm-details");
    details.replaceChildren();
    [["Address",member.address],["Position",member.position],["Membership status",member.status || "Active"],["Member ID",member.id]].forEach(([label,value]) => {
      const item = document.createElement("div"); item.className = "qr-confirm-field";
      const caption = document.createElement("span"); caption.textContent = label;
      const valueNode = document.createElement("strong"); valueNode.textContent = value || "—";
      item.append(caption,valueNode); details.append(item);
    });
    $("confirm-status").textContent = alreadyPresent ? "✓ PRESENT — already marked present today." : "Not yet marked present today.";
    $("confirm-status").classList.toggle("is-present", alreadyPresent);
    $("mark-present").hidden = alreadyPresent;
    $("mark-present").textContent = "Set as Present";
    $("member-confirm").hidden = false;
  };
  const handleScan = async decodedText => {
    if (processing || selectedMember) return;
    processing = true;
    await stopScanner();
    const scannedValue = decodedText.trim();
    const legacyMatch = /^GUFA\\|([A-Za-z0-9-]+)$/.exec(scannedValue);
    let memberId = legacyMatch?.[1] || null;
    if (!memberId) {
      try {
        const scannedUrl = new URL(scannedValue);
        const profileMatch = /^\\/Lambaklad\\/profiles\\/([A-Za-z0-9-]+)\\/?$/.exec(scannedUrl.pathname);
        memberId = profileMatch?.[1] || null;
      } catch { /* Not a URL. */ }
    }
    const member = memberId ? members.find(item => item.id === memberId) : null;
    if (!member) {
      setMessage("QR code not recognized as a GUFA member code. Start scanning again.");
      processing = false;
      return;
    }
    if (member.status !== "Active") {
      setMessage(`${fullName(member)} is ${member.status || "not active"} and cannot be marked present here.`);
      processing = false;
      return;
    }
    showMember(member);
    setMessage("Member identified. Verify the name and confirm attendance.");
  };
  $("start-scan").addEventListener("click", () => startScanner());
  $("stop-scan").addEventListener("click", async () => { await stopScanner(); setMessage("Camera stopped."); });
  $("cancel-confirm").addEventListener("click", () => {
    $("member-confirm").hidden = true;
    selectedMember = null;
    processing = false;
    setMessage("Ready to scan another member.");
    startScanner({ automatic: true });
  });
  $("mark-present").addEventListener("click", () => {
    if (!selectedMember) return;
    if (localStorage.getItem(lockKey) === "true") {
      $("confirm-status").textContent = "Today's attendance is locked. Unlock it on the Fish Share page before marking attendance.";
      $("mark-present").hidden = true;
      return;
    }
    const attendance = readAttendance();
    if (attendance[selectedMember.id] === "present") {
      $("confirm-status").textContent = "This member is already marked PRESENT today.";
    } else {
      attendance[selectedMember.id] = "present";
      localStorage.setItem(storageKey,JSON.stringify(attendance));
      $("confirm-status").textContent = "✓ PRESENT — attendance successfully recorded.";
      $("confirm-status").classList.add("is-present");
      setMessage(`${fullName(selectedMember)} marked Present.`);
    }
    renderPresent();
    $("mark-present").hidden = true;
  });
  $("today-label").textContent = new Date().toLocaleDateString("en-PH",{weekday:"long",year:"numeric",month:"long",day:"numeric"});
  if (!members.length) setMessage("GUFA member masterlist could not be loaded.");
  renderPresent();
  window.addEventListener("pagehide", () => { if (scanner?.isScanning) scanner.stop(); });
})();