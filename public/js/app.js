/* MyMusic by EpannXD — client app */

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const API = {
  search: (q) => `/api/search?query=${encodeURIComponent(q)}`,
  suggest: (q) => `/api/suggest?q=${encodeURIComponent(q)}`,
  stream: (q) => `/api/stream?q=${encodeURIComponent(q)}`,
  lyrics: (id) => `/api/lyrics?id=${encodeURIComponent(id)}`,
  home: () => `/api/home`
};

const state = {
  queue: [],
  index: -1,
  playing: false,
  shuffle: false,
  repeat: 0, // 0 off, 1 all, 2 one
  library: JSON.parse(localStorage.getItem('mymusic_lib') || '[]'),
  lyrics: { type: 'none', lines: [] },
  currentLyricIdx: -1
};

const audio = $('#audioEl');

/* ---------------- Utils ---------------- */
function fmtTime(s) {
  if (!isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('show'), 2200);
}
function saveLibrary() {
  localStorage.setItem('mymusic_lib', JSON.stringify(state.library));
}
function thumbOf(song) {
  return song.thumbnail || song.thumbnails?.at(-1)?.url || '';
}
function isSaved(song) {
  return state.library.some(s => s.videoId === song.videoId);
}

/* ---------------- Navigation ---------------- */
function switchPage(page) {
  $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
  $$('.view').forEach(v => v.classList.add('hidden'));
  $(`#view-${page}`).classList.remove('hidden');
  if (page === 'library') renderLibrary();
  if (page === 'home') loadHome();
}
$$('.nav-item').forEach(n => n.addEventListener('click', () => switchPage(n.dataset.page)));

/* ---------------- Home ---------------- */
let homeLoaded = false;
async function loadHome() {
  if (homeLoaded) return;
  try {
    const r = await fetch(API.home()).then(r => r.json());
    if (!r.status) throw new Error('Gagal');
    homeLoaded = true;
    const root = $('#homeSections');
    root.innerHTML = '';
    r.result.sections.forEach(sec => {
      const row = document.createElement('div');
      row.innerHTML = `<div class="home-row-title">${sec.title}</div>`;
      const list = document.createElement('div');
      list.className = 'card-row';
      sec.items.forEach(it => {
        if (!it.videoId) return;
        const card = document.createElement('div');
        card.className = 'song-card';
        card.innerHTML = `
          <div class="song-card-img">
            <img loading="lazy" src="${thumbOf(it)}" alt="" onerror="this.style.display='none'">
            <div class="song-card-overlay">
              <button class="play-fab"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
            </div>
          </div>
          <div class="song-card-title">${it.title}</div>
          <div class="song-card-sub">${it.subtitle || ''}</div>`;
        card.addEventListener('click', () => {
          const queue = sec.items.filter(x => x.videoId).map(x => ({
            title: x.title, videoId: x.videoId, thumbnail: thumbOf(x),
            artist: x.subtitle || '', duration: ''
          }));
          playQueue(queue, sec.items.filter(x => x.videoId).findIndex(x => x.videoId === it.videoId));
        });
        list.appendChild(card);
      });
      row.appendChild(list);
      root.appendChild(row);
    });
  } catch (e) {
    $('#homeSections').innerHTML = `<div class="lyrics-empty">Gagal memuat beranda — ${e.message}</div>`;
  }
}

/* ---------------- Search ---------------- */
const searchInput = $('#searchInput');
const suggestBox = $('#suggestBox');
let suggestTimer = null, suggestIdx = -1;

searchInput.addEventListener('input', () => {
  clearTimeout(suggestTimer);
  const q = searchInput.value.trim();
  if (!q) { suggestBox.classList.remove('show'); return; }
  suggestTimer = setTimeout(async () => {
    try {
      const list = await fetch(API.suggest(q)).then(r => r.json());
      if (!Array.isArray(list) || !list.length) { suggestBox.classList.remove('show'); return; }
      suggestBox.innerHTML = list.slice(0, 7).map(s =>
        `<div class="suggest-item"><svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.6"/><path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="1.6"/></svg>${s}</div>`
      ).join('');
      suggestBox.classList.add('show');
      suggestIdx = -1;
      suggestBox.querySelectorAll('.suggest-item').forEach(el => {
        el.addEventListener('click', () => {
          searchInput.value = el.textContent.trim();
          suggestBox.classList.remove('show');
          doSearch(el.textContent.trim());
        });
      });
    } catch {}
  }, 220);
});

searchInput.addEventListener('keydown', (e) => {
  const items = suggestBox.querySelectorAll('.suggest-item');
  if (e.key === 'ArrowDown' && items.length) {
    e.preventDefault();
    suggestIdx = Math.min(suggestIdx + 1, items.length - 1);
    items.forEach((it, i) => it.classList.toggle('active', i === suggestIdx));
  } else if (e.key === 'ArrowUp' && items.length) {
    e.preventDefault();
    suggestIdx = Math.max(suggestIdx - 1, 0);
    items.forEach((it, i) => it.classList.toggle('active', i === suggestIdx));
  } else if (e.key === 'Enter') {
    suggestBox.classList.remove('show');
    const q = (suggestIdx >= 0 && items[suggestIdx]) ? items[suggestIdx].textContent.trim() : searchInput.value.trim();
    if (q) doSearch(q);
  } else if (e.key === 'Escape') {
    suggestBox.classList.remove('show');
  }
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-wrap')) suggestBox.classList.remove('show');
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== searchInput) {
    e.preventDefault(); searchInput.focus();
  }
});

async function doSearch(q) {
  switchPage('search');
  $('#searchMeta').textContent = `"${q}"`;
  $('#searchResults').innerHTML = '<div class="skeleton-row"></div>';
  try {
    const r = await fetch(API.search(q)).then(r => r.json());
    if (!r.status) throw new Error(r.message || 'Gagal');
    const songs = r.result.songs || [];
    $('#searchMeta').textContent = `${songs.length} hasil untuk "${q}"`;
    renderSongList($('#searchResults'), songs);
  } catch (e) {
    $('#searchResults').innerHTML = `<div class="lyrics-empty">${e.message}</div>`;
  }
}

/* ---------------- Song list render ---------------- */
function renderSongList(root, songs) {
  if (!songs.length) { root.innerHTML = '<div class="lyrics-empty">Tidak ada hasil</div>'; return; }
  root.innerHTML = '';
  songs.forEach((s, i) => {
    const item = document.createElement('div');
    item.className = 'song-item';
    item.dataset.vid = s.videoId;
    if (state.queue[state.index]?.videoId === s.videoId) item.classList.add('active');
    item.innerHTML = `
      <div class="song-index">${i + 1}</div>
      <div class="song-thumb"><img loading="lazy" src="${thumbOf(s)}" onerror="this.style.display='none'"></div>
      <div class="song-info">
        <div class="song-item-title">${s.title}</div>
        <div class="song-item-sub">${s.artist || s.subtitle || ''}${s.album ? ' • ' + s.album : ''}</div>
      </div>
      <div class="song-plays">${s.plays || ''}</div>
      <div class="song-dur">${s.duration || ''}</div>
      <div class="song-actions">
        <button class="mini-act save-btn" title="Simpan">
          <svg viewBox="0 0 24 24" fill="${isSaved(s) ? 'currentColor' : 'none'}"><path d="M12 21s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 11c0 5.5-7 10-7 10z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>
        </button>
      </div>`;
    item.addEventListener('click', (e) => {
      if (e.target.closest('.save-btn')) {
        e.stopPropagation();
        const idx = state.library.findIndex(x => x.videoId === s.videoId);
        if (idx >= 0) state.library.splice(idx, 1);
        else state.library.push(s);
        saveLibrary();
        e.target.closest('.save-btn').querySelector('svg').setAttribute('fill', isSaved(s) ? 'currentColor' : 'none');
        toast(isSaved(s) ? 'Ditambahkan ke playlist' : 'Dihapus dari playlist');
        return;
      }
      playQueue(songs, i);
    });
    root.appendChild(item);
  });
}

/* ---------------- Library ---------------- */
function renderLibrary() {
  renderSongList($('#libraryList'), state.library);
}

/* ---------------- Player core ---------------- */
async function playQueue(songs, index) {
  state.queue = songs.slice();
  state.index = index;
  await playCurrent();
}

async function playCurrent() {
  const song = state.queue[state.index];
  if (!song) return;
  updateNowPlaying(song);
  showMini(true);
  openFullPlayer();

  // loading state
  $('#fpPlay').innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="8" opacity=".35"/></svg>';

  try {
    const r = await fetch(API.stream(`${song.title} ${song.artist || ''}`.trim())).then(r => r.json());
    if (!r.status) throw new Error(r.message || 'Gagal ambil stream');
    audio.src = r.result.url;
    audio.play();
    state.playing = true;
    updatePlayIcons();
    // lyrics
    loadLyrics(song.videoId, song);
  } catch (e) {
    toast('Gagal memutar: ' + e.message);
    state.playing = false;
    updatePlayIcons();
  }
}

function updateNowPlaying(song) {
  const thumb = thumbOf(song);
  $('#miniThumb').innerHTML = `<img src="${thumb}" onerror="this.style.display='none'">`;
  $('#miniTitle').textContent = song.title;
  $('#miniArtist').textContent = song.artist || '';
  $('#fpCover').innerHTML = `<img src="${thumb}" onerror="this.style.display='none'">`;
  $('#fpTitle').textContent = song.title;
  $('#fpArtist').textContent = song.artist || '';
  $('#fpBg').style.backgroundImage = thumb ? `url("${thumb}")` : 'none';
  document.title = `${song.title} • MyMusic`;
  // highlight active rows
  $$('.song-item').forEach(el => {
    el.classList.toggle('active', el.dataset.vid === song.videoId);
  });
}

function updatePlayIcons() {
  const icons = [$('#miniPlay'), $('#fpPlay')];
  icons.forEach(btn => {
    if (!btn) return;
    btn.innerHTML = state.playing
      ? '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  });
  $('#fullPlayer').classList.toggle('playing', state.playing);
}

function togglePlay() {
  if (!audio.src) return;
  if (state.playing) { audio.pause(); state.playing = false; }
  else { audio.play(); state.playing = true; }
  updatePlayIcons();
}

function nextTrack(auto = false) {
  if (!state.queue.length) return;
  if (state.repeat === 2 && auto) { audio.currentTime = 0; audio.play(); return; }
  if (state.shuffle) {
    let ni;
    do { ni = Math.floor(Math.random() * state.queue.length); } while (state.queue.length > 1 && ni === state.index);
    state.index = ni;
  } else {
    if (state.index + 1 >= state.queue.length) {
      if (state.repeat === 1) state.index = 0;
      else if (auto) { state.playing = false; updatePlayIcons(); return; }
      else state.index = 0;
    } else state.index++;
  }
  playCurrent();
}

function prevTrack() {
  if (!state.queue.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  if (state.shuffle) {
    let ni;
    do { ni = Math.floor(Math.random() * state.queue.length); } while (state.queue.length > 1 && ni === state.index);
    state.index = ni;
  } else {
    state.index = (state.index - 1 + state.queue.length) % state.queue.length;
  }
  playCurrent();
}

/* ---------------- Audio events ---------------- */
audio.addEventListener('timeupdate', () => {
  const dur = audio.duration || 0;
  const cur = audio.currentTime || 0;
  const pct = dur ? (cur / dur) * 100 : 0;
  $('#miniProgressFill').style.width = pct + '%';
  const seek = $('#fpSeek');
  if (seek && document.activeElement !== seek) seek.value = pct;
  seek.style.backgroundSize = `${pct}% 100%`;
  $('#fpTimeCurrent').textContent = fmtTime(cur);
  $('#fpTimeTotal').textContent = fmtTime(dur);
  syncLyrics(cur);
});
audio.addEventListener('ended', () => nextTrack(true));
audio.addEventListener('play', () => { state.playing = true; updatePlayIcons(); });
audio.addEventListener('pause', () => { state.playing = false; updatePlayIcons(); });

$('#fpSeek').addEventListener('input', (e) => {
  if (!audio.duration) return;
  const pct = parseFloat(e.target.value);
  audio.currentTime = (pct / 100) * audio.duration;
});

/* ---------------- Player buttons ---------------- */
$('#miniPlay').addEventListener('click', togglePlay);
$('#fpPlay').addEventListener('click', togglePlay);
$('#miniNext').addEventListener('click', () => nextTrack(false));
$('#fpNext').addEventListener('click', () => nextTrack(false));
$('#fpPrev').addEventListener('click', prevTrack);
$('#miniExpand').addEventListener('click', openFullPlayer);
$('#fpClose').addEventListener('click', closeFullPlayer);
$('#fpShuffle').addEventListener('click', () => {
  state.shuffle = !state.shuffle;
  $('#fpShuffle').classList.toggle('active', state.shuffle);
  toast(state.shuffle ? 'Mode acak: ON' : 'Mode acak: OFF');
});
$('#fpRepeat').addEventListener('click', () => {
  state.repeat = (state.repeat + 1) % 3;
  $('#fpRepeat').classList.toggle('active', state.repeat > 0);
  toast(state.repeat === 0 ? 'Ulangi: OFF' : state.repeat === 1 ? 'Ulangi: Semua' : 'Ulangi: Satu');
});

/* ---------------- Full player open/close ---------------- */
function openFullPlayer() {
  const fp = $('#fullPlayer');
  fp.hidden = false;
  fp.classList.remove('closing');
}
function closeFullPlayer() {
  const fp = $('#fullPlayer');
  fp.classList.add('closing');
  setTimeout(() => { fp.hidden = true; fp.classList.remove('closing'); }, 380);
}

function showMini(v) { $('#miniPlayer').hidden = !v; }

/* ---------------- Tabs in full player ---------------- */
$('#fpTabLyrics').addEventListener('click', () => {
  $('#fpTabLyrics').classList.add('active');
  $('#fpTabQueue').classList.remove('active');
  $('#fpLyricsPanel').classList.remove('hidden');
  $('#fpQueuePanel').classList.add('hidden');
});
$('#fpTabQueue').addEventListener('click', () => {
  $('#fpTabQueue').classList.add('active');
  $('#fpTabLyrics').classList.remove('active');
  $('#fpQueuePanel').classList.remove('hidden');
  $('#fpLyricsPanel').classList.add('hidden');
  renderQueue();
});
$('#fpQueueBtn').addEventListener('click', () => $('#fpTabQueue').click());

/* ---------------- Queue ---------------- */
function renderQueue() {
  const root = $('#fpQueue');
  root.innerHTML = '';
  state.queue.forEach((s, i) => {
    const el = document.createElement('div');
    el.className = 'queue-item' + (i === state.index ? ' active' : '');
    el.innerHTML = `
      <div class="queue-thumb"><img src="${thumbOf(s)}" onerror="this.style.display='none'"></div>
      <div class="queue-meta">
        <div class="queue-title">${s.title}</div>
        <div class="queue-artist">${s.artist || ''}</div>
      </div>`;
    el.addEventListener('click', () => { state.index = i; playCurrent(); });
    root.appendChild(el);
  });
}

/* ---------------- Lyrics ---------------- */
async function loadLyrics(videoId, song) {
  state.lyrics = { type: 'none', lines: [] };
  state.currentLyricIdx = -1;
  $('#fpLyrics').innerHTML = '<div class="lyrics-empty" style="padding:40px 0">Memuat lirik…</div>';
  $('#lyricsMeta').textContent = `${song.title}`;
  try {
    const r = await fetch(API.lyrics(videoId)).then(r => r.json());
    if (r.status && r.result.lyrics && r.result.lyrics.lines.length) {
      state.lyrics = r.result.lyrics;
    } else {
      state.lyrics = { type: 'none', lines: [{ time: 0, text: 'Lirik tidak tersedia' }] };
    }
  } catch {
    state.lyrics = { type: 'none', lines: [{ time: 0, text: 'Gagal memuat lirik' }] };
  }
  renderLyrics();
}

function renderLyrics() {
  const fp = $('#fpLyrics');
  fp.innerHTML = '';
  state.lyrics.lines.forEach((line, i) => {
    const el = document.createElement('div');
    el.className = 'lyric-line';
    el.textContent = line.text;
    el.dataset.idx = i;
    el.addEventListener('click', () => {
      if (state.lyrics.type === 'synced') audio.currentTime = line.time;
    });
    fp.appendChild(el);
  });
  // also render on Lyrics page
  const page = $('#lyricsStage');
  page.innerHTML = '<div class="lyrics-page-scroll" id="lyricsPageScroll"></div>';
  const ps = $('#lyricsPageScroll');
  state.lyrics.lines.forEach((line, i) => {
    const el = document.createElement('div');
    el.className = 'lyrics-page-line';
    el.textContent = line.text;
    el.dataset.idx = i;
    ps.appendChild(el);
  });
}

function syncLyrics(cur) {
  if (state.lyrics.type !== 'synced' || !state.lyrics.lines.length) return;
  let idx = -1;
  for (let i = 0; i < state.lyrics.lines.length; i++) {
    if (state.lyrics.lines[i].time <= cur + 0.15) idx = i; else break;
  }
  if (idx === state.currentLyricIdx) return;
  state.currentLyricIdx = idx;
  $$('.lyric-line, .lyrics-page-line').forEach((el) => {
    const i = +el.dataset.idx;
    el.classList.toggle('active', i === idx);
    el.classList.toggle('past', i < idx);
  });
  const active = $(`.lyric-line[data-idx="${idx}"]`);
  if (active && !$('#fpLyricsPanel').classList.contains('hidden')) {
    active.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  const activePage = $(`.lyrics-page-line[data-idx="${idx}"]`);
  if (activePage) activePage.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------------- Theme ---------------- */
$('#btnTheme').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  const nxt = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', nxt);
  localStorage.setItem('mymusic_theme', nxt);
  toast(nxt === 'dark' ? 'Tema gelap' : 'Tema terang');
});
if (localStorage.getItem('mymusic_theme') === 'light') {
  document.documentElement.setAttribute('data-theme', 'light');
}

/* ---------------- Init ---------------- */
loadHome();
updatePlayIcons();
