/**
 * 溫暖自然系 Web Audio 音效（含動森風角色打字機語音 blip + 清晨滾粥底噪 + 港幣硬幣）
 */
window.SOUND = (() => {
  let ctx = null;
  let enabled = true;
  let ambientGain = null;
  let ambientStarted = false;
  let voicePitchMult = 1.0;
  let voiceVolMult = 1.0;

  // Marco 真人配音：開始顯示台詞時完整播放；換到下一句／下一幕時先淡出
  let currentVoiceAudio = null;
  let pendingVoiceAudio = null; // 瀏覽器自動播放政策擋住第一句時，等第一次點擊用同一個 audio 補播
  let pendingVoiceSrc = null;
  let pendingVoiceToken = 0;
  let lastVoiceSrc = null;      // 最近一次請求嘅配音，靜音後開聲可用同一句補播
  let currentLineVoiceSrc = null; // 當前畫面顯示緊嗰句嘅配音（由 game.js 更新）
  let voiceSeq = 0;             // 每次 playVoiceLine 派一個 token，舊句嘅非同步重試唔會復活
  const audioCache = new Map(); // src -> HTMLAudioElement：預載入後重用，第一句唔使等下載
  const activeFades = new Map(); // audio -> timer：每句各自一條淡出 timer，快速連點都唔會漏停
  const voiceTimers = new Map(); // audio -> { retry, watchdog }：播放失敗自救 + 播唔出聲睇門狗
  const VOICE_FADE_MS = 420;
  const VOICE_MAX_RETRY = 4;
  const BGM_VOLUME = 0.42; // BGM 調細聲：唔好蓋過 Marco 嘅真人配音
  let bgmAudio = null; // <audio id="bgm">：声音开关必须一并控制，否则静音后 BGM 照播

  function clearVoiceTimers(audio) {
    const t = voiceTimers.get(audio);
    if (t) {
      if (t.retry) clearTimeout(t.retry);
      if (t.watchdog) clearTimeout(t.watchdog);
      voiceTimers.delete(audio);
    }
  }

  function applyBgmVolume() {
    if (!bgmAudio) bgmAudio = document.getElementById('bgm');
    if (bgmAudio) { try { bgmAudio.volume = BGM_VOLUME; } catch (_) { } }
    return bgmAudio;
  }
  // DOM 一就绪就把 BGM 音量压低，唔使等到玩家第一次點擊
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyBgmVolume);
    else applyBgmVolume();
  }

  function stopVoiceAudio(audio) {
    if (!audio) return;
    const fade = activeFades.get(audio);
    if (fade) { clearInterval(fade.timer); activeFades.delete(audio); }
    // 作廢 token：之前嗰句遗留嘅非同步重試／睇門狗唔好再復活呢個 audio
    audio.__voiceToken = 0;
    clearVoiceTimers(audio);
    // 只喺指標真係唔喺開頭時先 seek：對 ct=0 嘅音檔設 currentTime=0 會令 Chrome
    // 重新缓冲（readyState 4→1），線上要幾百 ms 先出聲，就係「有時冇聲」嘅隱因。
    try { audio.pause(); if (audio.currentTime > 0.02) audio.currentTime = 0; } catch (_) { }
    try { audio.volume = 1; } catch (_) { }
    if (currentVoiceAudio === audio) currentVoiceAudio = null;
    if (pendingVoiceAudio === audio) { pendingVoiceAudio = null; pendingVoiceSrc = null; }
  }

  // 每句配音各自一條淡出 timer：快速連點跳過時，唔會因共用 timer 被覆蓋而漏停
  function fadeOutVoiceAudio(audio) {
    if (!audio || activeFades.has(audio)) return; // 已經喺度淡出／未開始：交返畀原有流程
    if (audio.paused) return;
    const startVol = (typeof audio.volume === 'number' && audio.volume > 0) ? audio.volume : 1;
    const nowFn = () => ((window.performance && performance.now) ? performance.now() : Date.now());
    const startAt = nowFn();
    const entry = { timer: null };
    entry.timer = setInterval(() => {
      const p = Math.min(1, (nowFn() - startAt) / VOICE_FADE_MS);
      try { audio.volume = Math.max(0, startVol * (1 - p)); } catch (_) { }
      if (p >= 1) {
        clearInterval(entry.timer);
        activeFades.delete(audio);
        stopVoiceAudio(audio); // 淡出完成：暫停並重置，保證完全冇聲
      }
    }, 30);
    activeFades.set(audio, entry);
  }

  function fadeOutVoiceLine() {
    pendingVoiceAudio = null;
    pendingVoiceSrc = null;
    const audio = currentVoiceAudio;
    currentVoiceAudio = null;
    if (audio) { audio.__voiceToken = 0; clearVoiceTimers(audio); }
    fadeOutVoiceAudio(audio);
  }

  // 場景切換／結尾／重開／靜音：即時停晒所有配音，唔留任何殘留
  function stopAllVoices() {
    pendingVoiceAudio = null;
    pendingVoiceSrc = null;
    currentVoiceAudio = null;
    currentLineVoiceSrc = null;
    activeFades.forEach((entry) => clearInterval(entry.timer));
    activeFades.clear();
    audioCache.forEach((audio) => stopVoiceAudio(audio));
  }

  function getVoiceAudio(src) {
    let audio = audioCache.get(src);
    if (!audio) {
      audio = new Audio(src);
      audio.preload = 'auto';
      audioCache.set(src, audio);
    }
    return audio;
  }

  // 開場前先把所有台詞語音載入：之後每次播放都直接用已緩衝嘅 audio，第一句即播、唔會空白
  // 載入失敗唔好當 ready：主動重新 load，並標記失敗畀播放階段再補一次，杜絕「有時冇聲」
  function preloadVoiceLines(srcs, onProgress) {
    const list = [...new Set((srcs || []).filter(Boolean))];
    if (!list.length) { if (onProgress) onProgress(0, 0); return Promise.resolve(); }
    let done = 0;
    const tick = () => {
      done += 1;
      if (onProgress) onProgress(done, list.length);
    };
    return Promise.all(list.map(src => new Promise((resolve) => {
      const audio = getVoiceAudio(src);
      if ((audio.__voiceReady && !audio.error) || audio.readyState >= 3) { tick(); resolve(); return; }
      let settled = false;
      let tries = 0;
      const finish = (failed) => {
        if (settled) return;
        settled = true;
        audio.removeEventListener('error', onError);
        audio.__voiceReady = !failed;
        audio.__voiceLoadFailed = !!failed;
        tick();
        resolve();
      };
      const onError = () => {
        if (settled) return;
        if (tries < 2) { tries += 1; try { audio.load(); } catch (_) { finish(true); } }
        else finish(true);
      };
      audio.addEventListener('canplaythrough', () => finish(false), { once: true });
      audio.addEventListener('loadeddata', () => finish(false), { once: true });
      audio.addEventListener('error', onError);
      audio.load();
      setTimeout(() => finish(!!audio.error), 8000); // 網絡慢／檔案出錯都要放玩家入去，唔好卡死
    })));
  }

  // 播放失敗自救：play() reject / 載入失敗 / resolve 咗但其實冇喺度播，都自動重試；
  // 用 token 保證「已經被下一句取代」嘅舊重試唔會復活，唔會兩把聲疊埋，亦唔會漏播。
  function scheduleVoiceRetry(audio, src, token, attempt) {
    if (attempt > VOICE_MAX_RETRY || token !== audio.__voiceToken || !enabled) return;
    const t = voiceTimers.get(audio) || {};
    if (t.retry) clearTimeout(t.retry);
    t.retry = setTimeout(() => {
      t.retry = null;
      if (token !== audio.__voiceToken || !enabled) return;
      attemptVoicePlay(audio, src, token, attempt);
    }, 160 + attempt * 160);
    voiceTimers.set(audio, t);
  }

  function attemptVoicePlay(audio, src, token, attempt) {
    if (token !== audio.__voiceToken || !enabled) return;
    const t = voiceTimers.get(audio) || {};
    if (t.watchdog) { clearTimeout(t.watchdog); t.watchdog = null; }
    // 檔案未載好或載入失敗：先重新 load 再播，唔好靜靜地冇聲
    if (audio.error || audio.__voiceLoadFailed || audio.readyState < 2) {
      try { audio.load(); audio.__voiceLoadFailed = false; } catch (_) { }
    }
    // 同樣只喺需要時先 seek，唔好對已缓衝好嘅音檔無謂咁重新載入
    try { if (audio.currentTime > 0.02) audio.currentTime = 0; } catch (_) { }
    try { audio.volume = 1; } catch (_) { }
    let p;
    try { p = audio.play(); } catch (_) {
      scheduleVoiceRetry(audio, src, token, attempt + 1);
      return;
    }
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (token !== audio.__voiceToken || !enabled) return;
        const name = (err && err.name) || '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          // 自動播放政策：記住同一個 Audio，等下一次用戶手勢 unlock() 補播
          pendingVoiceAudio = audio;
          pendingVoiceSrc = src;
          pendingVoiceToken = token;
          return;
        }
        scheduleVoiceRetry(audio, src, token, attempt + 1);
      });
    }
    // 睇門狗：有啲情況 play() resolve 咗但元素其實 still paused（解碼失敗／被系統暫停）
    t.watchdog = setTimeout(() => {
      if (token !== audio.__voiceToken || !enabled) return;
      if (audio.paused && audio.currentTime < 0.05) {
        scheduleVoiceRetry(audio, src, token, attempt + 1);
      }
    }, 700);
    voiceTimers.set(audio, t);
  }

  function playVoiceLine(src) {
    if (!enabled || !src) { fadeOutVoiceLine(); return; }
    const audio = getVoiceAudio(src);
    // 同一句被再次播放：取消佢未完嘅淡出，由頭重播
    const ownFade = activeFades.get(audio);
    if (ownFade) { clearInterval(ownFade.timer); activeFades.delete(audio); }
    // 目前在播嘅係另一句：照樣淡出（各自 timer，唔會互相踩）
    if (currentVoiceAudio && currentVoiceAudio !== audio) fadeOutVoiceAudio(currentVoiceAudio);
    // 其他所有仍在淡出／播放嘅舊句：全部淡出，快速連點都唔會留低殘聲
    audioCache.forEach((a) => {
      if (a !== audio && !a.paused) fadeOutVoiceAudio(a);
    });
    if (pendingVoiceAudio === audio) { pendingVoiceAudio = null; pendingVoiceSrc = null; }
    const token = ++voiceSeq;
    audio.__voiceToken = token;
    lastVoiceSrc = src;
    // seek / volume 统一由 attemptVoicePlay 处理，避免对已 ready 的音档重复 seek
    currentVoiceAudio = audio;
    if (!audio.__voiceEndedBound) {
      audio.__voiceEndedBound = true;
      audio.addEventListener('ended', () => {
        if (currentVoiceAudio === audio) currentVoiceAudio = null;
      });
    }
    attemptVoicePlay(audio, src, token, 1);
  }

  // 靜音後開聲、或畫面停留在某一句時補播：由 game.js 傳入當前句嘅 src
  function resumeVoiceLine(src) {
    if (!enabled || !src) return;
    const audio = getVoiceAudio(src);
    if (currentVoiceAudio === audio && !audio.paused && audio.volume > 0.05) return;
    playVoiceLine(src);
  }

  // game.js 每顯示一句就更新「當前句」，靜音後開聲只補播真正仲喺畫面上嗰句
  function setCurrentLineVoice(src) {
    currentLineVoiceSrc = src || null;
  }

  // 任何用戶手勢都即刻補播被自動播放政策擋住嗰句；用 capture phase，
  // 唔會被 game.js 嘅 stopPropagation 攔低（劇情／吧台過場都會 stopPropagation）。
  if (typeof document !== 'undefined') {
    const retryOnGesture = () => {
      if (pendingVoiceAudio && window.SOUND && window.SOUND.unlock) window.SOUND.unlock();
    };
    document.addEventListener('pointerdown', retryOnGesture, true);
    document.addEventListener('keydown', retryOnGesture, true);
  }

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx && !ambientStarted) {
      startAmbient();
    }
    return ctx;
  }

  function startAmbient() {
    if (!ctx || ambientStarted) return;
    ambientStarted = true;
    try {
      const sr = ctx.sampleRate;
      const len = sr * 2;
      const buf = ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.03 * white) / 1.03;
        data[i] = last * 2.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      ambientGain = ctx.createGain();
      ambientGain.gain.value = enabled ? 0.014 : 0;

      src.connect(filter);
      filter.connect(ambientGain);
      ambientGain.connect(ctx.destination);
      src.start();
    } catch (_) {}
  }

  function tone(freq, dur, type = 'sine', vol = 0.07, delay = 0, slideTo = null) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  // 動森風（Animalese）每字清晰柔和音節：暖音色低通濾波，唔刺耳但每個字都聽得清
  function voiceBlip(charId = 'uncle_chan') {
    const c = ensureCtx();
    if (!c) return;
    const profiles = (window.GAME_CONFIG && window.GAME_CONFIG.VOICE_PROFILES) || {};
    const p = profiles[charId] || { baseFreq: 320, spread: 80, type: 'triangle', vol: 0.13 };
    const f0 = (p.baseFreq + (Math.random() - 0.35) * p.spread) * voicePitchMult;
    const f1 = f0 * (0.94 + Math.random() * 0.24);
    const vol = Math.min(0.26, p.vol * voiceVolMult);
    const now = c.currentTime;

    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();

    osc.type = p.type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + 0.068);

    // Subtle harmonic layer gives Animal Crossing spoken warmth
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(f0 * 1.5, now);
    osc2.frequency.exponentialRampToValueAtTime(f1 * 1.48, now + 0.068);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, now);
    filter.Q.value = 1.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.085);
    osc2.stop(now + 0.085);
  }

  return {
    toggle() {
      enabled = !enabled;
      if (!bgmAudio) bgmAudio = applyBgmVolume();
      if (!enabled) {
        fadeOutVoiceLine();
        // BGM 係獨立 <audio>，唔歸 Web Audio ambientGain 管：一定要自己 pause，否則靜音後照播
        if (bgmAudio) {
          bgmAudio.dataset.mutedByGame = '1';
          bgmAudio.pause();
        }
      } else {
        // 開返聲：先解鎖 audio context，再喺玩家手勢入面將 BGM 播返
        ensureCtx();
        if (bgmAudio && bgmAudio.dataset.autoStarted === '1') {
          bgmAudio.play().catch(() => { });
        }
        // 靜音期間被 fade 走嘅當前句，開聲即刻補播（否則呢句永遠冇聲）。
        // 只補播「當前畫面」嗰句：無配音嘅句子 currentLineVoiceSrc 係 null，
        // 唔好退回 lastVoiceSrc，否則會喺阿伯台詞上錯播返上一句 Marco。
        if (!currentVoiceAudio && currentLineVoiceSrc) resumeVoiceLine(currentLineVoiceSrc);
      }
      if (ambientGain && ctx) {
        ambientGain.gain.setTargetAtTime(enabled ? 0.014 : 0, ctx.currentTime, 0.08);
      }
      return enabled;
    },
    isEnabled() { return enabled; },
    applyBgmVolume,
    preloadVoiceLines,
    playVoiceLine,
    resumeVoiceLine,
    setCurrentLineVoice,
    fadeOutVoiceLine,
    stopAllVoices,
    unlock() {
      ensureCtx();
      // 第一句被自動播放政策擋住時，玩家第一次點擊即刻用同一個 audio 補播；
      // 用返原本 token，唔會同之後新一句嘅播放撞車
      if (pendingVoiceAudio) {
        const audio = pendingVoiceAudio;
        const src = pendingVoiceSrc;
        const token = pendingVoiceToken;
        pendingVoiceAudio = null;
        pendingVoiceSrc = null;
        if (token === audio.__voiceToken && enabled) attemptVoicePlay(audio, src, token, 1);
      }
    },
    setVoiceParams(pitchMult, volMult) {
      if (typeof pitchMult === 'number') voicePitchMult = pitchMult;
      if (typeof volMult === 'number') voiceVolMult = volMult;
    },
    voiceBlip,
    arrive() {
      tone(659, 0.18, 'sine', 0.045, 0);
      tone(880, 0.28, 'sine', 0.04, 0.09);
    },
    pick() { tone(580, 0.07, 'triangle', 0.055, 0, 660); },
    chop() {
      tone(290, 0.045, 'triangle', 0.08, 0, 140);
      tone(760, 0.03, 'sine', 0.04, 0.01, 420);
    },
    drop() { tone(420, 0.09, 'sine', 0.06, 0, 310); },
    scoop() {
      tone(270, 0.14, 'sine', 0.07, 0, 410);
      tone(520, 0.12, 'triangle', 0.045, 0.07);
    },
    steamerDone() {
      tone(523.25, 0.22, 'sine', 0.075, 0);
      tone(783.99, 0.34, 'sine', 0.065, 0.1);
    },
    dialogueTick() {
      tone(680, 0.055, 'triangle', 0.045, 0, 740);
    },
    coin() {
      tone(1318, 0.11, 'triangle', 0.075, 0);
      tone(1760, 0.24, 'sine', 0.07, 0.06);
    },
    trash() { tone(185, 0.14, 'sine', 0.075, 0, 95); },
    wrong() {
      tone(310, 0.11, 'triangle', 0.05, 0);
      tone(245, 0.14, 'triangle', 0.05, 0.08);
    }
  };
})();
