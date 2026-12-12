const service = window.axionUserService;
const entry = new URL(service.entryPath, 'https://preview.invalid');
const picture = document.querySelector('img');
const label = document.querySelector('label');
const slider = label.querySelector('input');
const time = label.querySelector('output');
const status = document.querySelector('[role="status"]');
const language = (entry.searchParams.get('lang') || navigator.language).split('-')[0];
const translations = {
  en: { title: 'Film preview', time: 'Time', loading: 'Drawing frame', failed: 'This frame could not be drawn' },
  zh: { title: '影片预览', time: '时间', loading: '正在绘制', failed: '无法绘制这一帧' },
  es: { title: 'Vista previa', time: 'Tiempo', loading: 'Dibujando fotograma', failed: 'No se pudo dibujar este fotograma' },
  ja: { title: 'フィルムプレビュー', time: '時間', loading: '描画中', failed: 'このフレームを描画できませんでした' },
  ko: { title: '영상 미리보기', time: '시간', loading: '그리는 중', failed: '이 프레임을 그릴 수 없습니다' },
};
const labels = Object.hasOwn(translations, language) ? translations[language] : translations.en;
document.title = labels.title;
picture.alt = labels.title;
label.querySelector('span').textContent = labels.time;

let pictureURL;
let drawing;
async function draw() {
  drawing?.abort();
  const request = new AbortController();
  drawing = request;
  const at = Number(slider.value);
  time.textContent = (at / 1000).toFixed(3) + ' s';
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
window.addEventListener('pagehide', () => {
  drawing?.abort();
  if (pictureURL) URL.revokeObjectURL(pictureURL);
}, { once: true });

status.textContent = labels.loading;
try {
  const response = await service.fetch(entry.pathname + '/facts');
  if (!response.ok) throw new Error(labels.failed);
  const facts = await response.json();
  slider.max = String(Math.max(0, Math.floor((facts.duration ?? 0) * 1000) - 1));
  slider.value = String(Math.min(Number(slider.max), Math.max(0, Number(entry.searchParams.get('ms')) || 0)));
  label.hidden = false;
  slider.addEventListener('change', draw);
  await draw();
} catch {
  status.textContent = labels.failed;
}
