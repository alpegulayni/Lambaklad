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
      const JsPDF = window.jspdf?.jsPDF;
      if (!JsPDF) {
        window.alert("PDF export is not available. Please check your internet connection and try again.");
        return;
      }

      const renderedRows = Array.from(tbody.querySelectorAll("tr.member-data-row"));
      const exportRows = renderedRows.map(row => {
        const cells = row.querySelectorAll("td");
        return [
          cells[0]?.textContent.trim() === "—" ? "" : cells[0]?.textContent.trim() || "",
          cells[1]?.textContent.trim() === "—" ? "" : cells[1]?.textContent.trim() || "",
          cells[3]?.textContent.trim() || "",
          "",
          ""
        ];
      });

      const doc = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const rowsPerPage = Math.ceil(exportRows.length / 3) || 1;
      const pageTitle = "GUFA MEMBER MASTERLIST";
      const pageSubtitle = "GUINACOT UNITED FISHERMEN'S ASSOCIATION";
      const today = new Date().toLocaleDateString("en-PH", {
        year: "numeric", month: "long", day: "numeric"
      });

      for (let pageIndex = 0; pageIndex < 3; pageIndex++) {
        if (pageIndex > 0) doc.addPage();
        const start = pageIndex * rowsPerPage;
        const pageRows = exportRows.slice(start, start + rowsPerPage);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(13);
        doc.text(pageTitle, 14, 16);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.text(pageSubtitle, 14, 22);
        doc.text(`Printed: ${today}`, 196, 16, { align: "right" });
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text(`Page ${pageIndex + 1} of 3`, 196, 22, { align: "right" });

        doc.autoTable({
          startY: 29,
          head: [["LNAME", "FNAME", "STATUS", "SIGNATURE", "PROXY NAME"]],
          body: pageRows,
          theme: "grid",
          margin: { left: 14, right: 14, top: 29, bottom: 14 },
          tableWidth: 182,
          styles: {
            font: "helvetica",
            fontSize: 8,
            textColor: [25, 35, 48],
            lineColor: [105, 115, 125],
            lineWidth: 0.2,
            cellPadding: 2.1,
            minCellHeight: 12,
            valign: "middle",
            overflow: "linebreak"
          },
          headStyles: {
            fillColor: [29, 42, 56],
            textColor: [255, 255, 255],
            fontStyle: "bold",
            halign: "center",
            minCellHeight: 9
          },
          columnStyles: {
            0: { cellWidth: 36, fontStyle: "bold" },
            1: { cellWidth: 32 },
            2: { cellWidth: 24, halign: "center" },
            3: { cellWidth: 48 },
            4: { cellWidth: 42 }
          },
          didDrawPage: () => {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(110, 120, 130);
            doc.text("GUFA • Member Masterlist", 14, 287);
          }
        });
      }

      doc.save("GUFA-Member-Masterlist.pdf");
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
