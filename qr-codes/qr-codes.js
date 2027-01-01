(() => {
  const members = window.GUFA_SCHEDULE?.members || [];
  const grid = document.getElementById("qr-grid");
  const search = document.getElementById("qr-search");
  const status = document.getElementById("qr-status");
  const count = document.getElementById("qr-count");
  const profileUrl = member => new URL(`profiles/${encodeURIComponent(member.id)}/`, "https://alpegulayni.github.io/Lambaklad/").href;
  const fullName = member => [member.firstName, member.lastName].filter(Boolean).join(" ");
  const render = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const filtered = members.filter(member =>
      (!query || [fullName(member), member.id, member.address].some(value => String(value || "").toLocaleLowerCase().includes(query))) &&
      (status.value === "all" || member.status === status.value)
    ).sort((a,b) => fullName(a).localeCompare(fullName(b)));
    grid.replaceChildren();
    count.textContent = `${filtered.length} of ${members.length} members`;
    filtered.forEach(member => {
      const card = document.createElement("article");
      card.className = "qr-member-card";
      const codeFrame = document.createElement("div");
      codeFrame.className = "qr-code-frame";
      const code = document.createElement("div");
      code.className = "qr-image";
      code.setAttribute("role", "img");
      code.setAttribute("aria-label", `QR code linking to ${fullName(member)}'s GUFA member profile`);
      const logo = document.createElement("img");
      logo.className = "qr-center-logo";
      logo.src = "../favicon.svg";
      logo.alt = "";
      logo.setAttribute("aria-hidden", "true");
      codeFrame.append(code, logo);
      const divider = document.createElement("div");
      divider.className = "qr-card-divider";
      const name = document.createElement("strong");
      name.className = "qr-member-name";
      name.textContent = fullName(member);
      const id = document.createElement("span");
      id.className = "qr-member-id";
      id.textContent = member.id;
      const label = document.createElement("small");
      label.className = "qr-profile-label";
      label.textContent = "GUFA MEMBER PROFILE";
      const state = document.createElement("small");
      state.className = "qr-member-status";
      state.textContent = member.status || "Active";
      card.append(codeFrame, divider, name, id, label, state);
      grid.append(card);
      if (window.QRCode) {
        new QRCode(code, {text:profileUrl(member),width:320,height:320,colorDark:"#050505",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.H});
      } else {
        code.textContent = "QR library unavailable";
      }
    });
  };
  search.addEventListener("input", render);
  status.addEventListener("change", render);
  document.getElementById("print-qr").addEventListener("click", () => window.print());
  if (!members.length) { count.textContent = "Member list unavailable"; return; }
  if (!window.QRCode) {
    window.addEventListener("load", () => { if (window.QRCode) render(); }, {once:true});
    count.textContent = "Loading QR generator…";
  }
  render();
})();