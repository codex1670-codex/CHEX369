// Finds a phone in the live camera, on this device. No frame is uploaded or stored.
export const phones = (found) => found.filter((f) => f.class === 'cell phone' && f.score >= .45);

// calls onSeen(boxes) a few times a second; boxes are in video pixels and expire after 400 ms
export function watchForPhone(video, onSeen, onReady, onFail) {
  let off = false, timer = 0, model = null, boxes = [], last = 0;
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
            const now = phones(found);
            if (now.length) { boxes = now.map((f) => f.bbox); last = performance.now(); }
            if (!off) onSeen(performance.now() - last < 400 ? boxes : []);
          }
        } catch { /* skip this frame */ }
        timer = setTimeout(look, 180); // leaves room for rendering on mid-range phones
      };
      look();
    } catch { if (!off) onFail(); }
  })();
  return () => { off = true; clearTimeout(timer); model?.dispose(); };
}
