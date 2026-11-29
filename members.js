(() => {
  const config = window.GUFA_SCHEDULE;
  if (!config?.members) return;

  // The JavaScript datasource is the single source of truth. This page is read-only.
  const fullName = member => [member.firstName, member.lastName].filter(Boolean).join(" ");
  const members = config.members.map(member => ({ ...member }));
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

  const render = () => {
    syncFiltersToUrl();
    const query = document.getElementById("member-search").value.trim().toLowerCase();
    const statusFilters = checkedValues("status");
    const addressFilters = checkedValues("address");
    const filtered = members.filter(member =>
      `${member.firstName || ""} ${member.lastName || ""}`.toLowerCase().includes(query) &&
      (!statusFilters.length || statusFilters.includes(member.status || "Active")) &&
      (!addressFilters.length || addressFilters.some(value => value === "Unassigned" ? !member.address : member.address === value))
    );
    filtered.sort((a,b) => {
      const av = a[sortKey] || "";
      const bv = b[sortKey] || "";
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
      const firstName = document.createElement("td");
      firstName.textContent = member.firstName || "—";
      const lastName = document.createElement("td");
      lastName.textContent = member.lastName || "—";

      const address = document.createElement("td");
      address.textContent = member.address || "—";
      const status = document.createElement("td");
      const normalizedStatus = (member.status || "Active").toLowerCase();
      const statusLabel = document.createElement("span");
      statusLabel.className = `member-status-label ${normalizedStatus}`;
      statusLabel.textContent = member.status || "Active";
      status.append(statusLabel);

      firstName.className = "member-name-col fname-col";
      lastName.className = "member-name-col lname-col";
      row.append(lastName, firstName, address, status);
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
          cells[1]?.textContent.trim() === "—" ? "" : cells[1]?.textContent.trim() || "",
          cells[3]?.textContent.trim() || "",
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
      const colWidths = [28, 82, 78, 60, 140, 127];
      const headers = ["NO.", "LNAME", "FNAME", "STATUS", "SIGNATURE", "PROXY NAME"];
      const rowsPerPage = Math.ceil(rows.length / 4) || 1;

      for (let pageIndex = 0; pageIndex < 4; pageIndex++) {
        const pageRows = rows.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage)
          .map((row, rowIndex) => [String(pageIndex * rowsPerPage + rowIndex + 1), ...row]);
        const ops = [];
        const text = (x, y, value, size=9, bold=false, color="0.10 0.15 0.21") => {
          ops.push(`${color} rg BT /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfEscape(value)}) Tj ET`);
        };
        const line = (x1,y1,x2,y2) => ops.push(`0 0 0 RG 0.75 w ${x1} ${y1} m ${x2} ${y2} l S`);
        text(left, 805, "GUFA MEMBER MASTERLIST", 14, true, "0.09 0.15 0.22");
        text(left, 790, "GUINACOT UNITED FISHERMEN'S ASSOCIATION", 8, false, "0.34 0.40 0.47");
        if (pageIndex === 0) text(left, 770, "Attendance Date: __________________", 9, true, "0.20 0.27 0.35");
        text(500, 790, `Page ${pageIndex+1} of 4`, 8, true, "0.20 0.27 0.35");

        const tableTop = 748, headerH = 25, rowH = 21;
        let x = left;
        ops.push(`0.11 0.16 0.22 rg ${left} ${tableTop-headerH} ${tableWidth} ${headerH} re f`);
        headers.forEach((h,i) => {
          text(x+5, tableTop-16, h, 7.2, true, "1 1 1");
          x += colWidths[i];
        });
        line(left, tableTop-headerH, left+tableWidth, tableTop-headerH);
        pageRows.forEach((row,ri) => {
          const top = tableTop-headerH-ri*rowH;
          const bottom = top-rowH;
          if (ri%2===1) ops.push(`0.95 0.96 0.97 rg ${left} ${bottom} ${tableWidth} ${rowH} re f`);
          x=left;
          row.forEach((value,ci) => {
            const maxChars = ci===4 || ci===5 ? 27 : (ci===0 ? 5 : 22);
            const display = ascii(value).length > maxChars ? ascii(value).slice(0,maxChars-1)+"…" : ascii(value);
            text(x+5, bottom+7, display, 8, ci===1 || ci===0, "0.10 0.14 0.19");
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
        text(left, 24, "GUFA - Member Masterlist", 7, false, "0.42 0.47 0.53");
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
      objects[pagesId-1] = `<< /Type /Pages /Kids [${pageIds.map(id=>`${id} 0 R`).join(" ")}] /Count 3 >>`;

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
