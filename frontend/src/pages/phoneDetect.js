// Finds a phone in the live camera, on this device. No frame is uploaded or stored.
// True when a detected phone covers the centre of the picture, which is where the crosshair is.
export function phoneInCrosshair(found, width, height) {
  return found.some(({ class: name, score, bbox: [x, y, w, h] }) => {
    const pad = Math.max(w, h) * .2; // small allowance for hand shake
    return name === 'cell phone' && score >= .45 && x - pad <= width / 2 && width / 2 <= x + w + pad && y - pad <= height / 2 && height / 2 <= y + h + pad;
  });
}

// calls onSeen(true/false) a few times a second until stopped
export function watchForPhone(video, onSeen, onReady, onFail) {
  let off = false, timer = 0, model = null, last = 0;
  (async () => {
    try {
      const [tf, coco] = await Promise.all([import('@tensorflow/tfjs'), import('@tensorflow-models/coco-ssd')]);
      await tf.ready();
      model = await coco.load({ base: 'lite_mobilenet_v2' });
      if (off) return model.dispose();
      onReady();
      const look = async () => {
        if (off) return;
        try {
          if (video.videoWidth && !document.hidden) {
            const found = await model.detect(video, 10, .4);
            if (phoneInCrosshair(found, video.videoWidth, video.videoHeight)) last = performance.now();
            if (!off) onSeen(performance.now() - last < 500);
          }
        } catch { /* skip this frame */ }
        timer = setTimeout(look, 120);
      };
      look();
    } catch { if (!off) onFail(); }
  })();
  return () => { off = true; clearTimeout(timer); model?.dispose(); };
}
