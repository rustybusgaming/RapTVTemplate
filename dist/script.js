(() => {
  "use strict";

  const POST_W = 432;
  const POST_H = 540;
  const EXPORT_W = 1080; // Instagram portrait size: 1080 x 1350
  const FOOTER_GAP = 8;  // space between subtitle and the logo strip

  const $ = (sel) => document.querySelector(sel);
  const frame = $("#post-frame");
  const post = $("#post");
  const shade = $("#shade");
  const caption = $("#caption");
  const handle = $("#caption-handle");
  const maintext = $("#maintext");
  const bottomtext = $("#bottomtext");
  const rule = $("#bottom-rule");
  const status = $("#status");
  const zoom = $("#zoom");
  const zoomOut = $("#zoom-out");

  // Draw the bottom fade once and use it as an image.
  (() => {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 512;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.3, "rgba(0,0,0,0.55)");
    g.addColorStop(0.55, "rgba(0,0,0,0.88)");
    g.addColorStop(0.75, "#000");
    g.addColorStop(1, "#000");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    shade.src = c.toDataURL();
  })();

  let scale = 1; // on-screen scale of the post (shrinks on phones)

  /* ---------- responsive scaling ---------- */
  function fitPost() {
    scale = Math.min(1, frame.clientWidth / POST_W);
    post.style.transform = scale === 1 ? "" : `scale(${scale})`;
  }
  new ResizeObserver(fitPost).observe(frame);

  /* Generic pointer-drag helper (mouse + touch + pen). Deltas are in post px. */
  function makeDraggable(el, onMove, onStart, onEnd) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      let lastX = e.clientX, lastY = e.clientY;
      onStart && onStart();
      const move = (ev) => {
        onMove((ev.clientX - lastX) / scale, (ev.clientY - lastY) / scale);
        lastX = ev.clientX;
        lastY = ev.clientY;
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        onEnd && onEnd();
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
  }

  /* ---------- photo slots: cover, zoom, pan ---------- */
  const slots = [...document.querySelectorAll(".slot")].map((el) => ({
    el,
    img: el.querySelector("img"),
    zoom: 1, x: 0, y: 0, // x/y = offset of image top-left inside the slot
  }));
  let active = slots[0];

  const slotSize = (s) => ({ w: s.el.clientWidth || POST_W, h: s.el.clientHeight || POST_H });

  function baseSize(s) {
    const { w: sw, h: sh } = slotSize(s);
    const nw = s.img.naturalWidth || sw;
    const nh = s.img.naturalHeight || sh;
    const cover = Math.max(sw / nw, sh / nh);
    return { w: nw * cover, h: nh * cover };
  }

  function renderSlot(s) {
    if (!s.el.classList.contains("has-img")) return;
    const { w: sw, h: sh } = slotSize(s);
    const { w, h } = baseSize(s);
    const iw = w * s.zoom, ih = h * s.zoom;
    s.x = Math.min(0, Math.max(sw - iw, s.x));
    s.y = Math.min(0, Math.max(sh - ih, s.y));
    Object.assign(s.img.style, {
      width: iw + "px", height: ih + "px", left: s.x + "px", top: s.y + "px",
    });
  }

  function centerSlot(s) {
    const { w: sw, h: sh } = slotSize(s);
    const { w, h } = baseSize(s);
    s.x = (sw - w * s.zoom) / 2;
    s.y = (sh - h * s.zoom) / 2;
    renderSlot(s);
  }

  function syncZoomUI() {
    zoom.value = Math.round(active.zoom * 100);
    zoomOut.textContent = zoom.value + "%";
  }

  function setActive(s) {
    active = s;
    slots.forEach((o) => o.el.classList.toggle("active", o === s));
    syncZoomUI();
    const split = post.classList.contains("split");
    $("#choose-label").textContent = split
      ? `Choose ${s === slots[0] ? "left" : "right"} image`
      : "Choose image";
  }

  slots.forEach((s) => {
    s.img.addEventListener("load", () => {
      s.el.classList.add("has-img");
      s.zoom = 1;
      centerSlot(s);
      if (s === active) syncZoomUI();
    });
    if (s.img.complete && s.img.naturalWidth) {
      s.el.classList.add("has-img");
      centerSlot(s);
    }
    makeDraggable(
      s.el,
      (dx, dy) => { s.x += dx; s.y += dy; renderSlot(s); },
      () => { setActive(s); s.el.classList.add("dragging"); },
      () => s.el.classList.remove("dragging")
    );
  });

  zoom.addEventListener("input", () => {
    const s = active;
    const { w: sw, h: sh } = slotSize(s);
    const old = s.zoom;
    s.zoom = zoom.value / 100;
    const cx = sw / 2, cy = sh / 2; // zoom around the slot centre
    s.x = cx - (cx - s.x) * (s.zoom / old);
    s.y = cy - (cy - s.y) * (s.zoom / old);
    zoomOut.textContent = zoom.value + "%";
    renderSlot(s);
  });

  document.querySelectorAll('input[name="layout"]').forEach((r) => {
    r.addEventListener("change", () => {
      post.classList.toggle("split", r.value === "split" && r.checked);
      slots.forEach(centerSlot);
      // jump to the empty slot so the next upload fills it
      const empty = slots.find((s) => !s.el.classList.contains("has-img"));
      setActive(post.classList.contains("split") && empty ? empty : slots[0]);
    });
  });

  /* ---------- caption position ---------- */
  const pos = { x: 0, y: 0 };
  const captionFloor = () => POST_H - (POST_H - rule.offsetTop) - FOOTER_GAP;

  function renderCaption() {
    const maxY = Math.max(0, captionFloor() - caption.offsetHeight);
    pos.x = Math.min(POST_W - 60, Math.max(-(POST_W - 60), pos.x));
    pos.y = Math.min(maxY, Math.max(0, pos.y));
    caption.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  }

  // Snap the caption to sit just above the logo strip.
  let pinned = true;
  function pinCaption() {
    pos.x = 0;
    pos.y = captionFloor() - caption.offsetHeight;
    renderCaption();
  }

  makeDraggable(handle, (dx, dy) => { pinned = false; pos.x += dx; pos.y += dy; renderCaption(); });

  // While pinned the caption grows upward as you type; otherwise it stays put.
  new ResizeObserver(() => (pinned ? pinCaption() : renderCaption())).observe(caption);
  rule.addEventListener("load", () => pinned && pinCaption());

  /* ---------- image loading (file picker, drag & drop, paste) ---------- */
  function loadFile(file, slot = active) {
    if (!file || !file.type.startsWith("image/")) {
      setStatus("That file isn't an image.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { slot.img.src = reader.result; setStatus(""); };
    reader.readAsDataURL(file);
  }

  $("#image-input").addEventListener("change", (e) => {
    loadFile(e.target.files[0]);
    e.target.value = "";
  });

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    if (![...e.dataTransfer.types].includes("Files")) return;
    dragDepth++;
    document.body.classList.add("drag-over");
  });
  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove("drag-over");
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove("drag-over");
    if (!e.dataTransfer.files.length) return;
    // dropping onto a photo fills that one (the fade/caption sit on top, so hit-test by position)
    const target = slots.find((s) => {
      const r = s.el.getBoundingClientRect();
      return s.el.offsetParent && e.clientX >= r.left && e.clientX <= r.right &&
        e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (target) setActive(target);
    loadFile(e.dataTransfer.files[0]);
  });

  /* ---------- text editing ---------- */
  // Paste as plain text so formatting from other sites doesn't leak in,
  // but an image on the clipboard replaces the selected photo.
  [maintext, bottomtext].forEach((el) => {
    el.addEventListener("paste", (e) => {
      const img = [...e.clipboardData.items].find((i) => i.type.startsWith("image/"));
      e.preventDefault();
      if (img) { loadFile(img.getAsFile()); return; }
      document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") el.blur();
    });
  });
  bottomtext.addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.preventDefault(); // subtitle is a single line
  });

  document.addEventListener("paste", (e) => {
    if (maintext.contains(e.target) || bottomtext.contains(e.target)) return;
    const img = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (img) { e.preventDefault(); loadFile(img.getAsFile()); }
  });

  // Remember the last selection inside the headline so the colour buttons
  // still work after the user clicks them.
  let savedRange = null;
  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (sel.rangeCount && maintext.contains(sel.anchorNode)) {
      savedRange = sel.getRangeAt(0).cloneRange();
    }
  });

  function applyColor(color) {
    maintext.focus();
    const sel = window.getSelection();
    if (savedRange) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    } else {
      const r = document.createRange();
      r.selectNodeContents(maintext);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    document.execCommand("styleWithCSS", false, true);
    document.execCommand("foreColor", false, color);
  }

  document.querySelectorAll(".swatch").forEach((btn) => {
    btn.addEventListener("mousedown", (e) => e.preventDefault()); // keep selection
    btn.addEventListener("click", () => applyColor(btn.dataset.color));
  });
  $("#custom-color").addEventListener("input", (e) => applyColor(e.target.value));

  function bindRange(id, outId, unit, apply) {
    const input = $(id), out = $(outId);
    const update = () => { out.textContent = input.value + unit; apply(Number(input.value)); };
    input.addEventListener("input", update);
    update();
  }
  bindRange("#size", "#size-out", "px", (v) => (maintext.style.fontSize = v + "px"));
  bindRange("#sub-size", "#sub-size-out", "px", (v) => (bottomtext.style.fontSize = v + "px"));
  bindRange("#shade-amt", "#shade-out", "%", (v) => (shade.style.height = v + "%"));

  $("#show-sub").addEventListener("change", (e) => {
    bottomtext.style.display = e.target.checked ? "" : "none";
  });

  $("#reset").addEventListener("click", () => {
    slots.forEach((s) => { s.zoom = 1; centerSlot(s); });
    syncZoomUI();
    pinned = true;
    pinCaption();
  });

  /* ---------- export ---------- */
  function setStatus(msg) { status.textContent = msg; }

  $("#download").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (typeof html2canvas !== "function") {
      setStatus("Export library failed to load. Check your connection and refresh.");
      return;
    }
    btn.disabled = true;
    setStatus("Rendering…");
    document.activeElement && document.activeElement.blur();
    window.getSelection().removeAllRanges();

    const prevTransform = post.style.transform;
    post.style.transform = ""; // render at full size regardless of screen
    post.classList.add("exporting");
    try {
      await document.fonts.ready;
      const canvas = await html2canvas(post, {
        scale: EXPORT_W / POST_W,
        backgroundColor: "#000",
        useCORS: true,
        logging: false,
      });
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "raptv-post.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setStatus("Downloaded raptv-post.png (1080 × 1350).");
    } catch (err) {
      console.error(err);
      setStatus("Couldn't render the image. Try a screenshot instead.");
    } finally {
      post.classList.remove("exporting");
      post.style.transform = prevTransform;
      btn.disabled = false;
    }
  });

  /* ---------- init ---------- */
  fitPost();
  setActive(slots[0]);
  pinCaption();
  document.fonts.ready.then(() => pinned && pinCaption());
})();
