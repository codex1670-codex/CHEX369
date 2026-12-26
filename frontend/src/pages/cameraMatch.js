// Makes the 3D layer behave like the real camera: same field of view and same light.

// Vertical field of view for three.js so that it matches a full-screen, cover-cropped video.
// longFov is the camera's angle across the longer side of its picture (about 65 degrees on phone main cameras).
export function matchedFov(videoW, videoH, viewW, viewH, longFov = 65) {
  const focal = Math.max(videoW, videoH) / 2 / Math.tan((longFov * Math.PI) / 360); // in video pixels
  const scale = Math.max(viewW / videoW, viewH / videoH);
  return (2 * Math.atan(viewH / 2 / (focal * scale)) * 180) / Math.PI;
}
// average colour and brightness (0..1) of RGBA pixels
export function measureLight(data) {
  let r = 0, g = 0, b = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
  r /= n * 255; g /= n * 255; b /= n * 255;
  return { r, g, b, level: .2126 * r + .7152 * g + .0722 * b };
}
// ask for continuous focus, exposure and white balance where the camera offers them
export function tuneCamera(track) {
  const can = track?.getCapabilities?.() || {};
  const want = ['focusMode', 'exposureMode', 'whiteBalanceMode'].filter((k) => can[k]?.includes('continuous')).map((k) => ({ [k]: 'continuous' }));
  if (want.length) track.applyConstraints({ advanced: want }).catch(() => {});
}
