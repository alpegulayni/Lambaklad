(() => {
  const schedule = window.GUFA_SCHEDULE;
  const root = document.getElementById("fish-share-order");
  if (!schedule || !root) return;

  const memberById = new Map(schedule.members.map(member => [member.id, member]));
  const fullName = member => [member.firstName, member.lastName].filter(Boolean).join(" ");
  const today = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  };
  const parseDate = value => {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  };
  const toDateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const addDays = (date, amount) => {
    const next = new Date(date);
    next.setDate(next.getDate() + amount);
    return next;
  };
  const maintenance = schedule.maintenance || { enabled: false };
  const isPaused = date => maintenance.enabled && maintenance.startDate && maintenance.endDate &&
    toDateKey(date) >= maintenance.startDate && toDateKey(date) <= maintenance.endDate;
  const groupFor = date => {
    const anchor = parseDate(schedule.rotationAnchor);
    const direction = date >= anchor ? 1 : -1;
    let activeDays = 0;
    for (let dateCursor = new Date(anchor); direction > 0 ? dateCursor < date : dateCursor > date; dateCursor = addDays(dateCursor, direction)) {
      if (!isPaused(dateCursor)) activeDays += direction;
    }
    return ((schedule.rotationAnchorGroup - 1 + ((activeDays % schedule.teams.length + schedule.teams.length) % schedule.teams.length)) % schedule.teams.length) + 1;
  };

  const dateKey = toDateKey(today());
  const storageKey = `gufa-fish-share-attendance:${dateKey}`;
  const lockStorageKey = `gufa-fish-share-attendance-locked:${dateKey}`;
  let isLocked = localStorage.getItem(lockStorageKey) === "true";
  const readAttendance = () => {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  };
  let attendance = readAttendance();
  // Fish-share starts with the Bantay group immediately before today's current group.
  let selectedPosition = (groupFor(today()) - 2 + schedule.teams.length) % schedule.teams.length;

  const saveAttendance = () => {
    localStorage.setItem(storageKey, JSON.stringify(attendance));
    render();
  };
  const create = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  const modalElement = create("div", "modal fade fish-share-modal");
  modalElement.tabIndex = -1;
  modalElement.setAttribute("aria-hidden", "true");
  modalElement.innerHTML = `
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title"></h5>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body"></div>
        <div class="modal-footer"></div>
      </div>
    </div>`;
  document.body.append(modalElement);
  const modalTitle = modalElement.querySelector(".modal-title");
  const modalBody = modalElement.querySelector(".modal-body");
  const modalFooter = modalElement.querySelector(".modal-footer");
  const attendanceModal = window.bootstrap?.Modal
    ? window.bootstrap.Modal.getOrCreateInstance(modalElement)
    : null;
  const showModal = (title, body, actions = []) => {
    modalTitle.textContent = title;
    modalBody.replaceChildren(body);
    modalFooter.replaceChildren();
    actions.forEach(action => modalFooter.append(action));
    if (attendanceModal) attendanceModal.show();
  };
  const modalButton = (label, className, onClick) => {
    const button = create("button", className, label);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  };
  const lockToast = create("div", "fish-share-lock-toast");
  lockToast.setAttribute("role", "status");
  lockToast.setAttribute("aria-live", "polite");
  let lockToastTimer;
  const showLockToast = () => {
    lockToast.textContent = "🔒 Attendance is locked. Unlock it above to make changes.";
    lockToast.classList.add("is-visible");
    window.clearTimeout(lockToastTimer);
    lockToastTimer = window.setTimeout(() => lockToast.classList.remove("is-visible"), 2400);
  };

  const toolbar = create("section", "fish-share-attendance-toolbar");
  toolbar.setAttribute("aria-label", "Daily attendance controls");
  const summary = create("div", "fish-share-attendance-summary");
  const summaryText = create("div", "fish-share-attendance-counts");
  const lockControl = create("label", "fish-share-lock-control");
  const lockCheckbox = create("input", "fish-share-lock-checkbox");
  lockCheckbox.type = "checkbox";
  lockCheckbox.checked = isLocked;
  lockCheckbox.setAttribute("aria-label", "Lock attendance editing");
  const lockVisual = create("span", "fish-share-lock-switch");
  lockVisual.setAttribute("aria-hidden", "true");
  const lockIcon = create("span", "fish-share-lock-icon", isLocked ? "🔒" : "🔓");
  lockVisual.append(lockIcon);
  const lockText = create("span", "fish-share-lock-copy");
  const lockLabel = create("strong", "fish-share-lock-label", "Attendance lock");
  const lockStatus = create("small", "fish-share-lock-status", isLocked ? "Locked" : "Unlocked");
  lockText.append(lockLabel, lockStatus);
  lockControl.append(lockCheckbox, lockVisual, lockText);
  lockCheckbox.addEventListener("change", () => {
    isLocked = lockCheckbox.checked;
    localStorage.setItem(lockStorageKey, String(isLocked));
    render();
  });
  const clearButton = create("button", "fish-share-clear-button", "Clear today's attendance");
  clearButton.type = "button";
  clearButton.addEventListener("click", () => {
    if (isLocked) return;
    const content = create("div", "fish-share-clear-dialog");
    const description = create("p", "fish-share-modal-message", "Enter the GUFA password to continue. All Present / Absent marks saved for today will be permanently cleared.");
    const label = create("label", "form-label", "GUFA password");
    label.htmlFor = "fish-share-clear-password";
    const passwordInput = create("input", "form-control fish-share-modal-input");
    passwordInput.id = "fish-share-clear-password";
    passwordInput.type = "password";
    passwordInput.autocomplete = "current-password";
    passwordInput.placeholder = "Enter password";
    const error = create("div", "alert alert-danger fish-share-modal-error");
    error.hidden = true;
    error.setAttribute("role", "alert");
    error.textContent = "Incorrect password. Today's attendance was not cleared.";
    content.append(description, label, passwordInput, error);
    const cancel = modalButton("Cancel", "btn btn-outline-light", () => attendanceModal?.hide());
    const confirm = modalButton("Clear attendance", "btn btn-danger", () => {
      if (passwordInput.value !== "gufa") {
        error.hidden = false;
        passwordInput.focus();
        return;
      }
      localStorage.removeItem(storageKey);
      attendance = {};
      attendanceModal?.hide();
      render();
    });
    showModal("Clear today's attendance?", content, [cancel, confirm]);
    passwordInput.focus();
  });
  const primaryControls = create("div", "fish-share-attendance-primary");
  primaryControls.append(summaryText, lockControl);
  summary.append(clearButton, primaryControls);
  toolbar.append(summary);
  root.before(toolbar);
  toolbar.after(lockToast);

  const officials = [
    { title: "Swimmer/Pumpboat", ids: ["M055", "M050", "M060"] },
    { title: "GUFA Officials", ids: ["M009", "M049", "M046", "M038", "M048"] },
    { title: "Barangay Officials", ids: ["M047", "M052", "M094"] }
  ];

  const navigation = create("div", "fish-share-navigation");
  navigation.setAttribute("aria-label", "Navigate recipient groups");
  const previous = create("button", "fish-share-nav-button", "← Previous");
  previous.type = "button";
  const navStatus = create("span", "fish-share-nav-status");
  navStatus.setAttribute("aria-live", "polite");
  const next = create("button", "fish-share-nav-button", "Next →");
  next.type = "button";
  previous.addEventListener("click", () => {
    selectedPosition = (selectedPosition - 1 + schedule.teams.length + officials.length) % (schedule.teams.length + officials.length);
    render();
  });
  next.addEventListener("click", () => {
    selectedPosition = (selectedPosition + 1) % (schedule.teams.length + officials.length);
    render();
  });
  navigation.append(previous, navStatus, next);
  toolbar.after(navigation);

  let memberSearchQuery = "";
  const searchPanel = create("div", "fish-share-search");
  const searchIcon = create("span", "fish-share-search-icon", "⌕");
  searchIcon.setAttribute("aria-hidden", "true");
  const searchInput = create("input", "fish-share-search-input");
  searchInput.type = "search";
  searchInput.placeholder = "Search member by name...";
  searchInput.setAttribute("aria-label", "Search all fish-share members by name");
  searchInput.autocomplete = "off";
  const searchClear = create("button", "fish-share-search-clear", "Clear");
  searchClear.type = "button";
  searchClear.hidden = true;
  const searchCount = create("span", "fish-share-search-count");
  searchPanel.append(searchIcon, searchInput, searchClear, searchCount);
  navigation.after(searchPanel);
  searchInput.addEventListener("input", () => {
    memberSearchQuery = searchInput.value.trim().toLocaleLowerCase();
    render();
  });
  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    memberSearchQuery = "";
    render();
    searchInput.focus();
  });

  const createMemberRow = member => {
    const row = create("div", "fish-share-member-row");
    const details = create("div", "fish-share-member-details");
    details.append(create("span", "fish-share-member-name", fullName(member)));
    if (member.nickname) details.append(create("small", "fish-share-member-meta fish-share-member-nickname", `"${member.nickname}"`));
    const meta = [member.position && member.position !== "Member" ? member.position : ""].filter(Boolean).join(" · ");
    if (meta) details.append(create("small", "fish-share-member-meta", meta));

    const actions = create("div", "fish-share-member-actions");
    actions.setAttribute("role", "group");
    actions.setAttribute("aria-label", `Attendance for ${fullName(member)}`);
    (isLocked ? [] : ["present", "absent"]).forEach(status => {
      const button = create("button", `fish-share-attendance-button is-${status}`);
      button.type = "button";
      button.dataset.status = status;
      button.setAttribute("aria-pressed", String(attendance[member.id] === status));
      button.setAttribute("aria-label", `Mark ${fullName(member)} ${status}`);
      button.title = status === "present" ? "Mark Present" : "Mark Absent";
      const isSelected = attendance[member.id] === status;
      if (isSelected) {
        const icon = create("span", "fish-share-attendance-icon", status === "present" ? "✓" : "✕");
        icon.setAttribute("aria-hidden", "true");
        button.append(icon);
        button.classList.add("is-active");
      }
      button.append(document.createTextNode(status === "present" ? "Present" : "Absent"));
      if (isLocked) button.title = "Attendance is locked. Uncheck Lock attendance to make changes.";
      button.addEventListener("click", () => {
        if (isLocked) {
          showLockToast();
          return;
        }
        const applyAttendance = () => {
          attendance[member.id] = status;
          saveAttendance();
        };
        if (attendance[member.id]) {
          const content = create("div", "fish-share-clear-dialog");
          const description = create("p", "fish-share-modal-message", "This member already has an attendance mark. Enter the GUFA password to proceed.");
          const label = create("label", "form-label", "GUFA password");
          label.htmlFor = "fish-share-attendance-password";
          const passwordInput = create("input", "form-control fish-share-modal-input");
          passwordInput.id = "fish-share-attendance-password";
          passwordInput.type = "password";
          passwordInput.autocomplete = "current-password";
          passwordInput.placeholder = "Enter password";
          const error = create("div", "alert alert-danger fish-share-modal-error");
          error.hidden = true;
          error.setAttribute("role", "alert");
          error.textContent = "Incorrect password. Attendance was not changed.";
          content.append(description, label, passwordInput, error);
          const cancel = modalButton("Cancel", "btn btn-outline-light", () => attendanceModal?.hide());
          const confirm = modalButton("Confirm", "btn btn-success", () => {
            if (passwordInput.value !== "gufa") {
              error.hidden = false;
              passwordInput.focus();
              return;
            }
            attendanceModal?.hide();
            applyAttendance();
          });
          showModal("Confirm attendance change", content, [cancel, confirm]);
          passwordInput.focus();
          return;
        }
        applyAttendance();
      });
      actions.append(button);
    });
    row.append(details, actions);
    return row;
  };

  const createMemberSection = (title, ids, className = "fish-share-officials") => {
    const section = create("section", className);
    const heading = create("h3", "", title);
    section.append(heading);
    const list = create("div", "fish-share-member-list");
    ids.forEach(id => {
      const member = memberById.get(id);
      if (member) list.append(createMemberRow(member));
    });
    section.append(list);
    return section;
  };

  const render = () => {
    let firstDistributionDate = today();
    while (isPaused(firstDistributionDate)) firstDistributionDate = addDays(firstDistributionDate, 1);
    const scheduledGroup = groupFor(firstDistributionDate);
    const sequenceLength = schedule.teams.length + officials.length;
    if (!Number.isInteger(selectedPosition) || selectedPosition < 0 || selectedPosition >= sequenceLength) selectedPosition = scheduledGroup - 1;
    const selectedGroup = selectedPosition < schedule.teams.length ? selectedPosition + 1 : null;

    const allRecipientIds = schedule.teams.flat().concat(officials.flatMap(section => section.ids));
    const presentCount = allRecipientIds.filter(id => attendance[id] === "present").length;
    summaryText.replaceChildren();
    clearButton.title = isLocked ? "Attendance is locked. Uncheck Lock attendance to clear today's marks." : "Clear today's attendance";
    lockCheckbox.checked = isLocked;
    lockCheckbox.checked = isLocked;
    lockIcon.textContent = isLocked ? "🔒" : "🔓";
    lockStatus.textContent = isLocked ? "Locked" : "Unlocked";
    lockControl.setAttribute("data-locked", String(isLocked));
    clearButton.hidden = isLocked;
    searchPanel.hidden = isLocked;
    lockToast.hidden = isLocked;
    toolbar.classList.toggle("is-locked", isLocked);
    const presentItem = create("span", "fish-share-summary-item is-present");
    presentItem.append(create("strong", "", String(presentCount)), document.createTextNode("Present"));
    summaryText.append(presentItem);

    const selectedLabel = selectedPosition < schedule.teams.length ? `Group ${selectedPosition + 1}` : officials[selectedPosition - schedule.teams.length].title;
    navStatus.textContent = `${selectedLabel} · ${selectedPosition + 1} of ${sequenceLength}`;
    const matchesMember = member => !memberSearchQuery || `${fullName(member)} ${member.nickname || ""}`.toLocaleLowerCase().includes(memberSearchQuery);
    const orderedItems = [];
    for (let offset = 0; offset < sequenceLength; offset++) {
      const position = (selectedPosition + offset) % sequenceLength;
      if (position < schedule.teams.length) {
        const groupNumber = position + 1;
        const matchingIds = schedule.teams[position].filter(id => {
          const member = memberById.get(id);
          return member && (!isLocked || attendance[id] === "present") && matchesMember(member);
        });
        if (matchingIds.length) orderedItems.push({ type: "group", groupNumber, matchingIds, offset });
      } else {
        const section = officials[position - schedule.teams.length];
        const matchingIds = section.ids.filter(id => {
          const member = memberById.get(id);
          return member && (!isLocked || attendance[id] === "present") && matchesMember(member);
        });
        if (matchingIds.length) orderedItems.push({ type: "officials", title: section.title, matchingIds });
      }
    }
    const resultCount = orderedItems.reduce((count, item) => count + item.matchingIds.length, 0);
    searchCount.textContent = memberSearchQuery ? `${resultCount} ${resultCount === 1 ? "member" : "members"} found` : `${isLocked ? presentCount : allRecipientIds.length} members`;
    searchClear.hidden = !memberSearchQuery;

    const content = [];
    if (!memberSearchQuery) {
      const isGroup = selectedPosition < schedule.teams.length;
      const hero = create("div", "fish-share-current");
      if (isGroup) {
        const groupNumber = selectedPosition + 1;
        hero.append(
          create("span", "fish-share-eyebrow", groupNumber === scheduledGroup ? "CURRENT FIRST RECIPIENT" : "SELECTED RECIPIENT"),
          create("strong", "", `GROUP ${groupNumber}`),
          create("small", "", `${firstDistributionDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${firstDistributionDate.getFullYear()} · ${groupNumber === scheduledGroup ? "Based on the Bantay rotation" : "Manually selected group"}`)
        );
      } else {
        hero.append(
          create("span", "fish-share-eyebrow", "NEXT IN DISTRIBUTION ORDER"),
          create("strong", "", officials[selectedPosition - schedule.teams.length].title.toUpperCase()),
          create("small", "", "Official attendance")
        );
      }
      content.push(hero);
    }

    orderedItems.forEach(item => {
      if (item.type === "group") {
        const list = create("div", "fish-share-recipient-list");
        const groupNumber = item.groupNumber;
        const card = create("section", "fish-share-recipient" + (groupNumber === selectedGroup ? " is-selected" : "") + (groupNumber === scheduledGroup ? " is-first" : ""));
        const top = create("div", "fish-share-recipient-top");
        const select = create("button", "fish-share-group-select", `Group ${groupNumber}`);
        select.type = "button";
        select.setAttribute("aria-pressed", String(groupNumber === selectedGroup));
        select.addEventListener("click", () => { selectedPosition = groupNumber - 1; render(); });
        const tag = create("span", "", groupNumber === scheduledGroup ? "SCHEDULED FIRST" : item.offset === 0 ? "SELECTED" : "NEXT IN ORDER");
        top.append(select, tag);
        const members = create("div", "fish-share-member-list");
        item.matchingIds.forEach(id => members.append(createMemberRow(memberById.get(id))));
        card.append(top, members);
        list.append(card);
        content.push(list);
      } else {
        content.push(createMemberSection(item.title, item.matchingIds));
      }
    });
    if (memberSearchQuery && resultCount === 0) {
      content.push(create("p", "fish-share-search-empty", `No members found for “${searchInput.value.trim()}”. Try another name.`));
    }

    root.replaceChildren(...content);
    if (isLocked) {
      const lockedNotice = create("div", "fish-share-locked-notice", "🔒 Attendance is locked. Uncheck the lock above to make changes.");
      lockedNotice.setAttribute("role", "status");
      root.prepend(lockedNotice);
    }
    const note = create("p", "fish-share-excluded", "Incomplete-attendance members are not displayed.");
    root.append(note);
  };

  render();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && toDateKey(today()) !== dateKey) window.location.reload();
  });
})();