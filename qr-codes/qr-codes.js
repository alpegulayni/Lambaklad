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
      share.addEventListener("click", () => {
        shareQrImage(code, logo.src, maskedName(member), `GUFA-QR-${member.id}.png`, share);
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