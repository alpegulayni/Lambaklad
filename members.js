(() => {
  const config = window.GUFA_SCHEDULE;
  if (!config?.members) return;

  // The JavaScript datasource is the single source of truth. This page is read-only.
  const fullName = member => [member.firstName, member.lastName].filter(Boolean).join(" ");
  const members = config.members.map(member => ({ ...member }));
  const buildQrCardFile = async (qrRoot, logoUrl, maskedName, fileName) => {
    const source = qrRoot.querySelector("canvas, img");
    if (!source) throw new Error("QR image is not ready yet.");
    const size = 900, qrSize = 760, top = 40;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = 1030;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#d9dcdf";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(12, 12, size - 24, canvas.height - 24, 38);
    ctx.stroke();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, (size - qrSize) / 2, top, qrSize, qrSize);
    const logo = new Image();
    logo.src = logoUrl;
    try { await logo.decode(); } catch { /* QR remains shareable if logo cannot load. */ }
    if (logo.complete && logo.naturalWidth) {
      const logoSize = 126, x = (size - logoSize) / 2, y = top + (qrSize - logoSize) / 2;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(x - 14, y - 14, logoSize + 28, logoSize + 28, 24);
      ctx.fill();
      ctx.drawImage(logo, x, y, logoSize, logoSize);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = "#292d30";
    ctx.font = "bold 52px Arial";
    ctx.fillText(maskedName, size / 2, 885);
    ctx.fillStyle = "#858b90";
    ctx.font = "bold 24px Arial";
    ctx.fillText("GUFA MEMBER PROFILE", size / 2, 940);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Could not create the QR image.");
    return new File([blob], fileName, { type: "image/png" });
  };
  const shareQrImage = async (qrRoot, logoUrl, maskedName, fileName, button) => {
    const original = button.textContent;
    try {
      const file = await buildQrCardFile(qrRoot, logoUrl, maskedName, fileName);
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({ files: [file] });
        return;
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
      button.textContent = "QR image downloaded";
    } catch (error) {
      if (error?.name !== "AbortError") {
        button.textContent = "Unable to share QR image";
        console.error("QR image sharing failed", error);
      }
    }
    window.setTimeout(() => { button.textContent = original; }, 2400);
  };

  let sortKey = "lastName";
  let sortDirection = "asc";
  const page = "members";
  const pages = {
    schedule: document.getElementById("schedule-page"),
    members: document.getElementById("members-page")
  };
  Object.entries(pages).forEach(([key, el]) => { if (el) el.hidden = key !== page; });
  const footer = document.getElementById("schedule-footer");
  if (footer) footer.hidden = page !== "schedule";

  const pageTitle = document.getElementById("page-title");
  if (pageTitle) pageTitle.textContent = page === "members" ? "👥 MEMBER MASTERLIST" : "⚓ BANTAY SCHEDULE";
  document.querySelectorAll(".nav-link").forEach(link => link.classList.toggle("active", link.dataset.page === page));

  const tbody = document.getElementById("members-table-body");
  if (!tbody) return;

  const filterControls = {
    q: document.getElementById("member-search"),
    status: document.getElementById("member-status-filter"),
    address: document.getElementById("member-address-filter")
  };
  const checkedValues = key => Array.from(filterControls[key].querySelectorAll('input[type="checkbox"]:checked')).map(input => input.value);
  const updateFilterSummary = key => {
    const dropdown = filterControls[key];
    const selected = checkedValues(key);
    const total = dropdown.querySelectorAll('input[type="checkbox"]').length;
    const label = dropdown.querySelector(".filter-selection-count");
    if (label) label.textContent = selected.length === 0 ? "All" : selected.length === total ? "All selected" : `${selected.length} selected`;
    const toggle = dropdown.querySelector('[data-filter-action="toggle"]');
    if (toggle) toggle.textContent = selected.length === total && total > 0 ? "Deselect all" : "Select all";
  };
  // Close filter menus when the user clicks anywhere outside them.
  document.addEventListener("click", event => {
    if (!event.target.closest(".member-filter-dropdown")) {
      document.querySelectorAll(".member-filter-dropdown[open]").forEach(dropdown => { dropdown.open = false; });
    }
  });
  // Keep only one filter menu open at a time; Escape closes the open menu.
  Object.values(filterControls).filter(control => control?.classList.contains("member-filter-dropdown")).forEach(dropdown => {
    dropdown.addEventListener("toggle", () => {
      if (dropdown.open) {
        document.querySelectorAll(".member-filter-dropdown[open]").forEach(other => {
          if (other !== dropdown) other.open = false;
        });
      }
    });
    dropdown.addEventListener("keydown", event => {
      if (event.key === "Escape") dropdown.open = false;
    });
  });
  ["status", "address"].forEach(key => {
    const dropdown = filterControls[key];
    dropdown.querySelectorAll('input[type="checkbox"]').forEach(input => input.addEventListener("change", () => { updateFilterSummary(key); render(); }));
    dropdown.querySelectorAll("[data-filter-action]").forEach(button => button.addEventListener("click", () => {
      const checkboxes = Array.from(dropdown.querySelectorAll('input[type="checkbox"]'));
      const allSelected = checkboxes.length > 0 && checkboxes.every(input => input.checked);
      checkboxes.forEach(input => { input.checked = !allSelected; });
      updateFilterSummary(key);
      render();
    }));
  });
  const readFiltersFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    if (filterControls.q) filterControls.q.value = params.get("q") || "";
    ["status", "address"].forEach(key => {
      const selected = new Set((params.get(key) || "").split(",").filter(Boolean));
      filterControls[key]?.querySelectorAll('input[type="checkbox"]').forEach(input => { input.checked = selected.has(input.value); });
    });
  };
  const syncFiltersToUrl = () => {
    const url = new URL(window.location.href);
    const values = {
      q: filterControls.q?.value.trim() || "",
      status: checkedValues("status").join(","),
      address: checkedValues("address").join(",")
    };
    Object.entries(values).forEach(([key, value]) => {
      if (!value) url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    });
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  };
  readFiltersFromUrl();
  ["status", "address"].forEach(updateFilterSummary);


  let selectedMemberId = null;
  const profileOverlay = document.createElement("div");
  profileOverlay.className = "member-profile-overlay";
  profileOverlay.hidden = true;
  profileOverlay.innerHTML = `<section class="member-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="member-profile-name">
    <button type="button" class="member-profile-close" aria-label="Close profile">×</button>
    <div class="member-profile-top"><div class="member-profile-photo" id="profile-photo"></div><div><span class="member-profile-kicker">GUFA MEMBER PROFILE</span><h2 id="member-profile-name"></h2><span id="profile-member-id" class="member-profile-id"></span></div></div>
    <div class="member-profile-details" id="profile-details"></div>
    <div class="member-profile-actions"><a id="profile-attendance" href="#"><span class="profile-action-icon" aria-hidden="true">▤</span><span>View Attendance</span></a><a id="profile-schedule" href="#" hidden><span class="profile-action-icon" aria-hidden="true">⚓</span><span>View Bantay Schedule</span></a><button type="button" id="profile-share"><span class="profile-action-icon" aria-hidden="true">↗</span><span>Share Profile</span></button><button type="button" class="member-profile-close-secondary"><span class="profile-action-icon" aria-hidden="true">×</span><span>Close</span></button></div>
    <div class="member-profile-qr"><div class="member-profile-qr-frame"><div id="profile-qr"></div><img class="member-profile-qr-logo" src="favicon.svg" alt="" aria-hidden="true"></div><strong id="profile-qr-name"></strong><small>GUFA MEMBER PROFILE</small><button type="button" id="profile-qr-share" class="member-profile-qr-share">Share to Messenger</button></div>
  </section>`;
  document.body.append(profileOverlay);
  const closeProfile = () => { profileOverlay.hidden = true; document.body.classList.remove("member-profile-open"); };
  profileOverlay.querySelectorAll(".member-profile-close,.member-profile-close-secondary").forEach(button => button.addEventListener("click", closeProfile));
  profileOverlay.addEventListener("click", event => { if (event.target === profileOverlay) closeProfile(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !profileOverlay.hidden) closeProfile(); });
  const openProfile = member => {
    document.getElementById("member-profile-name").textContent = fullName(member);
    document.getElementById("profile-member-id").textContent = member.id;
    const photo = document.getElementById("profile-photo");
    photo.replaceChildren();
    if (member.photo) {
      const image = document.createElement("img");
      image.src = member.photo.startsWith("http") ? member.photo : member.photo.replace(/^assets\//, "assets/");
      image.alt = fullName(member);
      image.onerror = () => { photo.textContent = "👤"; };
      photo.append(image);
    } else photo.textContent = "👤";
    const details = document.getElementById("profile-details");
    details.replaceChildren();
    const fields = [["First name",member.firstName],["Last name",member.lastName],["Nickname",member.nickname],["Address",member.address],["Status",member.status || "Active"],["Position",member.position],["Member ID",member.id]];
    fields.forEach(([label,value]) => {
      const item = document.createElement("div"); item.className = "member-profile-field";
      const caption = document.createElement("span"); caption.textContent = label;
      const valueNode = document.createElement("strong"); valueNode.textContent = value || "—";
      item.append(caption,valueNode); details.append(item);
    });
    const attendanceLink = document.getElementById("profile-attendance");
    attendanceLink.href = `attendance/?member=${encodeURIComponent(member.id)}`;
    const scheduleLink = document.getElementById("profile-schedule");
    const hasSchedule = (config.teams || []).some(team => team.includes(member.id));
    scheduleLink.hidden = !hasSchedule;
    scheduleLink.href = hasSchedule ? `schedule/?member=${encodeURIComponent(member.id)}` : "#";
    const qr = document.getElementById("profile-qr"); qr.replaceChildren();
    const profileQrUrl = new URL("profiles/" + encodeURIComponent(member.id) + "/", "https://alpegulayni.github.io/Lambaklad/").href;
    const displayName = fullName(member).replace(/\\s+/g, " ").trim();
    const maskedName = displayName.length <= 5
      ? (displayName.length <= 2 ? displayName : displayName[0] + "......" + displayName.slice(-1))
      : displayName.slice(0, 3) + "......" + displayName.slice(-2);
    document.getElementById("profile-qr-name").textContent = maskedName;
    if (window.QRCode) new QRCode(qr,{text:profileQrUrl,width:420,height:420,colorDark:"#050505",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.H});
    else qr.textContent = "QR generator unavailable";
    document.getElementById("profile-qr-share").onclick = () => {
      shareQrImage(qr, document.querySelector(".member-profile-qr-logo").src, maskedName, `GUFA-QR-${member.id}.png`, document.getElementById("profile-qr-share"));
    };
    profileOverlay.hidden = false;
    document.body.classList.add("member-profile-open");
  };
  const shareOverlay = document.createElement("div");
  shareOverlay.className = "member-share-overlay";
  shareOverlay.hidden = true;
  shareOverlay.innerHTML = `<section class="member-share-dialog" role="dialog" aria-modal="true" aria-labelledby="member-share-title">
    <button type="button" class="member-share-close" aria-label="Close">×</button>
    <span class="member-profile-kicker">GUFA MEMBER PROFILE</span>
    <h2 id="member-share-title">Share member profile</h2>
    <p>Copy this link and paste it into Messenger, email, or anywhere you want to share it.</p>
    <div class="member-share-link-row"><input id="member-share-url" type="text" readonly aria-label="Member profile link"><button type="button" id="member-share-copy">Copy link</button></div>
    <button type="button" id="member-share-messenger" class="member-share-messenger">Share via Messenger</button>
    <small id="member-share-feedback" role="status" aria-live="polite"></small>
  </section>`;
  document.body.append(shareOverlay);
  const closeShare = () => { shareOverlay.hidden = true; };
  shareOverlay.querySelector(".member-share-close").addEventListener("click", closeShare);
  shareOverlay.addEventListener("click", event => { if (event.target === shareOverlay) closeShare(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !shareOverlay.hidden) closeShare(); });
  document.getElementById("profile-share").addEventListener("click", () => {
    if (!selectedMemberId) return;
    const shareUrl = new URL("profiles/" + encodeURIComponent(selectedMemberId) + "/", document.baseURI).href;
    document.getElementById("member-share-url").value = shareUrl;
    document.getElementById("member-share-feedback").textContent = "";
    shareOverlay.hidden = false;
    document.getElementById("member-share-url").focus();
    document.getElementById("member-share-url").select();
  });
  document.getElementById("member-share-messenger").addEventListener("click", async () => {
    const input = document.getElementById("member-share-url");
    const feedback = document.getElementById("member-share-feedback");
    const shareUrl = input.value;
    if (!shareUrl) return;
    if (!navigator.share) {
      feedback.textContent = "Your browser does not support mobile sharing. Copy the link and paste it into Messenger.";
      input.focus();
      input.select();
      return;
    }
    try {
      await navigator.share({
        title: "GUFA Member Profile",
        text: "View this GUFA member profile:",
        url: shareUrl
      });
      feedback.textContent = "Share sheet opened. Select Messenger to send the profile link.";
    } catch (error) {
      if (error?.name !== "AbortError") {
        feedback.textContent = "Unable to open sharing. Please copy the link and share it in Messenger.";
      }
    }
  });
  document.getElementById("member-share-copy").addEventListener("click", async () => {
    const input = document.getElementById("member-share-url");
    const feedback = document.getElementById("member-share-feedback");
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(input.value);
      } else {
        input.focus();
        input.select();
        if (!document.execCommand("copy")) throw new Error("Copy command was unavailable");
      }
      feedback.textContent = "Link copied. You can paste it anywhere.";
    } catch {
      input.focus();
      input.select();
      feedback.textContent = "Select the link above and copy it manually.";
    }
  });


  const render = () => {
    syncFiltersToUrl();
    const query = document.getElementById("member-search").value.trim().toLowerCase();
    const statusFilters = checkedValues("status");
    const addressFilters = checkedValues("address");
    const filtered = members.filter(member =>
      `${member.firstName || ""} ${member.lastName || ""} ${member.nickname || ""}`.toLowerCase().includes(query) &&
      (!statusFilters.length || statusFilters.includes(member.status || "Active")) &&
      (!addressFilters.length || addressFilters.some(value => value === "Unassigned" ? !member.address : member.address === value))
    );
    filtered.sort((a,b) => {
      const av = sortKey === "name" ? fullName(a) : (a[sortKey] || "");
      const bv = sortKey === "name" ? fullName(b) : (b[sortKey] || "");
      return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" }) * (sortDirection === "asc" ? 1 : -1);
    });
    document.querySelectorAll("[data-member-sort]").forEach(button => {
      const active = button.dataset.memberSort === sortKey;
      button.setAttribute("aria-sort", active ? (sortDirection === "asc" ? "ascending" : "descending") : "none");
      button.querySelector(".sort-indicator").textContent = active ? (sortDirection === "asc" ? "▲" : "▼") : "↕";
    });
    document.getElementById("members-count").textContent = `${filtered.length} of ${members.length} members`;
    tbody.replaceChildren();

    filtered.forEach(member => {
      const row = document.createElement("tr");
      const name = document.createElement("td");
      name.className = "member-full-name-cell";
      name.textContent = fullName(member) || "—";

      const address = document.createElement("td");
      address.textContent = member.address || "—";
      const status = document.createElement("td");
      status.className = "member-status-cell";
      const normalizedStatus = (member.status || "Active").toLowerCase();
      const statusLabel = document.createElement("span");
      statusLabel.className = `member-status-label ${normalizedStatus}`;
      statusLabel.textContent = member.status || "Active";
      status.append(statusLabel);

      const action = document.createElement("td");
      action.className = "member-action-cell";
      const viewProfile = document.createElement("button");
      viewProfile.type = "button";
      viewProfile.className = "member-view-profile-button";
      viewProfile.textContent = "View";
      viewProfile.setAttribute("aria-label", `View profile for ${fullName(member)}`);
      viewProfile.addEventListener("click", event => { event.stopPropagation(); selectedMemberId = member.id; openProfile(member); });
      action.append(viewProfile);

      row.append(name, address, status, action);
      row.classList.add("member-data-row");
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.setAttribute("aria-label", `Select ${fullName(member)}`);
      row.setAttribute("aria-pressed", String(member.id === selectedMemberId));
      if (member.id === selectedMemberId) row.classList.add("is-selected");

      const selectRow = () => {
        selectedMemberId = member.id;
        tbody.querySelectorAll(".member-data-row").forEach(item => {
          const isSelected = item.dataset.memberId === selectedMemberId;
          item.classList.toggle("is-selected", isSelected);
          item.setAttribute("aria-pressed", String(isSelected));
        });
        // Row selection only highlights the row; the View button opens the profile.
      };
      row.dataset.memberId = member.id;
      row.addEventListener("click", selectRow);
      row.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectRow();
        }
      });
      tbody.append(row);
    });
  };

  document.querySelectorAll("[data-member-sort]").forEach(button => {
    button.addEventListener("click", () => {
      const key = button.dataset.memberSort;
      if (sortKey === key) {
        sortDirection = sortDirection === "asc" ? "desc" : "asc";
      } else {
        sortKey = key;
        sortDirection = "asc";
      }
      render();
    });
  });


  // Discreet masterlist PDF export. Uses the exact currently rendered row order.
  const pdfExportButton = document.getElementById("secret-pdf-export");
  if (pdfExportButton) {
    const passwordModal = document.getElementById("pdf-password-modal");
    const passwordForm = document.getElementById("pdf-password-form");
    const passwordInput = document.getElementById("pdf-export-password");
    const passwordError = document.getElementById("pdf-password-error");
    const closePasswordModal = () => {
      passwordModal.hidden = true;
      passwordForm.reset();
      passwordError.hidden = true;
    };

    pdfExportButton.addEventListener("click", () => {
      passwordModal.hidden = false;
      passwordError.hidden = true;
      passwordInput.focus();
    });
    document.getElementById("pdf-password-close").addEventListener("click", closePasswordModal);
    passwordModal.addEventListener("click", event => {
      if (event.target === passwordModal) closePasswordModal();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !passwordModal.hidden) closePasswordModal();
    });

    passwordForm.addEventListener("submit", event => {
      event.preventDefault();
      if (passwordInput.value !== "gufa") {
        passwordError.hidden = false;
        passwordInput.setAttribute("aria-invalid", "true");
        passwordInput.focus();
        return;
      }
      passwordError.hidden = true;
      closePasswordModal();
      downloadMasterlistPdf();
    });

    function downloadMasterlistPdf() {
      // Build a small, dependency-free PDF so export works even when CDNs are blocked.
      const renderedRows = Array.from(tbody.querySelectorAll("tr.member-data-row"));
      const rows = renderedRows.map(row => {
        const cells = row.querySelectorAll("td");
        return [
          cells[0]?.textContent.trim() === "—" ? "" : cells[0]?.textContent.trim() || "",
          cells[1]?.textContent.trim() || "",
          "",
          ""
        ];
      });

      const ascii = value => String(value ?? "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\x20-\x7E]/g, "");
      const pdfEscape = value => ascii(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      const pages = [];
      const pageWidth = 595.28, pageHeight = 841.89;
      const left = 40, right = 40, tableWidth = pageWidth - left - right;
      const colWidths = [28, 160, 90, 150, 127];
      const headers = ["NO.", "NAME", "ADDRESS", "SIGNATURE", "PROXY NAME"];
      const rowsPerPage = Math.ceil(rows.length / 4) || 1;

      for (let pageIndex = 0; pageIndex < 4; pageIndex++) {
        const pageRows = rows.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage)
          .map((row, rowIndex) => [String(pageIndex * rowsPerPage + rowIndex + 1), ...row]);
        const ops = [];
        const text = (x, y, value, size=9, bold=false, color="0.10 0.15 0.21") => {
          ops.push(`${color} rg BT /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfEscape(value)}) Tj ET`);
        };
        const line = (x1,y1,x2,y2) => ops.push(`0 0 0 RG 1.25 w ${x1} ${y1} m ${x2} ${y2} l S`);
        text(left, 805, "GUFA MEMBER MASTERLIST", 14, true, "0.09 0.15 0.22");
        text(left, 790, "GUINACOT UNITED FISHERMEN'S ASSOCIATION", 8, false, "0.34 0.40 0.47");
        if (pageIndex === 0) text(left, 770, "Attendance Date: __________________", 9, true, "0.20 0.27 0.35");
        text(500, 790, `Page ${pageIndex+1} of 4`, 8, true, "0.20 0.27 0.35");

        const tableTop = 748, headerH = 30, rowH = 28;
        let x = left;
        ops.push(`0.11 0.16 0.22 rg ${left} ${tableTop-headerH} ${tableWidth} ${headerH} re f`);
        headers.forEach((h,i) => {
          text(x+5, tableTop-19, h, 8.5, true, "1 1 1");
          x += colWidths[i];
        });
        line(left, tableTop-headerH, left+tableWidth, tableTop-headerH);
        pageRows.forEach((row,ri) => {
          const top = tableTop-headerH-ri*rowH;
          const bottom = top-rowH;
          x=left;
          row.forEach((value,ci) => {
            const maxChars = ci===3 || ci===4 ? 27 : (ci===0 ? 5 : 30);
            const display = ascii(value).length > maxChars ? ascii(value).slice(0,maxChars-1)+"…" : ascii(value);
            text(x+5, bottom+9, display, 10, ci===1 || ci===0, "0 0 0");
            x += colWidths[ci];
          });
          line(left,bottom,left+tableWidth,bottom);
        });
        let xx=left;
        [0,...colWidths].forEach((w,idx) => {
          if(idx>0) xx += w;
          line(xx,tableTop,xx,tableTop-headerH-pageRows.length*rowH);
        });
        line(left,tableTop,left+tableWidth,tableTop);
        text(left, 18, "GUFA - Member Masterlist", 7, false, "0.42 0.47 0.53");
        pages.push(ops.join("\n"));
      }

      const objects = [];
      const add = body => { objects.push(body); return objects.length; };
      const catalogId = add("<< /Type /Catalog /Pages 2 0 R >>");
      const pagesId = add("");
      const fontRegularId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
      const fontBoldId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
      const pageIds = [];
      pages.forEach(content => {
        const stream = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
        const contentId = add(stream);
        const pageId = add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`);
        pageIds.push(pageId);
      });
      objects[pagesId-1] = `<< /Type /Pages /Kids [${pageIds.map(id=>`${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

      let pdf = "%PDF-1.4\n";
      const offsets=[0];
      objects.forEach((obj,i) => {
        offsets.push(pdf.length);
        pdf += `${i+1} 0 obj\n${obj}\nendobj\n`;
      });
      const xrefOffset=pdf.length;
      pdf += `xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
      for(let i=1;i<offsets.length;i++) pdf += `${String(offsets[i]).padStart(10,"0")} 00000 n \n`;
      pdf += `trailer\n<< /Size ${objects.length+1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

      const blob = new Blob([pdf], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "GUFA-Member-Masterlist.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  }

  const searchControl = document.getElementById("member-search");
  if (searchControl) searchControl.addEventListener("input", render);
  ["member-status-filter", "member-address-filter"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", render);
  });
  window.addEventListener("popstate", () => {
    readFiltersFromUrl();
    render();
  });
  render();
})();
