(() => {
  const members = window.GUFA_SCHEDULE?.members || [];
  const grid = document.getElementById("qr-grid");
  const search = document.getElementById("qr-search");
  const status = document.getElementById("qr-status");
  const count = document.getElementById("qr-count");
  const profileUrl = member => new URL(`profiles/${encodeURIComponent(member.id)}/`, "https://alpegulayni.github.io/Lambaklad/").href;
  const fullName = member => [member.firstName, member.lastName].filter(Boolean).join(" ");
  // Keep only the first three and last two characters visible, like a masked GCash name.
  const maskedName = member => {
    const name = fullName(member).replace(/\\s+/g, " ").trim();
    if (name.length <= 5) return name.length <= 2 ? name : name[0] + "......" + name.slice(-1);
    return name.slice(0, 3) + "......" + name.slice(-2);
  };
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
      const name = document.createElement("strong");
      name.className = "qr-member-name";
      name.textContent = maskedName(member);
      name.setAttribute("aria-label", "Partially masked GUFA member name");
      const label = document.createElement("small");
      label.className = "qr-profile-label";
      label.textContent = "GUFA MEMBER PROFILE";
      const share = document.createElement("button");
      share.type = "button";
      share.className = "qr-share-button";
      share.textContent = "Share to Messenger";
      share.setAttribute("aria-label", `Share ${fullName(member)}'s GUFA profile`);
      share.addEventListener("click", async () => {
        const url = profileUrl(member);
        const shareData = { title: "GUFA Member Profile", text: "GUFA member profile", url };
        try {
          if (navigator.share) {
            await navigator.share(shareData);
          } else if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(url);
            share.textContent = "Profile link copied";
            window.setTimeout(() => { share.textContent = "Share to Messenger"; }, 2200);
          } else {
            window.prompt("Copy this GUFA member profile link:", url);
          }
        } catch (error) {
          if (error?.name !== "AbortError") {
            window.prompt("Copy this GUFA member profile link:", url);
          }
        }
      });
      card.append(codeFrame, name, label, share);
      grid.append(card);
      if (window.QRCode) {
        new QRCode(code, {text:profileUrl(member),width:420,height:420,colorDark:"#050505",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.H});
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