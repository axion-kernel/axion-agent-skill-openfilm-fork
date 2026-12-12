const service = window.axionUserService;
const entry = new URL(service.entryPath, 'https://preview.invalid');
const picture = document.querySelector('img');
const video = document.querySelector('video');
const play = document.querySelector('button');
const label = document.querySelector('label');
const slider = label.querySelector('input');
const time = label.querySelector('output');
const status = document.querySelector('[role="status"]');
const language = (entry.searchParams.get('lang') || navigator.language).split('-')[0];
const labels = Object.hasOwn(translations, language) ? translations[language] : translations.en;
document.title = labels.title;
picture.alt = labels.title;
video.setAttribute('aria-label', labels.title);
play.textContent = labels.play;
label.querySelector('span').textContent = labels.time;

let pictureURL;
let drawing;
let playing;
let clipURL;
let fps;
let endFrame;
let segmentFrames;

function setTime(ms) {
  time.textContent = (ms / 1000).toFixed(3) + ' s';
}

async function draw() {
  drawing?.abort();
  const request = new AbortController();
  drawing = request;
  const at = Number(slider.value);
  setTime(at);
  status.textContent = labels.loading;
  try {
    const response = await service.fetch(entry.pathname + '/frame?ms=' + at, { signal: request.signal });
    if (!response.ok) throw new Error(labels.failed);
    const blob = await response.blob();
    if (drawing !== request || request.signal.aborted) return;
    const fresh = URL.createObjectURL(blob);
    picture.src = fresh;
    picture.hidden = false;
    if (pictureURL) URL.revokeObjectURL(pictureURL);
    pictureURL = fresh;
    status.textContent = '';
  } catch {
    if (!request.signal.aborted) status.textContent = labels.failed;
  }
}
function stopPlayback() {
  playing?.controller.abort();
  playing = undefined;
  play.textContent = labels.play;
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.hidden = true;
  picture.hidden = !pictureURL;
  if (clipURL) URL.revokeObjectURL(clipURL);
  clipURL = undefined;
}

async function segment(frame, signal) {
  const response = await service.fetch(entry.pathname + '/playback?frame=' + frame, { signal });
  if (!response.ok || response.headers.get('content-type') !== 'video/mp4') throw new Error(labels.playbackError);
  return response.blob();
}

async function showSegment(session, received) {
  status.textContent = labels.buffering;
  try {
    const blob = await received;
    if (session !== playing) return;
    if (!blob) throw new Error(labels.playbackError);
    const previous = clipURL;
    clipURL = URL.createObjectURL(blob);
    video.src = clipURL;
    if (previous) URL.revokeObjectURL(previous);
    video.hidden = false;
    picture.hidden = true;
    status.textContent = '';
    // The native controls remain available when the browser requires a fresh user gesture for sound.
    await video.play().catch((error) => {
      if (error.name !== 'NotAllowedError' && session === playing) throw error;
    });
  } catch {
    if (session === playing) {
      stopPlayback();
      status.textContent = labels.playbackError;
    }
  }
}

play.addEventListener('click', () => {
  if (playing) {
    stopPlayback();
    void draw();
    return;
  }
  drawing?.abort();
  let frame = Math.floor(Number(slider.value) * fps / 1000);
  if (frame >= endFrame - 1) frame = 0;
  const controller = new AbortController();
  playing = { controller, frame, upcoming: null };
  play.textContent = labels.stop;
  void showSegment(playing, segment(frame, controller.signal));
});

video.addEventListener('playing', () => {
  const session = playing;
  const next = session && session.frame + segmentFrames;
  if (session && next < endFrame && session.upcoming === null) {
    session.upcoming = segment(next, session.controller.signal).catch(() => null);
  }
});
video.addEventListener('timeupdate', () => {
  if (!playing || !Number.isFinite(video.currentTime)) return;
  slider.value = String(Math.min(Number(slider.max), Math.round(1000 * (playing.frame / fps + video.currentTime))));
  setTime(Number(slider.value));
});
video.addEventListener('ended', () => {
  const session = playing;
  if (!session) return;
  const next = session.frame + segmentFrames;
  if (next >= endFrame) {
    stopPlayback();
    void draw();
    return;
  }
  const upcoming = session.upcoming ?? segment(next, session.controller.signal);
  session.upcoming = null;
  session.frame = next;
  void showSegment(session, upcoming);
});
slider.addEventListener('change', () => {
  stopPlayback();
  void draw();
});

window.addEventListener('pagehide', () => {
  drawing?.abort();
  stopPlayback();
  if (pictureURL) URL.revokeObjectURL(pictureURL);
}, { once: true });

status.textContent = labels.loading;
try {
  const response = await service.fetch(entry.pathname + '/facts');
  if (!response.ok) throw new Error(labels.failed);
  const facts = await response.json();
  slider.max = String(Math.max(0, Math.floor((facts.duration ?? 0) * 1000) - 1));
  slider.value = String(Math.min(Number(slider.max), Math.max(0, Number(entry.searchParams.get('ms')) || 0)));
  fps = facts.fps;
  segmentFrames = facts.segmentFrames;
  endFrame = Math.round((facts.duration ?? 0) * fps);
  label.hidden = false;
  play.hidden = endFrame === 0;
  await draw();
} catch {
  status.textContent = labels.failed;
}
