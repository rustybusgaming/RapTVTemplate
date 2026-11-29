(() => {
  "use strict";

  const POST_W = 432;
  const POST_H = 540;
  const EXPORT_W = 1080; // Instagram portrait size: 1080 x 1350

  const $ = (sel) => document.querySelector(sel);
  const frame = $("#post-frame");
  const post = $("#post");
  const photoLayer = $("#photo-layer");
  const photo = $("#photo");
  const shade = $("#shade");
  const caption = $("#caption");
  const handle = $("#caption-handle");
  const maintext = $("#maintext");
  const bottomtext = $("#bottomtext");
  const status = $("#status");

  let scale = 1; // on-screen scale of the post (shrinks on phones)

  /* ---------- responsive scaling ---------- */
  function fitPost() {
    scale = Math.min(1, frame.clientWidth / POST_W);
    post.style.transform = scale === 1 ? "" : `scale(${scale})`;
  }
  new ResizeObserver(fitPost).observe(frame);

  /* ---------- photo: cover, zoom, pan ---------- */
  const view = { zoom: 1, x: 0, y: 0 }; // x/y = offset of image top-left in post px

  function baseSize() {
    const nw = photo.naturalWidth || POST_W;
    const nh = photo.naturalHeight || POST_H;
    const cover = Math.max(POST_W / nw, POST_H / nh);
    return { w: nw * cover, h: nh * cover };
  }

  function clampView() {
    const { w, h } = baseSize();
    const iw = w * view.zoom;
    const ih = h * view.zoom;
    view.x = Math.min(0, Math.max(POST_W - iw, view.x));
    view.y = Math.min(0, Math.max(POST_H - ih, view.y));
  }

  function renderPhoto() {
    clampView();
    const { w, h } = baseSize();
    photo.style.width = w * view.zoom + "px";
    photo.style.height = h * view.zoom + "px";
    photo.style.left = view.x + "px";
    photo.style.top = view.y + "px";
  }

  function centerPhoto() {
    const { w, h } = baseSize();
    view.x = (POST_W - w * view.zoom) / 2;
    view.y = (POST_H - h * view.zoom) / 2;
    renderPhoto();
  }

  photo.addEventListener("load", () => {
    view.zoom = 1;
    zoom.value = 100;
    zoomOut.textContent = "100%";
    centerPhoto();
  });
  if (photo.complete) centerPhoto();

  const zoom = $("#zoom");
  const zoomOut = $("#zoom-out");
  zoom.addEventListener("input", () => {
    // zoom around the centre of the post
    const old = view.zoom;
    view.zoom = zoom.value / 100;
    const cx = POST_W / 2, cy = POST_H / 2;
    view.x = cx - (cx - view.x) * (view.zoom / old);
    view.y = cy - (cy - view.y) * (view.zoom / old);
    zoomOut.textContent = zoom.value + "%";
    renderPhoto();
  });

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

  makeDraggable(
    photoLayer,
    (dx, dy) => { view.x += dx; view.y += dy; renderPhoto(); },
    () => photoLayer.classList.add("dragging"),
    () => photoLayer.classList.remove("dragging")
  );

  /* ---------- caption position ---------- */
  const pos = { x: 0, y: 0 };

  function renderCaption() {
    const maxY = Math.max(0, POST_H - caption.offsetHeight);
    pos.x = Math.min(POST_W - 60, Math.max(-(POST_W - 60), pos.x));
    pos.y = Math.min(maxY, Math.max(0, pos.y));
    caption.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  }

  function resetCaption() {
    pos.x = 0;
    pos.y = POST_H - caption.offsetHeight - 6;
    renderCaption();
  }

  makeDraggable(handle, (dx, dy) => { pos.x += dx; pos.y += dy; renderCaption(); });

  // Keep the caption inside the post as text grows/shrinks.
  new ResizeObserver(() => {
    const bottom = pos.y + caption.offsetHeight;
    if (bottom > POST_H) pos.y -= bottom - POST_H;
    renderCaption();
  }).observe(caption);

  /* ---------- image loading (file picker, drag & drop, paste) ---------- */
  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      setStatus("That file isn't an image.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { photo.src = reader.result; setStatus(""); };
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
    if (e.dataTransfer.files.length) loadFile(e.dataTransfer.files[0]);
  });

  /* ---------- text editing ---------- */
  // Paste as plain text so formatting from other sites doesn't leak in,
  // but an image on the clipboard replaces the photo.
  [maintext, bottomtext].forEach((el) => {
    el.addEventListener("paste", (e) => {
      const img = [...e.clipboardData.items].find((i) => i.type.startsWith("image/"));
      e.preventDefault();
      if (img) { loadFile(img.getAsFile()); return; }
      const text = e.clipboardData.getData("text/plain");
      document.execCommand("insertText", false, text);
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") el.blur();
    });
  });
  bottomtext.addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.preventDefault(); // subtitle is a single line
  });

  document.addEventListener("paste", (e) => {
    if (e.target === maintext || e.target === bottomtext ||
        maintext.contains(e.target) || bottomtext.contains(e.target)) return;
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
      // no selection yet: put the caret at the end of the headline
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
  bindRange("#shade-amt", "#shade-out", "%", (v) => (shade.style.opacity = v / 100));

  $("#show-sub").addEventListener("change", (e) => {
    bottomtext.style.display = e.target.checked ? "" : "none";
  });

  $("#reset").addEventListener("click", () => {
    view.zoom = 1;
    zoom.value = 100;
    zoomOut.textContent = "100%";
    centerPhoto();
    resetCaption();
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
  document.fonts.ready.then(resetCaption);
  resetCaption();
})();
