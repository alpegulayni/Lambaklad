(() => {
  const members = window.GUFA_SCHEDULE?.members || [];
  const grid = document.getElementById("qr-grid");
  const search = document.getElementById("qr-search");
  const status = document.getElementById("qr-status");
  const count = document.getElementById("qr-count");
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
      const code = document.createElement("div");
      code.className = "qr-image";
      const name = document.createElement("strong");
      name.textContent = fullName(member);
      const id = document.createElement("span");
      id.className = "qr-member-id";
      id.textContent = member.id;
      const address = document.createElement("small");
      address.textContent = member.address || "No address";
      const state = document.createElement("small");
      state.className = "qr-member-status";
      state.textContent = member.status || "Active";
      card.append(code,name,id,address,state);
      grid.append(card);
      if (window.QRCode) new QRCode(code, {text:`GUFA|${member.id}`,width:144,height:144,colorDark:"#07111b",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.M});
      else code.textContent = "QR library unavailable";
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