/**
 * 《一碗早茶》核心引擎（動態均勻讓位 · 動森逐字語音 · 點背景續對話 · 高層級硬幣收銀）
 */
(() => {
  const CFG = window.GAME_CONFIG;
  const PACING = CFG.PACING;
  const LEVELS = window.LEVEL_DATA.days;

  // Marco 真人配音：key 係台詞原文，開始顯示該句就完整播放；玩家再點擊就淡出
  const MARCO_VOICE_LINES = {
    'Where do I get cutlery and sauce?': 'assets/audio/voice/marco_01_tableware.m4a?v=2',
    'Hey! This is the order slip! What you’re having, the bill — staff and regulars keep the whole place running on these! So easy to read!': 'assets/audio/voice/marco_02_order_paper.m4a?v=2',
    'Wow, so many grandpas and grandmas are already eating this early.': 'assets/audio/voice/marco_03_elder_eating.m4a?v=2',
    'Isn’t there a menu? Or a QR code to see what’s on offer?': 'assets/audio/voice/marco_04_menu_qr.m4a?v=2',
    'Together they form a service system centred on older people. These habits have survived because they fit the way older customers live.': 'assets/audio/voice/marco_05_elder_system.m4a?v=2',
    'Oh! So handmade food alone isn’t enough — these spaces and shared habits are just as important in a system built around older people!': 'assets/audio/voice/marco_06_handmade_space.m4a?v=2',
    'Wow, so the straws are over here! Again — you find them and take them yourself!': 'assets/audio/voice/marco_07_straw.m4a?v=2',
    'So that’s it! The food, helping yourself to cutlery and straws, the big-lettered order slips, then cash and Octopus — simple payment, one link after another.': 'assets/audio/voice/marco_10_full_chain.m4a?v=2',
    'Look! They’ve got all kinds of congee — plain, made-to-order, rice rolls, steamed cakes and sweet soups!': 'assets/audio/voice/marco_09_food_variety.m4a?v=2'
  };
  function playMarcoVoice(text) {
    const src = MARCO_VOICE_LINES[text];
    // 記住「當前畫面上呢句」嘅配音：靜音後開聲只補播真正仲喺度嗰句
    if (window.SOUND.setCurrentLineVoice) window.SOUND.setCurrentLineVoice(src || null);
    if (!src) return false;
    window.SOUND.playVoiceLine(src);
    return true;
  }

  let nextUid = 1;

  const state = {
    dayIndex: 0,
    running: false,
    sandboxMode: false, // test.html 測試沙盒模式（不自動推進關卡結算）
    dayEarnings: 0,
    totalServed: 0,
    totalCustomersInDay: 0,
    queue: [],
    spawnGapTimer: 0,
    actors: [],         // 持久化顧客陣列：{ uid, el, coinEl, xPct, charId, phase, typeTimer, ... }
    activeSpeakerUid: null, // 輪流發言鎖：任何時候只顯示 1 位顧客嘅對話氣泡，杜絕重疊！
    tray: [null, null], // 中間托盤 2 個大擺放位
    board: null,        // Day 4 切炸兩木砧板：{ itemId: 'rice_roll'|'youtiao'|'zhaliang', seasoned: false, madeAt }
    machines: {
      steamer_basket: { status: 'idle', progress: 0, outputItem: 'radish_cake' },
      soymilk_machine: { status: 'idle', progress: 0, outputItem: 'soymilk' }
    },
    selected: null,
    dragging: null,
    memoryQuotes: [],
    seenFoodCards: new Set(),
    cardPaused: false,
    debugHitboxes: false,
    lastActionAt: performance.now()
  };

  // DOM Elements
  const elStage = document.getElementById('stage');
  const elHudDay = document.getElementById('hud-day');
  const elCustomerZone = document.getElementById('customer-zone');
  const elCounterZone = document.getElementById('counter-zone');
  const elCoinsLayer = document.getElementById('coins-layer');
  const elDragGhost = document.getElementById('drag-ghost');
  const elCustomBg = document.getElementById('custom-bg-img');
  const elFallbackBg = document.getElementById('fallback-backdrop');
  const elTutorialLayer = document.getElementById('tutorial-layer');
  const elTutorialArc = document.getElementById('tutorial-arc-path');
  const elTutorialHand = document.getElementById('tutorial-hand');

  const elOverlayTitle = document.getElementById('overlay-title');
  const elOverlayRecipe = document.getElementById('overlay-recipe');
  const elOverlaySummary = document.getElementById('overlay-summary');

  let lastTick = performance.now();

  // =========================================================
  // INIT
  // =========================================================
  function init() {
    window.SPRITE_LIB.initPreload();
    if (elTutorialHand) {
      elTutorialHand.innerHTML = window.SPRITE_LIB.renderHandPointerSVG();
    }

    syncPacingCSSVars();

    document.addEventListener('sprite-loaded', (e) => {
      if (e.detail.url.startsWith('assets/bg.png')) {
        elCustomBg?.classList.remove('hidden');
        elFallbackBg?.classList.add('hidden');
      }
      renderHUD();
      buildCounterStations();
      state.actors.forEach(a => updateActorDOM(a));
    });

    document.getElementById('btn-start-day1')?.addEventListener('click', () => {
      window.SOUND.unlock();
      playIntroCutscene(() => startDay(0));
    });
    [1, 2, 3, 4, 5].forEach(d => {
      document.getElementById(`btn-jump-day${d}`)?.addEventListener('click', () => {
        window.SOUND.unlock();
        startDay(d - 1);
      });
    });
    document.getElementById('btn-close-recipe')?.addEventListener('click', () => {
      elOverlayRecipe?.classList.add('hidden');
    });

    // 全域聲音開關（固定在右上角，開場／遊戲／結局過場都見到）
    const btnSound = document.getElementById('btn-sound');
    const syncSoundBtn = () => {
      if (!btnSound) return;
      const on = window.SOUND.isEnabled ? window.SOUND.isEnabled() : true;
      btnSound.dataset.sound = on ? 'on' : 'off';
      btnSound.setAttribute('aria-pressed', on ? 'true' : 'false');
      btnSound.setAttribute('aria-label', on ? 'Mute sound' : 'Unmute sound');
    };
    btnSound?.addEventListener('click', () => {
      window.SOUND.unlock();
      window.SOUND.toggle();
      syncSoundBtn();
    });
    syncSoundBtn();

    // 點擊背景／空白區域也可直接推進正在進行嘅對話（不需只點對話框！）
    elStage?.addEventListener('pointerdown', (e) => {
      if (!state.running) return;
      // 忽略點擊操作台、硬幣、頂部按鈕、彈窗、調校面板、對話框本身（對話框有獨立事件）
      if (
        e.target.closest('.station') ||
        e.target.closest('.tray-item-slot') ||
        e.target.closest('.coin-collect-btn') ||
        e.target.closest('.story-bubble') ||
        e.target.closest('.hud-bar') ||
        e.target.closest('.sound-toggle') ||
        e.target.closest('.overlay-backdrop') ||
        e.target.closest('.tuner-panel')
      ) {
        return;
      }
      // 如果玩家正揀選咗食物並點擊顧客去上菜，就優先上菜唔搶點擊
      if (state.selected && e.target.closest('.customer-actor')) return;

      const speaking = state.actors.find(a => a.uid === state.activeSpeakerUid && a.phase !== 'leaving' && getActiveStoryText(a))
        || state.actors.find(a => a.phase !== 'leaving' && getActiveStoryText(a));
      if (speaking) {
        window.SOUND.unlock();
        markAction();
        handleStoryTap(speaking);
      }
    });

    // 首次任何點擊自動解鎖瀏覽器音訊上下文
    window.addEventListener('pointerdown', () => window.SOUND.unlock(), { passive: true });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'd' || e.key === 'D') {
        state.debugHitboxes = !state.debugHitboxes;
        elStage?.classList.toggle('debug-hitboxes', state.debugHitboxes);
      }
    });

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    buildCounterStations();
    initTuner();
    exposeTestAPI();
    requestAnimationFrame(gameLoop);

    // 正式遊戲頁（非測試台）：先預載語音並等玩家手勢解鎖音訊，再播開場動畫
    if (!document.querySelector('.test-sidebar')) {
      if (new URLSearchParams(window.location.search).has('skipPreload')) {
        playIntroCutscene(() => playStageIntroDialogue(() => startDay(0)));
      } else {
        startWithPreload();
      }
    }
  }

  // 開場預載彈窗：所有 Marco 配音先緩衝，完成後由「開始遊戲」點擊解鎖音訊並進場
  function startWithPreload() {
    const overlay = document.getElementById('preload-overlay');
    const btn = document.getElementById('btn-preload-start');
    const start = () => {
      window.SOUND.unlock();
      overlay?.classList.add('hidden');
      playIntroCutscene(() => playStageIntroDialogue(() => startDay(0)));
    };
    if (!overlay || !btn || !window.SOUND.preloadVoiceLines) { start(); return; }

    let ready = false;
    overlay.classList.remove('hidden'); // HTML 默认 hidden，必须在預載開始時顯示
    btn.addEventListener('click', () => { if (ready) start(); });
    const srcs = [...new Set(Object.values(MARCO_VOICE_LINES))];
    window.SOUND.preloadVoiceLines(srcs, () => {}).then(() => {
      ready = true;
      btn.disabled = false;
      btn.textContent = 'Start ▾';
    });
  }

  function restartFullExperience() {
    window.SOUND.stopAllVoices();
    state.running = false;
    state.sandboxMode = false;
    state.dayEarnings = 0;
    state.totalServed = 0;
    state.queue = [];
    state.seenFoodCards.clear();
    state.cardPaused = false;
    state.selected = null;
    state.dragging = null;
    state.tray = [null, null];
    state.board = null;
    state.machines.steamer_basket = { status: 'idle', progress: 0, outputItem: 'radish_cake' };
    state.machines.soymilk_machine = { status: 'idle', progress: 0, outputItem: 'soymilk' };
    clearAllActors();
    elStage?.classList.remove('is-afternoon');
    elOverlaySummary?.classList.add('hidden');
    elOverlayRecipe?.classList.add('hidden');
    document.getElementById('overlay-food-card')?.classList.add('hidden');
    renderHUD();
    renderTray();
    renderBoard();
    renderMachines();
    playIntroCutscene(() => playStageIntroDialogue(() => startDay(0)));
  }

  function syncPacingCSSVars() {
    if (!elStage) return;
    elStage.style.setProperty('--enter-ms', `${PACING.enterDurationMs}ms`);
    elStage.style.setProperty('--leave-ms', `${PACING.leaveDurationMs}ms`);
    elStage.style.setProperty('--slide-ms', `${PACING.slideDurationMs}ms`);
  }

  function markAction() {
    state.lastActionAt = performance.now();
  }

  function currentDayNum() {
    return LEVELS[state.dayIndex].dayNumber;
  }

  // =========================================================
  // OPENING CUTSCENE (3 幕過場：店門口 -> 坤記招牌 -> 店內實景 + 漸黑過渡)
  // =========================================================
  const INTRO_SCENES = [
    {
      bg: 'assets/intro_storefront.jpg?v=32',
      chip: '☀ 6:30 AM · Outside Kwan Kee Congee Shop',
      showStudent: true,
      lines: [
        {
          speaker: 'Marco',
          role: 'student',
          voiceChar: 'student',
          text: 'It’s only 6:30 in the morning and they’re already open?'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          voiceChar: 'neighbor',
          text: 'Aye. Us older folks have always come for morning tea at this hour. It’s been that way for years, so shops like this in Hong Kong open early to fit our routine.'
        }
      ]
    },
    {
      bg: 'assets/intro_signboard.jpg?v=36',
      chip: 'Kwan Kee · Established 1950',
      showStudent: false,
      autoHoldMs: 2100,
      playFootstepsMs: 2000,
      lines: []
    },
    {
      bg: 'assets/intro_interior_real.jpg?v=36',
      chip: '☀ 6:35 AM · Inside Kwan Kee',
      showStudent: true,
      lines: [
        {
          speaker: 'Marco',
          role: 'student',
          voiceChar: 'student',
          text: 'Wow, so many grandpas and grandmas are already eating this early.'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          voiceChar: 'neighbor',
          text: 'Aye. Places like this have become part of our daily routine — a neighbourhood hangout. We arrange to meet friends here early for morning tea.'
        }
      ]
    },
    {
      bg: 'assets/intro_menu_wall.jpg?v=37',
      chip: '☀ 6:36 AM · The big menu on the wall',
      showStudent: true,
      lines: [
        {
          speaker: 'Marco',
          role: 'student',
          voiceChar: 'student',
          text: 'Isn’t there a menu? Or a QR code to see what’s on offer?'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'Lad, we’ve been coming here for years — we don’t need any of that. If you forget what they serve, just look at the wall.'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'Look — big bold characters, easy to read. How are we supposed to make sense of menus in those new restaurants?'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'The places feel unfamiliar, we can’t read what’s on offer, and the food just doesn’t sit right.'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'This place suits us. I’ve known the owner for decades.'
        }
      ]
    }
  ];

  const OUTRO_SCENES = [
    {
      bg: 'assets/outro_condiments.jpg?v=42',
      bgPos: '20% 100%',
      chip: '☀ 7:15 AM · Help-yourself cutlery and sauces',
      showStudent: true,
      showElderOnStart: true,
      lines: [
        {
          speaker: 'Marco',
          role: 'student',
          showElder: true,
          voiceChar: 'student',
          text: 'Where do I get cutlery and sauce?'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'Haha! You help yourself to all of it. Nobody’s going to lay it out in front of you here.'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'It’s these little habits that keep old regulars like us coming back!'
        },
        {
          speaker: 'Marco',
          role: 'student',
          showElder: true,
          voiceChar: 'student',
          text: 'Oh! So handmade food alone isn’t enough — these spaces and shared habits are just as important in a system built around older people!'
        }
      ]
    },
    {
      bg: 'assets/outro_straw_can.jpg?v=44',
      bgPos: '50% 50%',
      chip: '☀ 7:18 AM · The straw tin by the wall',
      showStudent: true,
      showElderOnStart: true,
      lines: [
        {
          speaker: 'Marco',
          role: 'student',
          showElder: true,
          voiceChar: 'student',
          text: 'Wow, so the straws are over here! Again — you find them and take them yourself!'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'Aye! Nobody ever points these little things out. You just learn them after coming here long enough.'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'You youngsters don’t know these hidden habits yet, but come a few more times and you will.'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'It’s always the same crowd here, and it’s this familiar place that makes us feel at home.'
        }
      ]
    },
    {
      isBlackScreen: true,
      bg: '',
      chip: '',
      showStudent: false,
      showElderOnStart: false,
      lines: [
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          voiceChar: 'neighbor',
          text: 'That was a good meal. Properly satisfying.'
        }
      ]
    },
    {
      fadeWhite: true,
      bg: 'assets/outro_receipt.jpg?v=45',
      bgPos: '50% 50%',
      chip: '☀ 7:22 AM · The handwritten order slip',
      showStudent: true,
      showElderOnStart: true,
      lines: [
        {
          speaker: 'Marco',
          role: 'student',
          showElder: true,
          voiceChar: 'student',
          text: 'Hey! This is the order slip! What you’re having, the bill — staff and regulars keep the whole place running on these! So easy to read!'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'Aye! Looks simple enough, but everyone knows what it means — regulars even have their usual written down.'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'Big characters, clear at a glance — not like those digital orders today that make your eyes swim!'
        }
      ]
    },
    {
      bg: 'assets/outro_pay_1.jpg?v=47',
      bgPos: '50% 50%',
      chip: '☀ 7:25 AM · Paying in cash',
      showStudent: true,
      showElderOnStart: true,
      lines: [
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'Most people here still pay in cash or with an Octopus card. All this Alipay business — how would we know how to use it? Far too complicated!'
        },
        {
          speaker: 'Uncle Chan',
          role: 'elder',
          showElder: true,
          voiceChar: 'uncle_chan',
          text: 'This shop’s been like this for years, and us old folks don’t want any fancy new tricks!'
        }
      ]
    },
    {
      instantCut: true,
      playCashSfx: true,
      bg: 'assets/outro_pay_2.jpg?v=47',
      bgPos: '50% 50%',
      chip: '☀ 7:25 AM · Paying in cash',
      showStudent: true,
      showElderOnStart: true,
      lines: [
        {
          speaker: 'Marco',
          role: 'student',
          showElder: true,
          voiceChar: 'student',
          text: 'So that’s it! The food, helping yourself to cutlery and straws, the big-lettered order slips, then cash and Octopus — simple payment, one link after another.'
        },
        {
          speaker: 'Marco',
          role: 'student',
          showElder: true,
          voiceChar: 'student',
          text: 'Together they form a service system centred on older people. These habits have survived because they fit the way older customers live.'
        }
      ]
    },
    {
      bg: 'assets/outro_cover.jpg?v=48',
      bgPos: '50% 50%',
      heavyBlur: true,
      chip: '',
      showStudent: false,
      showElderOnStart: false,
      epilogueParagraphs: [
        'I chose to enter the tea shop in the first person — not merely to observe its layout from the outside, but to step into a space steeped in everyday life.',
        'Through on-site observation, photography, and documentation of the rhythms of interaction among older customers and the processes behind handmade food, I moved beyond a partial reading of which old fittings and traditional elements the shop has retained.',
        'Instead, through sustained field documentation, observation of movement patterns and the classification of details, I came to understand how these seemingly disparate elements — the environment, the food, the habits of sociability — layer onto and reinforce one another, <br>together constituting an informal community service space centred on the needs of older people.',
        'I also approached the shop through its handmade food and the rhythm of its daily operation, interrogating the meaning of these traditional details and interpreting how they sustain older customers’ lingering, socialising and everyday pace of life.',
        'Finally, through straightforward storytelling and an interactive website, <br>I have re-integrated these once isolated, surface-level spatial elements into a coherent spatial logic, <br>in order to demonstrate that this tea shop is not merely a place to eat, <br>but a community system centred on older people, shaped jointly by their habits of daily life, the design of space and traditional food culture.'
      ],
      lines: []
    }
  ];

  let introState = null;
  let footstepsAudio = null;
  let footstepsStopTimer = null;
  let cashAudio = null;

  function playCashSfx() {
    if (window.SOUND && !window.SOUND.isEnabled()) return;
    if (!cashAudio) {
      cashAudio = new Audio('assets/audio/cash_register.mp3?v=47');
    }
    cashAudio.currentTime = 0;
    cashAudio.volume = 0.8;
    cashAudio.play().catch(() => {});
  }

  function stopCashSfx() {
    if (cashAudio) {
      cashAudio.pause();
      cashAudio.currentTime = 0;
    }
  }

  function playFootsteps(durationMs = 2000) {
    stopFootsteps();
    if (window.SOUND && !window.SOUND.isEnabled()) return;
    if (!footstepsAudio) {
      footstepsAudio = new Audio('assets/audio/footsteps.mp3?v=38');
    }
    footstepsAudio.currentTime = 0;
    footstepsAudio.volume = 0.75;
    footstepsAudio.play().catch(() => {});
    footstepsStopTimer = setTimeout(stopFootsteps, durationMs);
  }

  function stopFootsteps() {
    if (footstepsStopTimer) {
      clearTimeout(footstepsStopTimer);
      footstepsStopTimer = null;
    }
    if (footstepsAudio) {
      footstepsAudio.pause();
      footstepsAudio.currentTime = 0;
    }
  }

  function playIntroCutscene(onFinish) {
    playCutscene(INTRO_SCENES, onFinish);
  }

  function playCutscene(scenes, onFinish) {
    const elIntro = document.getElementById('intro-cutscene');
    if (!elIntro || !scenes || scenes.length === 0) {
      if (onFinish) onFinish();
      return;
    }

    const elCharWrap = document.getElementById('intro-char-wrap');
    const elCharRight = document.getElementById('intro-char-right');
    const elDialogBox = document.getElementById('intro-dialogue-box');
    const elChip = document.getElementById('intro-time-chip');
    const elTag = document.getElementById('intro-speaker-tag');
    const elTyped = document.getElementById('intro-typed-text');
    const elCaret = document.getElementById('intro-next-caret');
    const elBg = elIntro.querySelector('.intro-bg-img');
    const elBlack = document.getElementById('intro-black-fade');
    const elEpilogue = document.getElementById('intro-epilogue-card');
    const elEpilogueBody = document.getElementById('intro-epilogue-body');

    if (introState && introState.timer) clearInterval(introState.timer);
    if (introState && introState.startTimeout) clearTimeout(introState.startTimeout);
    if (introState && introState.autoHoldTimer) clearTimeout(introState.autoHoldTimer);
    if (introState && introState.fadeTimeout) clearTimeout(introState.fadeTimeout);
    elOverlayTitle?.classList.add('hidden');

    introState = {
      sceneIdx: 0,
      lineIdx: 0,
      started: false,
      typing: false,
      transitioning: false,
      timer: null,
      startTimeout: null,
      autoHoldTimer: null,
      fadeTimeout: null,
      fullText: (scenes[0].lines[0] && scenes[0].lines[0].text) || '',
      closing: false,
      onFinish
    };

    function clearIntroTimers() {
      stopFootsteps();
      stopCashSfx();
      if (!introState) return;
      if (introState.timer) { clearInterval(introState.timer); introState.timer = null; }
      if (introState.startTimeout) { clearTimeout(introState.startTimeout); introState.startTimeout = null; }
      if (introState.autoHoldTimer) { clearTimeout(introState.autoHoldTimer); introState.autoHoldTimer = null; }
      if (introState.fadeTimeout) { clearTimeout(introState.fadeTimeout); introState.fadeTimeout = null; }
    }

    function applySceneVisuals(sceneIdx) {
      const sc = scenes[sceneIdx];
      if (elBg) {
        elBg.classList.toggle('is-hidden-scene', !!sc.isBlackScreen);
        elBg.classList.toggle('is-heavily-blurred', !!sc.heavyBlur);
        if (!sc.isBlackScreen) {
          elBg.src = sc.bg;
          elBg.style.objectPosition = sc.bgPos || '50% 50%';
          elBg.style.transform = '';
          elBg.style.animation = 'none';
          void elBg.offsetWidth;
          elBg.style.animation = '';
        }
      }
      if (elEpilogue) {
        if (sc.epilogueParagraphs && sc.epilogueParagraphs.length > 0) {
          if (elEpilogueBody) {
            elEpilogueBody.innerHTML = sc.epilogueParagraphs.map(t => `<p>${t}</p>`).join('');
          }
          elEpilogue.classList.remove('hidden');
        } else {
          elEpilogue.classList.add('hidden');
        }
      }
      if (elChip) {
        elChip.textContent = sc.chip || '';
        elChip.classList.toggle('is-hidden-scene', !sc.chip);
      }
      if (elCharWrap) {
        elCharWrap.classList.toggle('is-hidden-scene', !sc.showStudent);
        elCharWrap.classList.remove('is-dimmed');
      }
      if (elCharRight) {
        elCharRight.classList.toggle('is-hidden-scene', !sc.showElderOnStart);
        elCharRight.classList.remove('is-dimmed');
      }
      const hasLines = sc.lines && sc.lines.length > 0;
      if (elDialogBox) elDialogBox.classList.toggle('is-hidden-scene', !hasLines);
      if (elTyped) elTyped.textContent = '';
      elCaret?.classList.add('hidden');
    }

    function finishIntro() {
      if (!introState || introState.closing) return;
      introState.closing = true;
      introState.transitioning = true;
      clearIntroTimers();
      window.SOUND.stopAllVoices();

      const cb = introState.onFinish;
      if (elBlack) {
        elBlack.classList.remove('is-white');
        elBlack.classList.add('is-black');
        setTimeout(() => {
          introState = null;
          if (cb) cb();
          // 若 cb() 緊接開啟咗新一段過場（例如回到最開頭重新開始），保持顯示並由黑幕亮起
          if (introState) return;
          elIntro.classList.remove('is-visible');
          setTimeout(() => {
            if (introState) return;
            elIntro.classList.add('hidden');
            elBlack.classList.remove('is-black');
          }, 560);
        }, 460);
      } else {
        elIntro.classList.remove('is-visible');
        setTimeout(() => {
          elIntro.classList.add('hidden');
          introState = null;
          if (cb) cb();
        }, 560);
      }
    }

    function showLine(lineIdx, instant = false) {
      if (!introState || introState.closing) return;
      const sc = scenes[introState.sceneIdx];
      if (!sc.lines || lineIdx >= sc.lines.length) {
        if (introState.sceneIdx + 1 < scenes.length) {
          transitionToScene(introState.sceneIdx + 1);
        } else {
          finishIntro();
        }
        return;
      }

      const step = sc.lines[lineIdx];
      introState.lineIdx = lineIdx;
      introState.started = true;
      introState.fullText = step.text;
      // 有真人配音就播配音（完整播完），並關掉呢句嘅機械 blip，避免兩個聲疊埋一齊
      const hasVoice = playMarcoVoice(step.text);

      if (elTag) {
        elTag.textContent = step.speaker;
        elTag.classList.toggle('role-protagonist', step.role === 'protagonist');
        elTag.classList.toggle('role-elder', step.role === 'elder');
      }
      if (elCharWrap) {
        elCharWrap.classList.toggle('is-dimmed', step.role !== 'student');
      }
      if (elCharRight) {
        if (step.showElder) elCharRight.classList.remove('is-hidden-scene');
        elCharRight.classList.toggle('is-dimmed', step.role !== 'elder');
      }

      if (introState.timer) {
        clearInterval(introState.timer);
        introState.timer = null;
      }

      if (instant) {
        introState.typing = false;
        if (elTyped) elTyped.textContent = step.text;
        elCaret?.classList.remove('hidden');
        return;
      }

      introState.typing = true;
      if (elTyped) elTyped.textContent = '';
      elCaret?.classList.add('hidden');

      const chars = Array.from(step.text);
      let count = 0;
      const speed = Math.min(80, Math.max(40, PACING.typeSpeedMs || 80));

      introState.timer = setInterval(() => {
        if (!introState || introState.closing) return;
        count += 1;
        const ch = chars[count - 1] || '';
        if (elTyped) elTyped.textContent = chars.slice(0, count).join('');
        if (!hasVoice && ch && !/[，。！？…、\s:a-zA-Z0-9]/.test(ch)) {
          window.SOUND.voiceBlip(step.voiceChar);
        }
        if (count >= chars.length) {
          clearInterval(introState.timer);
          introState.timer = null;
          introState.typing = false;
          elCaret?.classList.remove('hidden');
        }
      }, speed);
    }

    function beginScenePlayback(sceneIdx) {
      if (!introState || introState.closing) return;
      const sc = scenes[sceneIdx];
      if (sc.playFootstepsMs) {
        playFootsteps(sc.playFootstepsMs);
      }
      if (sc.playCashSfx) {
        playCashSfx();
      }
      if (sc.epilogueParagraphs && sc.epilogueParagraphs.length > 0) {
        introState.started = true;
        introState.typing = false;
        return;
      }
      if (!sc.lines || sc.lines.length === 0) {
        introState.started = true;
        introState.typing = false;
        introState.autoHoldTimer = setTimeout(() => {
          if (!introState || introState.closing || introState.sceneIdx !== sceneIdx) return;
          if (sceneIdx + 1 < scenes.length) transitionToScene(sceneIdx + 1);
          else finishIntro();
        }, sc.autoHoldMs || 2400);
        return;
      }
      introState.startTimeout = setTimeout(() => {
        if (introState && !introState.started && !introState.closing && introState.sceneIdx === sceneIdx) {
          showLine(0, false);
        }
      }, 320);
    }

    function transitionToScene(nextIdx) {
      if (!introState || introState.closing || introState.transitioning) return;
      introState.transitioning = true;
      clearIntroTimers();
      window.SOUND.stopAllVoices();
      if (scenes[nextIdx].instantCut) {
        introState.sceneIdx = nextIdx;
        introState.lineIdx = 0;
        introState.started = false;
        introState.typing = false;
        introState.fullText = (scenes[nextIdx].lines[0] && scenes[nextIdx].lines[0].text) || '';
        applySceneVisuals(nextIdx);
        introState.transitioning = false;
        beginScenePlayback(nextIdx);
        return;
      }

      if (elBlack) {
        elBlack.classList.toggle('is-white', !!scenes[nextIdx].fadeWhite);
        elBlack.classList.add('is-black');
      }
      introState.fadeTimeout = setTimeout(() => {
        if (!introState || introState.closing) return;
        introState.sceneIdx = nextIdx;
        introState.lineIdx = 0;
        introState.started = false;
        introState.typing = false;
        introState.fullText = (scenes[nextIdx].lines[0] && scenes[nextIdx].lines[0].text) || '';

        applySceneVisuals(nextIdx);
        requestAnimationFrame(() => {
          if (elBlack) elBlack.classList.remove('is-black');
          introState.transitioning = false;
          beginScenePlayback(nextIdx);
        });
      }, 460);
    }

    // 初始進入第 0 幕
    applySceneVisuals(0);
    // 開場限定：學生淡入入場（重開時亦會重播；後續幕不受影響）
    // 注意：動畫結束一定要摘掉 is-entering，否則它的 fill 狀態會蓋過
    // .is-hidden-scene 的 opacity:0，令之後唔需要學生嘅鏡頭都見到佢。
    if (scenes === INTRO_SCENES && elCharWrap) {
      const clearEnter = () => elCharWrap.classList.remove('is-entering');
      elCharWrap.classList.remove('is-entering');
      void elCharWrap.offsetWidth; // 強制 reflow，確保動畫每次都能重新觸發
      elCharWrap.classList.add('is-entering');
      elCharWrap.addEventListener('animationend', clearEnter, { once: true });
      // 保險：動畫被節流／無動畫環境時，靠計時器收尾（1.2s + 0.3s 延遲 + 餘量）
      setTimeout(clearEnter, 1800);
    }
    if (elBlack) {
      elBlack.classList.remove('is-white');
      elBlack.classList.remove('is-black');
    }
    elIntro.classList.remove('hidden');
    requestAnimationFrame(() => elIntro.classList.add('is-visible'));

    elIntro.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!introState || introState.closing || introState.transitioning) return;
      window.SOUND.unlock();
      // 唔好喺每次點擊都淡出配音：點擊好多時只係「跳過打字」而非換句，
      // 一刀切淡出會令當前句配音消失又唔會重播 → 就係「有時冇聲」嘅主因。

      const sc = scenes[introState.sceneIdx];
      // 純畫面鏡頭（例如第 2 幕招牌、結尾自述畫面）：點擊直接漸黑切入下一幕／結束
      if (!sc.lines || sc.lines.length === 0) {
        if (introState.autoHoldTimer) {
          clearTimeout(introState.autoHoldTimer);
          introState.autoHoldTimer = null;
        }
        window.SOUND.dialogueTick();
        if (introState.sceneIdx + 1 < scenes.length) transitionToScene(introState.sceneIdx + 1);
        else finishIntro();
        return;
      }

      // 尚未開始打字時點擊：直接跳過延遲與打字過程，立即顯示第一句完整話！
      if (!introState.started) {
        if (introState.startTimeout) {
          clearTimeout(introState.startTimeout);
          introState.startTimeout = null;
        }
        window.SOUND.dialogueTick();
        showLine(0, true);
        return;
      }
      // 正在逐字彈出時點擊：立即跳過打字，直接展示完整一句話！
      if (introState.typing) {
        clearInterval(introState.timer);
        introState.timer = null;
        introState.typing = false;
        if (elTyped) elTyped.textContent = introState.fullText;
        elCaret?.classList.remove('hidden');
        window.SOUND.dialogueTick();
        return;
      }
      // 真正要換句／換幕：先淡出上一句配音，下一句如有配音會重新播放
      window.SOUND.fadeOutVoiceLine();
      window.SOUND.dialogueTick();
      showLine(introState.lineIdx + 1, false);
    };

    beginScenePlayback(0);
  }

  // =========================================================
  // STAGE INTRO DIALOGUE (第 5 幕：實機全食材吧台 + 正面學生與長者)
  // =========================================================
  const STAGE_INTRO_LINES = [
    {
      speaker: 'Marco',
      role: 'student',
      voiceChar: 'student',
      text: 'Look! They’ve got all kinds of congee — plain, made-to-order, rice rolls, steamed cakes and sweet soups!'
    },
    {
      speaker: 'Marco',
      role: 'student',
      voiceChar: 'student',
      text: 'The food is soft, and they cut it into small pieces —'
    },
    {
      speaker: 'Marco',
      role: 'student',
      voiceChar: 'student',
      text: 'perfect for older people who have trouble chewing.'
    },
    {
      speaker: 'Uncle Chan',
      role: 'elder',
      voiceChar: 'uncle_chan',
      text: 'That’s right! I’m here every day!'
    },
    {
      speaker: 'Uncle Chan',
      role: 'elder',
      voiceChar: 'uncle_chan',
      text: 'The congee’s nice and soft, the rice rolls slip down easy —'
    },
    {
      speaker: 'Uncle Chan',
      role: 'elder',
      voiceChar: 'uncle_chan',
      text: 'only a place like this still suits our old tastes!'
    }
  ];

  let stageIntroState = null;

  function playStageIntroDialogue(onFinish) {
    const elOverlay = document.getElementById('stage-intro-overlay');
    if (!elOverlay) {
      if (onFinish) onFinish();
      return;
    }

    const elTag = document.getElementById('stage-speaker-tag');
    const elTyped = document.getElementById('stage-typed-text');
    const elCaret = document.getElementById('stage-next-caret');

    state.running = false;
    state.queue = [];
    buildCounterStations();
    clearAllActors();

    const studentActor = spawnCustomer({
      id: 'stage_intro_student',
      charId: 'student',
      name: 'Student',
      isUsualOrder: true,
      order: [],
      arrivalLines: []
    });
    const elderActor = spawnCustomer({
      id: 'stage_intro_elder',
      charId: 'uncle_chan',
      name: 'Elder',
      isUsualOrder: true,
      order: [],
      arrivalLines: []
    });

    if (stageIntroState && stageIntroState.timer) clearInterval(stageIntroState.timer);
    if (stageIntroState && stageIntroState.startTimeout) clearTimeout(stageIntroState.startTimeout);

    stageIntroState = {
      lineIdx: 0,
      started: false,
      typing: false,
      timer: null,
      startTimeout: null,
      fullText: STAGE_INTRO_LINES[0].text,
      closing: false,
      onFinish
    };

    if (elTyped) elTyped.textContent = '';
    elCaret?.classList.add('hidden');
    elOverlay.classList.remove('hidden');
    requestAnimationFrame(() => elOverlay.classList.add('is-visible'));

    function finishStageIntro() {
      if (!stageIntroState || stageIntroState.closing) return;
      stageIntroState.closing = true;
      if (stageIntroState.timer) { clearInterval(stageIntroState.timer); stageIntroState.timer = null; }
      if (stageIntroState.startTimeout) { clearTimeout(stageIntroState.startTimeout); stageIntroState.startTimeout = null; }
      window.SOUND.stopAllVoices();

      elOverlay.classList.remove('is-visible');
      const cb = stageIntroState.onFinish;
      setTimeout(() => {
        elOverlay.classList.add('hidden');
        clearAllActors();
        stageIntroState = null;
        if (cb) cb();
      }, 460);
    }

    function showStageLine(idx, instant = false) {
      if (!stageIntroState || stageIntroState.closing) return;
      if (idx >= STAGE_INTRO_LINES.length) {
        finishStageIntro();
        return;
      }

      const step = STAGE_INTRO_LINES[idx];
      stageIntroState.lineIdx = idx;
      stageIntroState.started = true;
      stageIntroState.fullText = step.text;
      const hasVoice = playMarcoVoice(step.text);

      if (elTag) {
        elTag.textContent = step.speaker;
        elTag.classList.toggle('role-elder', step.role === 'elder');
      }
      studentActor?.el?.classList.toggle('is-intro-dimmed', step.role !== 'student');
      elderActor?.el?.classList.toggle('is-intro-dimmed', step.role !== 'elder');

      if (stageIntroState.timer) {
        clearInterval(stageIntroState.timer);
        stageIntroState.timer = null;
      }

      if (instant) {
        stageIntroState.typing = false;
        if (elTyped) elTyped.textContent = step.text;
        elCaret?.classList.remove('hidden');
        return;
      }

      stageIntroState.typing = true;
      if (elTyped) elTyped.textContent = '';
      elCaret?.classList.add('hidden');

      const chars = Array.from(step.text);
      let count = 0;
      const speed = Math.min(80, Math.max(40, PACING.typeSpeedMs || 80));

      stageIntroState.timer = setInterval(() => {
        if (!stageIntroState || stageIntroState.closing) return;
        count += 1;
        const ch = chars[count - 1] || '';
        if (elTyped) elTyped.textContent = chars.slice(0, count).join('');
        if (!hasVoice && ch && !/[，。！？…、\s:a-zA-Z0-9]/.test(ch)) {
          window.SOUND.voiceBlip(step.voiceChar);
        }
        if (count >= chars.length) {
          clearInterval(stageIntroState.timer);
          stageIntroState.timer = null;
          stageIntroState.typing = false;
          elCaret?.classList.remove('hidden');
        }
      }, speed);
    }

    elOverlay.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!stageIntroState || stageIntroState.closing) return;
      window.SOUND.unlock();
      // 跳過打字嗰下點擊唔好掐掉配音，只喺真正換句時先淡出

      if (!stageIntroState.started) {
        if (stageIntroState.startTimeout) {
          clearTimeout(stageIntroState.startTimeout);
          stageIntroState.startTimeout = null;
        }
        window.SOUND.dialogueTick();
        showStageLine(0, true);
        return;
      }
      if (stageIntroState.typing) {
        clearInterval(stageIntroState.timer);
        stageIntroState.timer = null;
        stageIntroState.typing = false;
        if (elTyped) elTyped.textContent = stageIntroState.fullText;
        elCaret?.classList.remove('hidden');
        window.SOUND.dialogueTick();
        return;
      }
      // 真正換句：先淡出上一句配音
      window.SOUND.fadeOutVoiceLine();
      window.SOUND.dialogueTick();
      showStageLine(stageIntroState.lineIdx + 1, false);
    };

    stageIntroState.startTimeout = setTimeout(() => {
      if (stageIntroState && !stageIntroState.started && !stageIntroState.closing) {
        showStageLine(0, false);
      }
    }, 360);
  }

  // =========================================================
  // DAY SETUP
  // =========================================================
  function startDay(dayIdx) {
    const dayCfg = LEVELS[dayIdx];
    state.sandboxMode = false;
    state.dayIndex = dayIdx;
    state.running = true;
    state.dayEarnings = 0;
    state.totalServed = 0;
    state.totalCustomersInDay = dayCfg.customers.length;
    state.queue = dayCfg.customers.map(c => ({ ...c }));
    state.spawnGapTimer = 0.9;
    clearAllActors();
    state.tray = [null, null];
    state.board = null;
    state.machines.steamer_basket = { status: 'idle', progress: 0, outputItem: 'radish_cake' };
    state.machines.soymilk_machine = { status: 'idle', progress: 0, outputItem: 'soymilk' };
    state.selected = null;
    state.dragging = null;
    state.memoryQuotes = [];
    elStage?.classList.remove('is-afternoon');
    markAction();

    elOverlayTitle?.classList.add('hidden');
    elOverlaySummary?.classList.add('hidden');
    elOverlayRecipe?.classList.add('hidden');

    buildCounterStations();
    renderHUD();
    renderTray();
    renderBoard();
    renderMachines();
  }

  function clearAllActors() {
    state.actors.forEach(a => {
      if (a.typeTimer) clearInterval(a.typeTimer);
      a.el?.remove();
      a.coinEl?.remove();
    });
    state.actors = [];
    state.activeSpeakerUid = null;
    if (elCustomerZone) elCustomerZone.innerHTML = '';
    if (elCoinsLayer) elCoinsLayer.innerHTML = '';
  }

  // =========================================================
  // BUILD COUNTER STATIONS
  // =========================================================
  function buildCounterStations() {
    if (!elCounterZone) return;
    const dayNum = currentDayNum();
    elCounterZone.innerHTML = '';

    CFG.STATIONS.forEach(st => {
      if (st.unlockDay > dayNum) return;

      const div = document.createElement('div');
      const rowCls = st.y < 45 ? 'row-back' : 'row-front';
      div.className = `station station-${st.type} zone-${st.zone || 'prep'} size-${st.size || 'medium'} ${rowCls}`;
      div.id = `station-${st.id}`;
      div.dataset.stationId = st.id;
      div.dataset.zone = st.zone || 'prep';
      div.style.left = `${st.x}%`;
      div.style.top = `${st.y}%`;
      div.style.width = `${st.w}%`;
      div.style.height = `${st.h}%`;

      const zoneNames = { congee: 'Congee', prep: 'Prep', drink: 'Steam & drinks' };
      const debugBadge = `<span class="station-debug-badge">[${zoneNames[st.zone] || ''}] ${st.id}</span>`;
      const propHTML = window.SPRITE_LIB.renderStationPropHTML(st);

      if (st.type === 'tray') {
        div.innerHTML = `${debugBadge}${propHTML}<div class="tray-slots" id="tray-slots"></div>`;
      } else if (st.type === 'pot') {
        div.innerHTML = `
          ${debugBadge}
          <div class="pot-steam-layer">
            <span class="pot-steam-wisp"></span>
            <span class="pot-steam-wisp w2"></span>
            <span class="pot-steam-wisp w3"></span>
          </div>
          ${propHTML}
        `;
      } else if (st.type === 'machine') {
        const initSrc = st.id === 'steamer_basket'
          ? 'assets/stations/steamer_empty.png?v=21'
          : st.propImg;
        const initProp = `<img class="station-prop-img" id="machine-img-${st.id}" src="${initSrc}" alt="" draggable="false" />`;
        div.innerHTML = `
          ${debugBadge}
          ${initProp}
          <div class="steamer-ring-wrap hidden" id="ring-wrap-${st.id}">
            <svg viewBox="0 0 36 36" class="steamer-ring-svg">
              <circle class="bg" cx="18" cy="18" r="14"></circle>
              <circle class="fg" id="ring-fg-${st.id}" cx="18" cy="18" r="14" stroke-dasharray="87.96" stroke-dashoffset="87.96"></circle>
            </svg>
          </div>
          <div class="steamer-ready-item hidden" id="ready-item-${st.id}">
            ${window.SPRITE_LIB.renderItemHTML(st.outputItem, { sizeClass: 'sprite-md' })}
          </div>
        `;
      } else if (st.type === 'board') {
        div.innerHTML = `${debugBadge}${propHTML}<div class="prep-board-item hidden" id="prep-board-item"></div>`;
      } else {
        div.innerHTML = `${debugBadge}${propHTML}`;
      }

      div.addEventListener('pointerdown', (e) => onStationPointerDown(e, st));
      elCounterZone.appendChild(div);
    });

    CFG.RESERVED_SLOTS.forEach(rs => {
      const rdiv = document.createElement('div');
      rdiv.className = 'reserved-slot-debug';
      rdiv.style.left = `${rs.x}%`;
      rdiv.style.top = `${rs.y}%`;
      rdiv.style.width = `${rs.w}%`;
      rdiv.style.height = `${rs.h}%`;
      rdiv.textContent = rs.note;
      elCounterZone.appendChild(rdiv);
    });

    renderTray();
    renderBoard();
    renderMachines();
  }

  // =========================================================
  // GAME LOOP
  // =========================================================
  function gameLoop(now) {
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;

    if (state.running && !state.cardPaused) {
      if (!state.sandboxMode) updateSpawning(dt);
      updateCommuterClock(dt);
      updateMachines(dt);
      updateCongeeCooling(now);
      updateTutorialHand(now);
    } else {
      elTutorialLayer?.classList.add('hidden');
    }

    requestAnimationFrame(gameLoop);
  }

  // 預設一個一個來；僅當下一位明確設 allowOverlapWithPrev: true 時，先同框進入觸發讓位
  function updateSpawning(dt) {
    if (state.queue.length === 0) return;
    const nextCfg = state.queue[0];
    const presentCount = state.actors.filter(a => a.phase !== 'leaving').length;

    const maxAllowed = nextCfg.allowOverlapWithPrev ? 2 : 1;
    if (presentCount >= maxAllowed) return;

    state.spawnGapTimer -= dt;
    if (state.spawnGapTimer <= 0) {
      state.queue.shift();
      spawnCustomer(nextCfg);

      const following = state.queue[0];
      if (following) {
        state.spawnGapTimer = following.allowOverlapWithPrev
          ? (following.delayOffsetSec || 2.5)
          : (currentDayNum() === 1 ? PACING.day1CustomerGapSec : PACING.day2CustomerGapSec);
      }
    }
  }

  function spawnCustomer(cfg) {
    const uid = nextUid++;
    const charScale = (CFG.CHAR_SCALES && CFG.CHAR_SCALES[cfg.charId]) || 1.0;
    if (cfg.isAfternoonShift) {
      elStage?.classList.add('is-afternoon');
    }
    const normalizedOrder = (cfg.order || ['plain_congee']).map(entry => {
      if (typeof entry === 'string') return { itemId: entry, needCondiment: false, served: false };
      return { itemId: entry.itemId, needCondiment: !!entry.needCondiment, served: false };
    });

    const actor = {
      ...cfg,
      uid,
      charScale,
      remainingOrder: normalizedOrder,
      phase: 'waiting', // waiting -> leaving（送齊即走）；配咗 departLines 嘅客人（開局陳伯）會先進 'farewell' 講完告別對白再走
      orderRevealed: !cfg.isUsualOrder,
      storyStage: null, // 'pre' | 'arrival' | 'post' | null
      storyIndex: 0,
      typedFullText: '',
      typedCount: 0,
      typeDone: true,
      typeTimer: null,
      receivedColdCongee: false,
      patience: PACING.commuterPatienceSec,
      maxPatience: PACING.commuterPatienceSec,
      billTotal: normalizedOrder.reduce((sum, o) => sum + (CFG.ITEMS[o.itemId]?.price || 0), 0),
      xPct: 50,
      el: null,
      coinEl: null
    };

    if (cfg.preOrderLine) {
      actor.storyStage = 'pre';
      actor.storyIndex = 0;
    } else if (cfg.arrivalLines && cfg.arrivalLines.length > 0) {
      actor.storyStage = 'arrival';
      actor.storyIndex = 0;
    }

    // Create persistent DOM node for smooth sliding + smooth fade-in/out!
    const el = document.createElement('div');
    el.className = 'customer-actor';
    el.id = `actor-${uid}`;
    el.dataset.uid = String(uid);
    el.style.setProperty('--char-scale', String(charScale));
    el.innerHTML = `
      <div class="order-bubble hidden"></div>
      <div class="story-bubble hidden">
        <span class="story-typed"></span><span class="story-advance-dot hidden">▾</span>
      </div>
      <div class="customer-visual">
        ${window.SPRITE_LIB.renderCharHTML(actor.charId)}
      </div>
    `;

    // Bind story bubble click
    const sb = el.querySelector('.story-bubble');
    sb.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      window.SOUND.unlock();
      markAction();
      handleStoryTap(actor);
    });

    // Bind tap-to-serve on actor
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.story-bubble')) return;
      if (state.selected && actor.phase === 'waiting') {
        e.stopPropagation();
        markAction();
        attemptServeCustomer(actor, state.selected);
      }
    });

    actor.el = el;
    elCustomerZone.appendChild(el);
    state.actors.push(actor);

    // Position all active actors evenly BEFORE fading in (existing ones glide smoothly!)
    layoutActors(uid);
    updateActorDOM(actor);
    window.SOUND.arrive();

    // Trigger smooth fade-in on next frame
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (actor.phase !== 'leaving') {
          el.classList.add('is-present');
        }
      });
    });

    // Start Animal Crossing typewriter via single-speaker turn queue (zero overlap!)
    if (getActiveStoryText(actor)) {
      requestSpeak(actor);
    }

    return actor;
  }

  // 動態均勻分配 1人(50%) / 2人(31%, 69%) / 3人(19%, 50%, 81%) 並平滑讓位！
  function layoutActors(newlyAddedUid = null) {
    const present = state.actors.filter(a => a.phase !== 'leaving');
    const count = Math.min(3, present.length);
    if (count === 0) return;

    const coords = CFG.SLOT_LAYOUTS[count] || [50];
    present.forEach((actor, idx) => {
      const targetX = coords[idx] ?? 50;
      actor.xPct = targetX;
      if (actor.el) {
        // 新入場嗰位直接喺目標位淡入，舊嗰位就會由原本位置平滑滑動讓位！
        if (actor.uid === newlyAddedUid) {
          const prevTransition = actor.el.style.transition;
          actor.el.style.transition = 'none';
          actor.el.style.left = `${targetX}%`;
          void actor.el.offsetWidth;
          actor.el.style.transition = prevTransition;
        } else {
          actor.el.style.left = `${targetX}%`;
        }
        actor.el.classList.toggle('align-right', targetX > 60);
      }
      if (actor.coinEl) {
        actor.coinEl.style.left = `${targetX}%`;
      }
    });
  }

  function updateActorDOM(actor) {
    if (!actor.el) return;
    actor.el.style.setProperty('--char-scale', String((CFG.CHAR_SCALES && CFG.CHAR_SCALES[actor.charId]) || actor.charScale || 1));

    // Update order bubble (pure pictorial!)
    const ob = actor.el.querySelector('.order-bubble');
    if (ob) {
      if (actor.phase === 'waiting' && actor.orderRevealed) {
        const iconsHTML = actor.remainingOrder.map(o => {
          let hintHTML = '';
          if (!o.served) {
            if (o.itemId === 'beef_congee') {
              hintHTML = `<div class="mini-recipe-hint">${window.SPRITE_LIB.renderItemHTML('plain_congee', { sizeClass: 'sprite-sm' })}+${window.SPRITE_LIB.renderItemHTML('topping_beef', { sizeClass: 'sprite-sm' })}</div>`;
            } else if (o.itemId === 'century_congee') {
              hintHTML = `<div class="mini-recipe-hint">${window.SPRITE_LIB.renderItemHTML('plain_congee', { sizeClass: 'sprite-sm' })}+${window.SPRITE_LIB.renderItemHTML('topping_century', { sizeClass: 'sprite-sm' })}</div>`;
            } else if (o.itemId === 'zhaliang') {
              hintHTML = `<div class="mini-recipe-hint">${window.SPRITE_LIB.renderItemHTML('rice_roll', { sizeClass: 'sprite-sm' })}+${window.SPRITE_LIB.renderItemHTML('youtiao', { sizeClass: 'sprite-sm' })}</div>`;
            }
          }
          const condTag = (o.needCondiment && !o.served)
            ? `<span class="order-condiment-tag" title="Add soy sauce and pepper">${window.SPRITE_LIB.renderItemHTML('condiments', { sizeClass: 'sprite-sm' })}</span>`
            : '';
          return `
            <div class="order-icon-item ${o.served ? 'is-done' : ''}">
              ${condTag}
              ${window.SPRITE_LIB.renderItemHTML(o.itemId, { sizeClass: 'sprite-md' })}
              ${hintHTML}
            </div>
          `;
        }).join('');
        const clockHTML = actor.isHurried
          ? `<svg viewBox="0 0 18 18" class="commuter-clock-ring"><circle class="bg" cx="9" cy="9" r="7"></circle><circle class="fg" cx="9" cy="9" r="7" stroke-dasharray="44" stroke-dashoffset="0"></circle></svg>`
          : '';
        ob.innerHTML = iconsHTML + clockHTML;
        ob.classList.remove('hidden');
      } else {
        ob.classList.add('hidden');
      }
    }

    // Update character visual if sprites just finished loading
    const vis = actor.el.querySelector('.customer-visual');
    if (vis && !vis.querySelector('img.char-sprite-img')) {
      vis.innerHTML = window.SPRITE_LIB.renderCharHTML(actor.charId);
    }

    // Sync dedicated high-z coin button on #coins-layer
    syncActorCoin(actor);
  }

  function syncActorCoin(actor) {
    if (!elCoinsLayer) return;
    if (actor.phase === 'paying') {
      if (!actor.coinEl) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'coin-collect-btn';
        btn.dataset.coinUid = String(actor.uid);
        btn.setAttribute('aria-label', 'Collect payment');
        btn.style.left = `${actor.xPct}%`;
        btn.innerHTML = window.SPRITE_LIB.renderCoinsSVG();
        btn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          window.SOUND.unlock();
          markAction();
          collectPayment(actor);
        });
        actor.coinEl = btn;
        elCoinsLayer.appendChild(btn);
      } else {
        actor.coinEl.style.left = `${actor.xPct}%`;
      }
    } else if (actor.coinEl) {
      actor.coinEl.remove();
      actor.coinEl = null;
    }
  }

  // =========================================================
  // ANIMAL CROSSING TYPEWRITER + TAP-TO-ADVANCE DIALOGUE
  // =========================================================
  function getActiveStoryText(actor) {
    if (!actor || !actor.storyStage) return null;
    if (actor.storyStage === 'pre') return actor.preOrderLine || null;
    if (actor.storyStage === 'arrival') return (actor.arrivalLines && actor.arrivalLines[actor.storyIndex]) || null;
    if (actor.storyStage === 'post') return (actor.departLines && actor.departLines[actor.storyIndex]) || null;
    return null;
  }

  function requestSpeak(actor) {
    if (!actor || actor.phase === 'leaving') return;
    const text = getActiveStoryText(actor);
    if (!text) return;

    // 若暫時無人講緊嘢，或者本來就係佢講緊，即刻出氣泡逐字講
    const current = state.actors.find(a => a.uid === state.activeSpeakerUid && a.phase !== 'leaving' && getActiveStoryText(a));
    if (!current || current.uid === actor.uid) {
      state.activeSpeakerUid = actor.uid;
      startTypewriter(actor, text);
    }
    // 否則先靜靜排隊，等上一位講完自動輪到佢，絕唔會兩個框疊埋一齊！
  }

  function pumpNextSpeaker() {
    const next = state.actors.find(a => a.phase !== 'leaving' && getActiveStoryText(a));
    if (next) {
      state.activeSpeakerUid = next.uid;
      startTypewriter(next, getActiveStoryText(next));
    } else {
      state.activeSpeakerUid = null;
    }
  }

  function startTypewriter(actor, fullText) {
    if (actor.typeTimer) {
      clearInterval(actor.typeTimer);
      actor.typeTimer = null;
    }
    const sb = actor.el?.querySelector('.story-bubble');
    if (!sb) return;

    if (!fullText) {
      sb.classList.add('hidden');
      actor.typedFullText = '';
      actor.typeDone = true;
      if (state.activeSpeakerUid === actor.uid) {
        state.activeSpeakerUid = null;
        pumpNextSpeaker();
      }
      return;
    }

    const typedEl = sb.querySelector('.story-typed');
    const dotEl = sb.querySelector('.story-advance-dot');
    sb.classList.remove('hidden');
    dotEl?.classList.add('hidden');
    typedEl.textContent = '';

    actor.typedFullText = fullText;
    actor.typedCount = 0;
    actor.typeDone = false;

    const chars = Array.from(fullText);
    const speed = Math.max(25, PACING.typeSpeedMs || 120);

    actor.typeTimer = setInterval(() => {
      if (actor.phase === 'leaving' || !actor.el) {
        clearInterval(actor.typeTimer);
        actor.typeTimer = null;
        return;
      }
      actor.typedCount += 1;
      const slice = chars.slice(0, actor.typedCount).join('');
      const ch = chars[actor.typedCount - 1] || '';
      typedEl.textContent = slice;

      // 每出一個字都發出清晰柔和嘅動森語音 blip（跳過純標點符號）
      if (ch && !/[，。！？…、\s]/.test(ch)) {
        window.SOUND.voiceBlip(actor.charId);
      }

      if (actor.typedCount >= chars.length) {
        finishTypewriter(actor);
      }
    }, speed);
  }

  function finishTypewriter(actor) {
    if (actor.typeTimer) {
      clearInterval(actor.typeTimer);
      actor.typeTimer = null;
    }
    actor.typeDone = true;
    const sb = actor.el?.querySelector('.story-bubble');
    if (!sb) return;
    const typedEl = sb.querySelector('.story-typed');
    const dotEl = sb.querySelector('.story-advance-dot');
    // Keep final char + dot together cleanly
    const txt = actor.typedFullText || '';
    const head = txt.slice(0, -1);
    const tail = txt.slice(-1);
    typedEl.innerHTML = `${head}<span class="story-nowrap-tail">${tail}</span>`;
    dotEl?.classList.remove('hidden');
  }

  function handleStoryTap(actor) {
    if (!actor || !actor.storyStage) return;
    // 如果仲打緊字，點一下即刻顯示完整一句！
    if (!actor.typeDone) {
      window.SOUND.dialogueTick();
      finishTypewriter(actor);
      return;
    }
    advanceActorStory(actor);
  }

  function advanceActorStory(actor) {
    window.SOUND.dialogueTick();

    if (actor.storyStage === 'pre') {
      actor.orderRevealed = true;
      if (actor.arrivalLines && actor.arrivalLines.length > 0) {
        actor.storyStage = 'arrival';
        actor.storyIndex = 0;
      } else {
        actor.storyStage = null;
      }
      updateActorDOM(actor);
      startTypewriter(actor, getActiveStoryText(actor));
      return;
    }

    if (actor.storyStage === 'arrival') {
      actor.storyIndex += 1;
      if (!actor.arrivalLines || actor.storyIndex >= actor.arrivalLines.length) {
        actor.storyStage = null;
        if (actor.memoryQuote && !state.memoryQuotes.includes(actor.memoryQuote)) {
          state.memoryQuotes.push(actor.memoryQuote);
        }
      }
      startTypewriter(actor, getActiveStoryText(actor));
      return;
    }

    if (actor.storyStage === 'post') {
      actor.storyIndex += 1;
      if (!actor.departLines || actor.storyIndex >= actor.departLines.length) {
        actor.storyStage = null;
        if (actor.memoryQuote && !state.memoryQuotes.includes(actor.memoryQuote)) {
          state.memoryQuotes.push(actor.memoryQuote);
        }
        // 告別台詞講完 → 直接離開（唔再有 paying 收錢環節）
        if (actor.phase === 'farewell') {
          window.SOUND.steamerDone();
          dismissActor(actor);
          return;
        }
      }
      startTypewriter(actor, getActiveStoryText(actor));
    }
  }

  // =========================================================
  // TIMERS (Commuter Clock, Steamer, Cooling)
  // =========================================================
  function updateCommuterClock(dt) {
    state.actors.forEach(a => {
      if (!a.isHurried || a.phase !== 'waiting') return;
      a.patience = Math.max(0, a.patience - dt);
      const fg = a.el?.querySelector('.commuter-clock-ring circle.fg');
      if (fg) {
        const C = 44;
        const pct = a.patience / a.maxPatience;
        fg.style.strokeDasharray = `${C}`;
        fg.style.strokeDashoffset = `${C * (1 - pct)}`;
        fg.style.stroke = pct < 0.28 ? '#dc2626' : '#d97706';
      }
    });
  }

  function updateMachines(dt) {
    Object.entries(state.machines).forEach(([id, m]) => {
      if (m.status !== 'cooking') return;
      const stCfg = CFG.STATIONS.find(s => s.id === id);
      const dur = PACING[stCfg.cookSecKey] || 6.5;
      m.progress += dt / dur;
      const fg = document.getElementById(`ring-fg-${id}`);
      if (fg) {
        const C = 87.96;
        fg.style.strokeDashoffset = `${C * Math.max(0, 1 - m.progress)}`;
      }
      if (m.progress >= 1) {
        m.progress = 1;
        m.status = 'ready';
        window.SOUND.steamerDone();
        renderMachines();
      }
    });
  }

  function updateCongeeCooling(now) {
    let changed = false;
    state.tray.forEach(item => {
      if (!item) return;
      const cfg = CFG.ITEMS[item.itemId];
      if (cfg && cfg.canCool && !item.isCold) {
        if ((now - item.madeAt) / 1000 >= PACING.congeeCoolSec) {
          item.isCold = true;
          changed = true;
        }
      }
    });
    if (changed) renderTray();
  }

  // =========================================================
  // HUD, TRAY & MACHINES RENDER
  // =========================================================
  function renderHUD() {
    const dayCfg = LEVELS[state.dayIndex];
    // 左上角只保留時段標籤（☀ 朝早）；進度點與現金 pill 已從 UI 移除。
    // 營業額同已服務人數仍然照樣統計（結帳 summary 會用到），只係唔再顯示喺 HUD。
    if (elHudDay) elHudDay.textContent = dayCfg.badge;
  }

  function renderTray() {
    const wrap = document.getElementById('tray-slots');
    if (!wrap) return;
    wrap.innerHTML = '';

    state.tray.forEach((slotItem, idx) => {
      const cell = document.createElement('div');
      const isSelected = state.selected && state.selected.sourceType === 'tray' && state.selected.sourceIndex === idx;
      cell.className = `tray-item-slot ${slotItem ? 'has-item' : ''} ${isSelected ? 'is-selected' : ''}`;
      cell.dataset.trayIndex = idx;

      if (slotItem) {
        const cfg = CFG.ITEMS[slotItem.itemId];
        const coldBadge = (cfg.canCool && slotItem.isCold) ? `<span class="cold-drop-badge">❄</span>` : '';
        const seasonBadge = slotItem.seasoned ? `<span class="seasoned-badge">✨</span>` : '';
        cell.innerHTML = `${coldBadge}${seasonBadge}${window.SPRITE_LIB.renderItemHTML(slotItem.itemId, { sizeClass: 'sprite-md', isCold: slotItem.isCold })}`;
      }

      cell.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        markAction();
        onTraySlotPointerDown(e, idx);
      });
      wrap.appendChild(cell);
    });

    updateTrashVisualState();
  }

  function renderBoard() {
    const el = document.getElementById('prep-board-item');
    const stEl = document.getElementById('station-prep_board');
    if (!el || !stEl) return;
    if (!state.board) {
      el.classList.add('hidden');
      el.classList.remove('is-uncut', 'is-chopping');
      el.innerHTML = '';
      stEl.classList.remove('is-selected', 'is-machine-ready');
      return;
    }
    const isUncut = state.board.itemId === 'zhaliang_uncut';
    const isSel = !isUncut && state.selected && state.selected.sourceType === 'board';
    stEl.classList.toggle('is-selected', !!isSel);
    stEl.classList.toggle('is-machine-ready', state.board.itemId === 'zhaliang');
    el.classList.toggle('is-uncut', isUncut);

    const displayId = state.board.itemId;
    const seasonBadge = state.board.seasoned ? `<span class="seasoned-badge">✨</span>` : '';
    let cutDotsHTML = '';
    if (isUncut) {
      const cuts = state.board.cuts || 0;
      const dots = [0, 1, 2].map(i => `<span class="cut-dot ${i < cuts ? 'done' : ''}"></span>`).join('');
      cutDotsHTML = `<div class="board-cut-dots">🔪${dots}</div>`;
    }
    el.innerHTML = `${cutDotsHTML}${seasonBadge}${window.SPRITE_LIB.renderItemHTML(displayId, { sizeClass: 'sprite-md' })}`;
    el.classList.remove('hidden');
  }

  function renderMachines() {
    Object.entries(state.machines).forEach(([id, m]) => {
      const stEl = document.getElementById(`station-${id}`);
      const ringWrap = document.getElementById(`ring-wrap-${id}`);
      const readyItem = document.getElementById(`ready-item-${id}`);
      const imgEl = document.getElementById(`machine-img-${id}`);
      if (imgEl && id === 'steamer_basket') {
        if (m.status === 'idle') imgEl.src = 'assets/stations/steamer_empty.png?v=21';
        else if (m.status === 'cooking') imgEl.src = 'assets/stations/steamer_closed.png?v=21';
        else imgEl.src = 'assets/stations/steamer_basket.png?v=18';
      } else if (imgEl && id === 'soymilk_machine') {
        imgEl.src = m.status === 'idle'
          ? 'assets/stations/soymilk_machine.png?v=28'
          : 'assets/stations/soymilk_pouring.png?v=28';
      }
      if (stEl) stEl.classList.toggle('is-machine-ready', m.status === 'ready');
      if (!ringWrap || !readyItem) return;
      ringWrap.classList.toggle('hidden', m.status !== 'cooking');
      // 豆漿機接好後直接喺接水盤顯示滿杯豆漿並發亮，唔使再多疊一個漂浮杯圖示
      const showReadyOverlay = m.status === 'ready' && id !== 'soymilk_machine';
      readyItem.classList.toggle('hidden', !showReadyOverlay);
    });
  }

  function updateTrashVisualState() {
    const trashEl = document.getElementById('station-trash_bin');
    if (!trashEl) return;
    const isDiscardable = (p) => p && (p.sourceType === 'tray' || p.sourceType === 'machine' || p.sourceType === 'board');
    const active = !!(
      (state.dragging && state.dragging.moved && isDiscardable(state.dragging.payload)) ||
      isDiscardable(state.selected)
    );
    trashEl.classList.toggle('is-trash-ready', active);
  }

  // =========================================================
  // POINTER DRAG + TAP-TO-ACT
  // =========================================================
  function onStationPointerDown(e, st) {
    if (!state.running) return;
    e.preventDefault();
    e.stopPropagation();
    window.SOUND.unlock();
    markAction();

    if (st.type === 'machine') {
      const m = state.machines[st.id];
      if (m.status === 'idle') {
        m.status = 'cooking';
        m.progress = 0;
        window.SOUND.pick();
        renderMachines();
        return;
      }
      if (m.status === 'ready') {
        startPointerDrag(e, { sourceType: 'machine', sourceId: st.id, itemId: m.outputItem, isCold: false });
      }
      return;
    }

    if (st.type === 'pot') {
      if (state.selected && applyToPot(state.selected)) return;
      const emptyIdx = state.tray.findIndex(t => t && t.itemId === 'empty_bowl');
      if (emptyIdx >= 0) {
        state.tray[emptyIdx] = { itemId: 'plain_congee', madeAt: performance.now(), isCold: false };
        window.SOUND.scoop();
        clearSelection();
        renderTray();
      } else {
        const bs = document.getElementById('station-bowl_stack');
        if (bs) {
          bs.classList.add('is-selected');
          setTimeout(() => bs.classList.remove('is-selected'), 550);
        }
      }
      return;
    }

    if (st.type === 'trash') {
      if (state.selected) {
        discardPayload(state.selected);
        clearSelection();
      }
      return;
    }

    if (st.type === 'board') {
      if (state.selected && applyToBoard(state.selected)) return;
      if (state.board && state.board.itemId === 'zhaliang_uncut') {
        state.board.cuts = (state.board.cuts || 0) + 1;
        window.SOUND.chop();
        const itemEl = document.getElementById('prep-board-item');
        if (state.board.cuts >= 3) {
          state.board.itemId = 'zhaliang';
          window.SOUND.steamerDone();
        }
        renderBoard();
        if (itemEl) {
          itemEl.classList.remove('is-chopping');
          void itemEl.offsetWidth;
          itemEl.classList.add('is-chopping');
        }
        return;
      }
      if (state.board) {
        startPointerDrag(e, {
          sourceType: 'board',
          sourceId: st.id,
          itemId: state.board.itemId,
          isCold: false,
          seasoned: !!state.board.seasoned
        });
      }
      return;
    }

    if (st.type === 'source' || st.type === 'topping' || st.type === 'condiment') {
      startPointerDrag(e, { sourceType: st.type, sourceId: st.id, itemId: st.itemId, isCold: false, seasoned: false });
      return;
    }

    if (st.type === 'tray' && state.selected) {
      placeOnTray(state.selected);
    }
  }

  function onTraySlotPointerDown(e, trayIdx) {
    if (!state.running) return;
    e.preventDefault();
    window.SOUND.unlock();
    const slotItem = state.tray[trayIdx];

    if (state.selected && state.selected.sourceType === 'topping' && slotItem && slotItem.itemId === 'plain_congee') {
      combineToppingWithTray(state.selected.itemId, trayIdx);
      clearSelection();
      return;
    }
    if (state.selected && state.selected.sourceType === 'condiment' && slotItem) {
      applyCondimentToTray(trayIdx);
      clearSelection();
      return;
    }
    if (!slotItem) {
      if (state.selected) placeOnTray(state.selected, trayIdx);
      return;
    }
    startPointerDrag(e, { sourceType: 'tray', sourceIndex: trayIdx, itemId: slotItem.itemId, isCold: slotItem.isCold, seasoned: !!slotItem.seasoned });
  }

  function startPointerDrag(e, payload) {
    window.SOUND.pick();
    state.dragging = { payload, startX: e.clientX, startY: e.clientY, moved: false };
  }

  function onPointerMove(e) {
    if (!state.dragging) return;
    const dx = e.clientX - state.dragging.startX;
    const dy = e.clientY - state.dragging.startY;
    if (!state.dragging.moved && Math.hypot(dx, dy) > 8) {
      state.dragging.moved = true;
      showDragGhost(state.dragging.payload, e.clientX, e.clientY);
      highlightValidTargets(state.dragging.payload, true);
      updateTrashVisualState();
    }
    if (state.dragging.moved) {
      elDragGhost.style.left = `${e.clientX}px`;
      elDragGhost.style.top = `${e.clientY}px`;
    }
  }

  function onPointerUp(e) {
    if (!state.dragging) return;
    const { payload, moved } = state.dragging;
    state.dragging = null;
    hideDragGhost();
    highlightValidTargets(payload, false);
    updateTrashVisualState();

    if (!moved) {
      handleQuickTap(payload);
      return;
    }

    const targetEl = document.elementFromPoint(e.clientX, e.clientY);
    if (!targetEl) return;

    const actorEl = targetEl.closest('.customer-actor');
    if (actorEl) {
      const uid = Number(actorEl.dataset.uid);
      const actor = state.actors.find(a => a.uid === uid);
      if (actor) attemptServeCustomer(actor, payload);
      return;
    }

    const traySlotEl = targetEl.closest('.tray-item-slot');
    if (traySlotEl) {
      const tIdx = Number(traySlotEl.dataset.trayIndex);
      if (payload.sourceType === 'topping') combineToppingWithTray(payload.itemId, tIdx);
      else if (payload.sourceType === 'condiment') applyCondimentToTray(tIdx);
      else placeOnTray(payload, tIdx);
      return;
    }

    const stationEl = targetEl.closest('.station');
    if (stationEl) {
      const stId = stationEl.dataset.stationId;
      if (stId === 'congee_pot') applyToPot(payload);
      else if (stId === 'prep_board') applyToBoard(payload);
      else if (stId === 'serving_tray') {
        if (payload.sourceType === 'condiment') {
          const idx = state.tray.findIndex(t => t && CFG.ITEMS[t.itemId]?.canSeason && !t.seasoned);
          if (idx >= 0) applyCondimentToTray(idx);
          else window.SOUND.wrong();
        } else {
          placeOnTray(payload);
        }
      }
      else if (stId === 'trash_bin') discardPayload(payload);
    }
  }

  function handleQuickTap(payload) {
    if (payload.sourceType === 'source') {
      if (payload.itemId === 'empty_bowl') {
        placeOnTray(payload);
        return;
      }
      if (payload.itemId === 'rice_roll') {
        applyToBoard(payload);
        return;
      }
      if (payload.itemId === 'youtiao') {
        // 若砧板上有白腸粉皮，快速點擊油炸鬼即自動捲成炸兩！
        if (state.board && state.board.itemId === 'rice_roll') {
          applyToBoard(payload);
          return;
        }
        const free = state.tray.findIndex(t => t === null);
        if (free >= 0) placeOnTray(payload, free);
        else selectPayload(payload);
        return;
      }
    }

    if (payload.sourceType === 'topping') {
      const congeeIdx = state.tray.findIndex(t => t && t.itemId === 'plain_congee');
      if (congeeIdx >= 0) {
        combineToppingWithTray(payload.itemId, congeeIdx);
        return;
      }
      selectPayload(payload);
      return;
    }

    if (payload.sourceType === 'condiment') {
      const trayIdx = state.tray.findIndex(t => t && CFG.ITEMS[t.itemId]?.canSeason && !t.seasoned);
      if (trayIdx >= 0) {
        applyCondimentToTray(trayIdx);
        return;
      }
      if (state.board && CFG.ITEMS[state.board.itemId]?.canSeason && !state.board.seasoned) {
        applyCondimentToBoard();
        return;
      }
      selectPayload(payload);
      return;
    }

    if (payload.sourceType === 'machine' || payload.sourceType === 'board') {
      if (state.selected && state.selected.sourceType === payload.sourceType && state.selected.sourceId === payload.sourceId) clearSelection();
      else selectPayload(payload);
      return;
    }

    if (payload.sourceType === 'tray') {
      if (state.selected && state.selected.sourceType === 'tray' && state.selected.sourceIndex === payload.sourceIndex) clearSelection();
      else selectPayload(payload);
    }
  }

  function selectPayload(payload) {
    state.selected = payload;
    renderTray();
    renderBoard();
  }

  function clearSelection() {
    state.selected = null;
    renderTray();
    renderBoard();
  }

  // =========================================================
  // CRAFTING & DISCARD
  // =========================================================
  function applyToPot(payload) {
    if (payload.itemId === 'empty_bowl') {
      if (payload.sourceType === 'tray') {
        state.tray[payload.sourceIndex] = { itemId: 'plain_congee', madeAt: performance.now(), isCold: false };
      } else {
        const free = state.tray.findIndex(t => t === null);
        if (free < 0) { window.SOUND.wrong(); return false; }
        state.tray[free] = { itemId: 'plain_congee', madeAt: performance.now(), isCold: false };
      }
      window.SOUND.scoop();
      clearSelection();
      renderTray();
      return true;
    }

    if (payload.sourceType === 'tray' && CFG.ITEMS[payload.itemId]?.canCool && payload.isCold) {
      state.tray[payload.sourceIndex].isCold = false;
      state.tray[payload.sourceIndex].madeAt = performance.now();
      window.SOUND.scoop();
      clearSelection();
      renderTray();
      return true;
    }
    return false;
  }

  function combineToppingWithTray(toppingId, trayIdx) {
    const slotItem = state.tray[trayIdx];
    if (!slotItem || slotItem.itemId !== 'plain_congee') {
      window.SOUND.wrong();
      return;
    }
    if (toppingId === 'topping_beef') {
      state.tray[trayIdx] = { itemId: 'beef_congee', madeAt: slotItem.madeAt, isCold: slotItem.isCold, seasoned: !!slotItem.seasoned };
      window.SOUND.drop();
      renderTray();
    } else if (toppingId === 'topping_century') {
      state.tray[trayIdx] = { itemId: 'century_congee', madeAt: slotItem.madeAt, isCold: slotItem.isCold, seasoned: !!slotItem.seasoned };
      window.SOUND.drop();
      renderTray();
    }
  }

  function applyToBoard(payload) {
    if (payload.sourceType === 'condiment') {
      return applyCondimentToBoard();
    }
    const id = payload.itemId;
    if (id !== 'rice_roll' && id !== 'youtiao') {
      return false;
    }
    if (!state.board) {
      if (payload.sourceType === 'tray') state.tray[payload.sourceIndex] = null;
      state.board = { itemId: id, madeAt: performance.now(), seasoned: false };
      window.SOUND.drop();
      clearSelection();
      renderBoard();
      return true;
    }
    if ((state.board.itemId === 'rice_roll' && id === 'youtiao') || (state.board.itemId === 'youtiao' && id === 'rice_roll')) {
      if (payload.sourceType === 'tray') state.tray[payload.sourceIndex] = null;
      state.board = { itemId: 'zhaliang_uncut', cuts: 0, maxCuts: 3, madeAt: performance.now(), seasoned: false };
      window.SOUND.drop();
      clearSelection();
      renderBoard();
      return true;
    }
    window.SOUND.wrong();
    return false;
  }

  function applyCondimentToTray(trayIdx) {
    const slotItem = state.tray[trayIdx];
    if (!slotItem || !CFG.ITEMS[slotItem.itemId]?.canSeason) {
      window.SOUND.wrong();
      return false;
    }
    slotItem.seasoned = true;
    window.SOUND.drop();
    renderTray();
    return true;
  }

  function applyCondimentToBoard() {
    if (!state.board || !CFG.ITEMS[state.board.itemId]?.canSeason) {
      window.SOUND.wrong();
      return false;
    }
    state.board.seasoned = true;
    window.SOUND.drop();
    clearSelection();
    renderBoard();
    return true;
  }

  function placeOnTray(payload, preferredIdx = -1) {
    if (payload.sourceType === 'tray' || payload.sourceType === 'topping' || payload.sourceType === 'condiment') return;
    if (payload.itemId === 'rice_roll') {
      applyToBoard(payload);
      return;
    }
    const idx = (preferredIdx >= 0 && state.tray[preferredIdx] === null)
      ? preferredIdx
      : state.tray.findIndex(t => t === null);
    if (idx < 0) {
      window.SOUND.wrong();
      const tb = document.getElementById('station-trash_bin');
      if (tb) {
        tb.classList.add('is-trash-ready');
        setTimeout(updateTrashVisualState, 650);
      }
      return;
    }
    if (payload.sourceType === 'machine') {
      state.machines[payload.sourceId].status = 'idle';
      state.machines[payload.sourceId].progress = 0;
      renderMachines();
    } else if (payload.sourceType === 'board') {
      state.board = null;
      renderBoard();
    }
    state.tray[idx] = { itemId: payload.itemId, madeAt: performance.now(), isCold: false, seasoned: !!payload.seasoned };
    window.SOUND.drop();
    clearSelection();
    renderTray();
  }

  function discardPayload(payload) {
    if (payload.sourceType === 'tray') {
      state.tray[payload.sourceIndex] = null;
      window.SOUND.trash();
      renderTray();
    } else if (payload.sourceType === 'board') {
      state.board = null;
      window.SOUND.trash();
      renderBoard();
    } else if (payload.sourceType === 'machine') {
      state.machines[payload.sourceId].status = 'idle';
      state.machines[payload.sourceId].progress = 0;
      window.SOUND.trash();
      renderMachines();
    }
  }

  // =========================================================
  // FIRST-SERVE DOCUMENTARY FOOD CARDS (初次送出特定食物介紹卡)
  // =========================================================
  const FOOD_CARD_MAP = {
    plain_congee: 'congee',
    beef_congee: 'congee',
    century_congee: 'congee',
    youtiao: 'youtiao',
    soymilk: 'soymilk',
    zhaliang: 'zhaliang'
  };

  const FOOD_CARDS = {
    congee: {
      images: ['assets/cards/card_congee.jpg?v=40'],
      title: 'Plain Congee · Soft and Warming',
      desc: 'Simmered over an open flame every morning until the rice breaks down into a silky porridge. No effort required to chew — the gentlest first warmth of the day for anyone with weak teeth or a cold stomach, and the most reassuring first taste of an old Hong Kong breakfast.'
    },
    youtiao: {
      images: ['assets/cards/card_youtiao.jpg?v=41'],
      title: 'Fresh-Fried Youtiao · Crisp and Light',
      desc: 'Fried to a golden crisp throughout the day, then dipped in smooth plain congee. Crisp outside, soft within, and never tough when soaked — the morning companion old Hong Kongers have grown up with.'
    },
    soymilk: {
      images: ['assets/cards/card_soymilk.jpg?v=40'],
      title: 'House-Made Soy Milk · Mellow and Warm',
      desc: 'Ground and simmered in-house every day at this neighbourhood shop: gently sweet, never heavy, and easy to digest. A few dollars a cup — nourishment, and an old friend for elders lingering over tea and conversation.'
    },
    zhaliang: {
      images: ['assets/cards/card_zhaliang_1.jpg?v=40', 'assets/cards/card_zhaliang_2.jpg?v=40'],
      title: 'Fresh Zhaliang · Silky Outside, Crisp Within',
      desc: 'The cook wraps a fresh youtiao in a silky rice-noodle sheet, cuts it into pieces and finishes it with sweet soy and sesame paste. A soft rice roll around a crisp fried dough — handmade wok warmth that older customers can still bite into without trouble.'
    }
  };

  function showFoodCardByItem(itemId, force = false) {
    const key = FOOD_CARD_MAP[itemId];
    if (!key) return false;
    const card = FOOD_CARDS[key];
    if (!card) return false;
    if (!force && state.seenFoodCards.has(key)) return false;

    const elOverlay = document.getElementById('overlay-food-card');
    const elPhotos = document.getElementById('food-card-photos');
    if (!elOverlay || !elPhotos) return false;

    state.seenFoodCards.add(key);
    state.cardPaused = true;

    const isDual = card.images.length > 1;
    elPhotos.classList.toggle('is-dual', isDual);
    elPhotos.innerHTML = card.images.map(src => `<img class="food-card-photo" src="${src}" alt="" draggable="false" />`).join('');

    elOverlay.classList.remove('hidden');
    elOverlay.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.SOUND.unlock();
      window.SOUND.dialogueTick();
      elOverlay.classList.add('hidden');
      state.cardPaused = false;
      markAction();
    };
    return true;
  }

  // =========================================================
  // SERVE & COLLECT COINS (Smooth fade-out + remaining actor glides to center!)
  // =========================================================
  function attemptServeCustomer(actor, payload) {
    if (!actor || actor.phase !== 'waiting') return;
    if (!CFG.ITEMS[payload.itemId]?.isFinished) {
      triggerWrongHint(actor);
      return;
    }

    if (!actor.orderRevealed) actor.orderRevealed = true;

    const match = actor.remainingOrder.find(o => o.itemId === payload.itemId && !o.served && (!o.needCondiment || payload.seasoned));
    if (!match) {
      triggerWrongHint(actor);
      return;
    }

    match.served = true;
    if (payload.isCold) actor.receivedColdCongee = true;

    if (payload.sourceType === 'tray') {
      state.tray[payload.sourceIndex] = null;
      renderTray();
    } else if (payload.sourceType === 'board') {
      state.board = null;
      renderBoard();
    } else if (payload.sourceType === 'machine') {
      state.machines[payload.sourceId].status = 'idle';
      state.machines[payload.sourceId].progress = 0;
      renderMachines();
    }

    clearSelection();
    window.SOUND.drop();
    const cardShown = showFoodCardByItem(payload.itemId, false);

    const allDone = actor.remainingOrder.every(o => o.served);
    if (allDone) {
      if (actor.memoryQuote && !state.memoryQuotes.includes(actor.memoryQuote)) {
        state.memoryQuotes.push(actor.memoryQuote);
      }
      // 送齊即走：唔再入 postStory 對話、亦唔使點金幣收錢，直接結算離場
      finishServedActor(actor, cardShown);
      return;
    }

    updateActorDOM(actor);
  }

  // 送齊食物 → 結算入帳；有告別台詞就先講完再走（開局陳伯），其餘客人照舊即刻離開
  function finishServedActor(actor, waitForCard = false) {
    if (!actor || actor.phase === 'leaving') return;

    const settle = () => {
      if (actor.phase === 'leaving') return;
      actor.storyStage = null;
      state.dayEarnings += actor.billTotal || 0;
      state.totalServed += 1;
      renderHUD();

      if (actor.departLines && actor.departLines.length > 0) {
        startFarewell(actor);
        return;
      }
      window.SOUND.steamerDone();
      dismissActor(actor);
    };

    if (!waitForCard) { settle(); return; }

    // 食物卡片蓋住畫面時，等玩家關掉卡片先走，免得一抬頭客人已經唔見咗
    let waited = 0;
    const timer = setInterval(() => {
      waited += 120;
      if (!state.cardPaused || waited > 20000) {
        clearInterval(timer);
        settle();
      }
    }, 120);
  }

  // 餐後告別：一句一句講，講完最後一句先離開（只有配咗 departLines 嘅客人才行呢條路）
  function startFarewell(actor) {
    if (!actor || actor.phase === 'leaving' || !actor.departLines?.length) return;
    const lines = [];
    // 收到放涼咗嘅粥，先講返一句（原本就有嘅反應，隨對話一併保留）
    if (actor.receivedColdCongee && actor.coldLine) lines.push(actor.coldLine);
    lines.push(...actor.departLines);

    actor.departLines = lines;
    actor.phase = 'farewell';
    actor.storyStage = 'post';
    actor.storyIndex = 0;
    updateActorDOM(actor);
    requestSpeak(actor);
  }

  function triggerWrongHint(actor) {
    window.SOUND.wrong();
    if (actor.el) {
      actor.el.classList.remove('shake-wrong');
      void actor.el.offsetWidth;
      actor.el.classList.add('shake-wrong');
    }
    const tb = document.getElementById('station-trash_bin');
    if (tb) {
      tb.classList.add('is-trash-ready');
      setTimeout(updateTrashVisualState, 900);
    }
  }

  function collectPayment(actor) {
    if (!actor || actor.phase !== 'paying') return;
    window.SOUND.coin();
    state.dayEarnings += actor.billTotal;
    state.totalServed += 1;
    renderHUD();
    dismissActor(actor);
  }

  function dismissActor(actor) {
    if (!actor || actor.phase === 'leaving') return;
    actor.phase = 'leaving';
    // 徹底收尾：清走故事階段、打字機與殘留文字，避免離場時仲有半句對白浮喺度
    actor.storyStage = null;
    actor.storyIndex = 0;
    actor.typedFullText = '';
    actor.typeDone = true;
    if (actor.typeTimer) {
      clearInterval(actor.typeTimer);
      actor.typeTimer = null;
    }
    if (actor.coinEl) {
      actor.coinEl.remove();
      actor.coinEl = null;
    }
    // 隱藏氣泡並清空內容 + 關掉點擊，離場淡出時唔會再閃返半句
    const ob = actor.el?.querySelector('.order-bubble');
    if (ob) {
      ob.classList.add('hidden');
      ob.innerHTML = '';
    }
    const sb = actor.el?.querySelector('.story-bubble');
    if (sb) {
      sb.classList.add('hidden');
      sb.style.pointerEvents = 'none';
      const typedEl = sb.querySelector('.story-typed');
      if (typedEl) typedEl.textContent = '';
      sb.querySelector('.story-advance-dot')?.classList.add('hidden');
    }
    actor.el?.classList.remove('is-present');
    actor.el?.classList.add('is-leaving');

    if (state.activeSpeakerUid === actor.uid) {
      state.activeSpeakerUid = null;
      pumpNextSpeaker();
    }

    // 剩下嘅顧客即刻平滑移動去新均勻位置（例如 2人變1人 自動滑回正中 50%！）
    layoutActors();

    setTimeout(() => {
      actor.el?.remove();
      state.actors = state.actors.filter(a => a.uid !== actor.uid);
      if (!state.sandboxMode) {
        if (state.totalServed >= state.totalCustomersInDay) {
          state.running = false;
          setTimeout(() => playCutscene(OUTRO_SCENES, restartFullExperience), 600);
        } else {
          state.spawnGapTimer = currentDayNum() === 1 ? PACING.day1CustomerGapSec : PACING.day2CustomerGapSec;
        }
      }
    }, PACING.leaveDurationMs);
  }

  // =========================================================
  // TUTORIAL HAND
  // =========================================================
  function updateTutorialHand(now) {
    if (!elTutorialLayer) return;
    const hint = computeActiveHint(now);
    if (!hint) {
      elTutorialLayer.classList.add('hidden');
      return;
    }

    const stageRect = elStage.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return;

    const toPct = (el) => {
      const r = el.getBoundingClientRect();
      return {
        x: ((r.left + r.width * 0.5 - stageRect.left) / stageRect.width) * 100,
        y: ((r.top + r.height * 0.5 - stageRect.top) / stageRect.height) * 100
      };
    };

    const fromEl = document.querySelector(hint.from);
    if (!fromEl) {
      elTutorialLayer.classList.add('hidden');
      return;
    }
    const p1 = toPct(fromEl);
    elTutorialLayer.classList.remove('hidden');

    if (!hint.to) {
      elTutorialArc.setAttribute('d', '');
      const bob = Math.sin(now / 260) * 1.4;
      elTutorialHand.style.left = `${p1.x}%`;
      elTutorialHand.style.top = `${p1.y + 1.5 + bob}%`;
      return;
    }

    const toEl = document.querySelector(hint.to);
    if (!toEl) {
      elTutorialLayer.classList.add('hidden');
      return;
    }
    const p2 = toPct(toEl);
    const cx = (p1.x + p2.x) * 0.5;
    const cy = Math.min(p1.y, p2.y) - 10;
    elTutorialArc.setAttribute('d', `M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`);

    const t = (now % 1750) / 1750;
    const u = t < 0.15 ? 0 : (t > 0.85 ? 1 : (t - 0.15) / 0.7);
    const s = u * u * (3 - 2 * u);
    const hx = (1 - s) * (1 - s) * p1.x + 2 * (1 - s) * s * cx + s * s * p2.x;
    const hy = (1 - s) * (1 - s) * p1.y + 2 * (1 - s) * s * cy + s * s * p2.y;
    elTutorialHand.style.left = `${hx}%`;
    elTutorialHand.style.top = `${hy}%`;
  }

  function computeActiveHint(now) {
    if (state.sandboxMode || state.cardPaused) return null;

    // 有對話氣泡時一律不顯示引導手指，避免遮住文字／干擾閱讀
    const anyBubbleOpen = state.actors.some(a => {
      const sb = a.el?.querySelector('.story-bubble');
      return sb && !sb.classList.contains('hidden');
    });
    if (anyBubbleOpen) return null;

    const tutCust = state.actors.find(a => a.tutorial && a.phase !== 'leaving')
      || state.actors.find(a => a.phase !== 'leaving');
    if (!tutCust) return null;

    const idleSec = (now - state.lastActionAt) / 1000;
    const isFirstEver = tutCust.id === 's1_c1';
    if (!isFirstEver && idleSec < 1.8) return null;

    if (tutCust.phase !== 'waiting') return null;

    const needed = tutCust.remainingOrder.find(o => !o.served);
    if (!needed) return null;
    const custTarget = `#actor-${tutCust.uid} .customer-visual`;

    if (needed.itemId === 'plain_congee') {
      if (needed.needCondiment) {
        const seasonedIdx = state.tray.findIndex(t => t && t.itemId === 'plain_congee' && t.seasoned);
        if (seasonedIdx >= 0) return { from: `[data-tray-index="${seasonedIdx}"]`, to: custTarget };
        const plainIdx = state.tray.findIndex(t => t && t.itemId === 'plain_congee');
        if (plainIdx >= 0) return { from: '#station-condiments', to: `[data-tray-index="${plainIdx}"]` };
      } else {
        const plainIdx = state.tray.findIndex(t => t && t.itemId === 'plain_congee');
        if (plainIdx >= 0) return { from: `[data-tray-index="${plainIdx}"]`, to: custTarget };
      }
      const emptyIdx = state.tray.findIndex(t => t && t.itemId === 'empty_bowl');
      if (emptyIdx >= 0) return { from: `[data-tray-index="${emptyIdx}"]`, to: '#station-congee_pot' };
      return { from: '#station-bowl_stack', to: '#station-congee_pot' };
    }

    if (needed.itemId === 'youtiao') {
      const idx = state.tray.findIndex(t => t && t.itemId === 'youtiao');
      if (idx >= 0) return { from: `[data-tray-index="${idx}"]`, to: custTarget };
      return { from: '#station-youtiao_tray', to: custTarget };
    }

    if (needed.itemId === 'beef_congee' || needed.itemId === 'century_congee') {
      if (needed.needCondiment) {
        const seasonedIdx = state.tray.findIndex(t => t && t.itemId === needed.itemId && t.seasoned);
        if (seasonedIdx >= 0) return { from: `[data-tray-index="${seasonedIdx}"]`, to: custTarget };
        const unseasonedIdx = state.tray.findIndex(t => t && t.itemId === needed.itemId);
        if (unseasonedIdx >= 0) return { from: '#station-condiments', to: `[data-tray-index="${unseasonedIdx}"]` };
      } else {
        const finIdx = state.tray.findIndex(t => t && t.itemId === needed.itemId);
        if (finIdx >= 0) return { from: `[data-tray-index="${finIdx}"]`, to: custTarget };
      }
      const plainIdx = state.tray.findIndex(t => t && t.itemId === 'plain_congee');
      const toppingStation = needed.itemId === 'beef_congee' ? '#station-topping_beef' : '#station-topping_century';
      if (plainIdx >= 0) return { from: toppingStation, to: `[data-tray-index="${plainIdx}"]` };
      const emptyIdx = state.tray.findIndex(t => t && t.itemId === 'empty_bowl');
      if (emptyIdx >= 0) return { from: `[data-tray-index="${emptyIdx}"]`, to: '#station-congee_pot' };
      return { from: '#station-bowl_stack', to: '#station-congee_pot' };
    }

    if (needed.itemId === 'soymilk') {
      const trayIdx = state.tray.findIndex(t => t && t.itemId === 'soymilk');
      if (trayIdx >= 0) return { from: `[data-tray-index="${trayIdx}"]`, to: custTarget };
      const m = state.machines.soymilk_machine;
      if (m.status === 'idle') return { from: '#station-soymilk_machine', to: null };
      if (m.status === 'ready') return { from: '#station-soymilk_machine', to: custTarget };
      return null;
    }

    if (needed.itemId === 'radish_cake') {
      const trayIdx = state.tray.findIndex(t => t && t.itemId === 'radish_cake');
      if (trayIdx >= 0) return { from: `[data-tray-index="${trayIdx}"]`, to: custTarget };
      const m = state.machines.steamer_basket;
      if (m.status === 'idle') return { from: '#station-steamer_basket', to: null };
      if (m.status === 'ready') return { from: '#station-steamer_basket', to: custTarget };
      return null;
    }

    if (needed.itemId === 'zhaliang') {
      const trayIdx = state.tray.findIndex(t => t && t.itemId === 'zhaliang');
      if (trayIdx >= 0) return { from: `[data-tray-index="${trayIdx}"]`, to: custTarget };
      if (state.board?.itemId === 'zhaliang') return { from: '#station-prep_board', to: custTarget };
      if (state.board?.itemId === 'zhaliang_uncut') return { from: '#station-prep_board', to: null };
      if (state.board?.itemId === 'rice_roll') return { from: '#station-youtiao_tray', to: '#station-prep_board' };
      return { from: '#station-rice_roll_tray', to: '#station-prep_board' };
    }

    return null;
  }

  // =========================================================
  // DRAG GHOST & TARGET HIGHLIGHT
  // =========================================================
  function showDragGhost(payload, x, y) {
    elDragGhost.innerHTML = window.SPRITE_LIB.renderItemHTML(payload.itemId, { sizeClass: 'sprite-lg', isCold: payload.isCold });
    elDragGhost.style.left = `${x}px`;
    elDragGhost.style.top = `${y}px`;
    elDragGhost.classList.remove('hidden');
  }

  function hideDragGhost() {
    elDragGhost.classList.add('hidden');
  }

  function highlightValidTargets(payload, on) {
    document.querySelectorAll('.drop-valid').forEach(el => el.classList.remove('drop-valid'));
    if (!on) return;

    const cfg = CFG.ITEMS[payload.itemId];
    if (cfg && cfg.isFinished) {
      state.actors.forEach(a => {
        if (a.phase === 'waiting' && a.remainingOrder.some(o => o.itemId === payload.itemId && !o.served && (!o.needCondiment || payload.seasoned))) {
          a.el?.classList.add('drop-valid');
        }
      });
    }
    if (payload.itemId === 'empty_bowl' || (cfg?.canCool && payload.isCold)) {
      document.getElementById('station-congee_pot')?.classList.add('drop-valid');
    }
    if (payload.sourceType === 'topping') {
      document.getElementById('station-serving_tray')?.classList.add('drop-valid');
    }
    if (payload.itemId === 'rice_roll' || payload.itemId === 'youtiao') {
      document.getElementById('station-prep_board')?.classList.add('drop-valid');
    }
    if (payload.sourceType === 'condiment') {
      document.getElementById('station-serving_tray')?.classList.add('drop-valid');
      if (state.board && CFG.ITEMS[state.board.itemId]?.canSeason) {
        document.getElementById('station-prep_board')?.classList.add('drop-valid');
      }
    }
  }

  // =========================================================
  // PICTORIAL RECIPE & END-OF-DAY RECEIPT
  // =========================================================
  function openRecipeModal() {
    const dayNum = currentDayNum();
    const list = document.getElementById('recipe-eq-list');
    if (!list) return;
    const eqs = [
      { locked: false, html: `${window.SPRITE_LIB.renderItemHTML('empty_bowl', { sizeClass: 'sprite-md' })}<span class="eq-op">+</span><img class="eq-mini-prop" src="assets/stations/congee_pot.png?v=18" alt="" /><span class="eq-op">=</span>${window.SPRITE_LIB.renderItemHTML('plain_congee', { sizeClass: 'sprite-md' })}` },
      { locked: false, html: `<img class="eq-mini-prop" src="assets/stations/youtiao_tray.png?v=18" alt="" /><span class="eq-op">➔</span>${window.SPRITE_LIB.renderItemHTML('youtiao', { sizeClass: 'sprite-md' })}` },
      { locked: false, html: `${window.SPRITE_LIB.renderItemHTML('plain_congee', { sizeClass: 'sprite-md' })}<span class="eq-op">+</span>${window.SPRITE_LIB.renderItemHTML('topping_beef', { sizeClass: 'sprite-md' })}<span class="eq-op">=</span>${window.SPRITE_LIB.renderItemHTML('beef_congee', { sizeClass: 'sprite-md' })}` },
      { locked: false, html: `<img class="eq-mini-prop" src="assets/stations/steamer_basket.png?v=18" alt="" /><span class="eq-op">⏱ ➔</span>${window.SPRITE_LIB.renderItemHTML('radish_cake', { sizeClass: 'sprite-md' })}` },
      { locked: false, html: `${window.SPRITE_LIB.renderItemHTML('plain_congee', { sizeClass: 'sprite-md' })}<span class="eq-op">+</span>${window.SPRITE_LIB.renderItemHTML('topping_century', { sizeClass: 'sprite-md' })}<span class="eq-op">=</span>${window.SPRITE_LIB.renderItemHTML('century_congee', { sizeClass: 'sprite-md' })}` },
      { locked: false, html: `<img class="eq-mini-prop" src="assets/stations/soymilk_machine.png?v=28" alt="" /><span class="eq-op">⏱ ➔</span>${window.SPRITE_LIB.renderItemHTML('soymilk', { sizeClass: 'sprite-md' })}` },
      { locked: false, html: `${window.SPRITE_LIB.renderItemHTML('rice_roll', { sizeClass: 'sprite-md' })}<span class="eq-op">+</span>${window.SPRITE_LIB.renderItemHTML('youtiao', { sizeClass: 'sprite-md' })}<span class="eq-op">➔ 🔪×3 =</span>${window.SPRITE_LIB.renderItemHTML('zhaliang', { sizeClass: 'sprite-md' })}` },
      { locked: false, html: `${window.SPRITE_LIB.renderItemHTML('plain_congee', { sizeClass: 'sprite-md' })}<span class="eq-op">+</span>${window.SPRITE_LIB.renderItemHTML('condiments', { sizeClass: 'sprite-md' })}<span class="eq-op">➔</span><span class="eq-op">✨</span>` }
    ];
    list.innerHTML = eqs.map(e => `<div class="recipe-eq-row ${e.locked ? 'is-locked' : ''}">${e.html}</div>`).join('');
    elOverlayRecipe?.classList.remove('hidden');
  }

  function openDaySummary() {
    const dayCfg = LEVELS[state.dayIndex];
    document.getElementById('receipt-day').textContent = LEVELS.length === 1 ? 'Morning service closed' : `Day ${dayCfg.dayNumber} closed`;

    const quotesList = document.getElementById('receipt-quotes');
    const quotes = state.memoryQuotes.length > 0 ? state.memoryQuotes : ['“Every regular finished a hot bowl before drifting off this morning.”'];
    quotesList.innerHTML = quotes.map(q => `<li>${q}</li>`).join('');

    const rowsEl = document.getElementById('receipt-ledger-rows');
    let totalCost = 0;
    let html = `<div class="ledger-row income"><span>Cash takings (${state.totalServed} customers)</span><span>+$${state.dayEarnings}</span></div>`;
    dayCfg.fixedExpenses.forEach(exp => {
      totalCost += exp.amount;
      html += `<div class="ledger-row ${exp.isWarning ? 'warning' : 'expense'}"><span>${exp.label}</span><span>-$${exp.amount}</span></div>`;
    });
    rowsEl.innerHTML = html;

    const net = state.dayEarnings - totalCost;
    document.getElementById('receipt-total').innerHTML = `
      <span>Net balance today</span>
      <span style="color:${net <= 10 ? '#b91c1c' : '#166534'};">${net >= 0 ? `$${net}` : `-$${Math.abs(net)}`}</span>
    `;

    const qEl = document.getElementById('receipt-question');
    if (dayCfg.closingQuestion) {
      qEl.textContent = dayCfg.closingQuestion;
      qEl.classList.remove('hidden');
    } else {
      qEl.classList.add('hidden');
    }

    const actionsEl = document.getElementById('receipt-actions');
    actionsEl.innerHTML = '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'primary-btn';
    if (state.dayIndex < LEVELS.length - 1) {
      btn.textContent = 'Open again tomorrow';
      btn.addEventListener('click', () => startDay(state.dayIndex + 1));
    } else {
      btn.textContent = 'Play again';
      btn.addEventListener('click', () => startDay(0));
    }
    actionsEl.appendChild(btn);
    elOverlaySummary?.classList.remove('hidden');
  }

  // =========================================================
  // HIDDEN KEYBOARD 'T' TUNER + TEST SANDBOX API
  // =========================================================
  function initTuner() {
    const panel = document.getElementById('tuner-panel');
    const btnClose = document.getElementById('btn-tuner-close');
    const elCounterFg = document.getElementById('counter-fg-img');
    const elReadout = document.getElementById('tuner-readout');
    if (!panel) return;

    const defaults = { fgScale: 1.1, fgY: 22.5, fgX: 0, bgScale: 1.02, bgY: -10, custH: 65, custW: 102, cntTop: 59 };
    const vals = { ...defaults };
    const ids = {
      fgScale: ['tune-fg-scale', 'val-fg-scale', ''],
      fgY: ['tune-fg-y', 'val-fg-y', '%'],
      fgX: ['tune-fg-x', 'val-fg-x', '%'],
      bgScale: ['tune-bg-scale', 'val-bg-scale', ''],
      bgY: ['tune-bg-y', 'val-bg-y', '%'],
      custH: ['tune-cust-h', 'val-cust-h', '%'],
      custW: ['tune-cust-w', 'val-cust-w', '%'],
      cntTop: ['tune-cnt-top', 'val-cnt-top', '%']
    };

    function apply() {
      if (elCounterFg) {
        elCounterFg.style.transformOrigin = '50% 100%';
        elCounterFg.style.transform = `translate(${vals.fgX}%, ${vals.fgY}%) scale(${vals.fgScale})`;
      }
      if (elCustomBg) {
        elCustomBg.style.transformOrigin = '50% 50%';
        elCustomBg.style.transform = `translateY(${vals.bgY}%) scale(${vals.bgScale})`;
      }
      if (elCustomerZone) {
        elCustomerZone.style.height = `${vals.custH}%`;
        elCustomerZone.style.setProperty('--cust-w', `${vals.custW}%`);
      }
      if (elCoinsLayer) elCoinsLayer.style.height = `${vals.custH + 1}%`;
      if (elCounterZone) elCounterZone.style.top = `${vals.cntTop}%`;

      Object.entries(ids).forEach(([k, [inId, outId, unit]]) => {
        const input = document.getElementById(inId);
        const label = document.getElementById(outId);
        if (input) input.value = vals[k];
        if (label) label.textContent = `${vals[k]}${unit}`;
      });

      if (elReadout) {
        elReadout.textContent =
          `fgScale:${vals.fgScale}, fgY:${vals.fgY}%, fgX:${vals.fgX}%\n` +
          `bgScale:${vals.bgScale}, bgY:${vals.bgY}%\n` +
          `custH:${vals.custH}%, custW:${vals.custW}%, cntTop:${vals.cntTop}%`;
      }
    }

    Object.entries(ids).forEach(([k, [inId]]) => {
      document.getElementById(inId)?.addEventListener('input', (e) => {
        vals[k] = Number(e.target.value);
        apply();
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 't' || e.key === 'T') panel.classList.toggle('hidden');
    });
    btnClose?.addEventListener('click', () => panel.classList.add('hidden'));
    document.getElementById('btn-tuner-hitbox')?.addEventListener('click', () => {
      state.debugHitboxes = !state.debugHitboxes;
      elStage.classList.toggle('debug-hitboxes', state.debugHitboxes);
    });
    document.getElementById('btn-tuner-reset')?.addEventListener('click', () => {
      Object.assign(vals, defaults);
      apply();
    });
    document.getElementById('btn-tuner-copy')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(elReadout.textContent).catch(() => {});
      const btn = document.getElementById('btn-tuner-copy');
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy settings'; }, 1200);
    });

    apply();
  }

  function exposeTestAPI() {
    window.GAME_TEST_API = {
      enterSandbox(dayIdx = 0) {
        state.sandboxMode = true;
        state.dayIndex = Math.min(Math.max(0, dayIdx), LEVELS.length - 1);
        state.running = true;
        state.queue = [];
        clearAllActors();
        elOverlayTitle?.classList.add('hidden');
        elOverlaySummary?.classList.add('hidden');
        buildCounterStations();
        renderHUD();
      },
      spawnActor(charId, customLines, order = ['plain_congee']) {
        const presentCount = state.actors.filter(a => a.phase !== 'leaving').length;
        if (presentCount >= 3) return null;
        return spawnCustomer({
          id: `test_${Date.now()}`,
          charId,
          name: charId,
          order,
          isHurried: charId === 'commuter',
          arrivalLines: customLines || []
        });
      },
      dismissFirst() {
        const first = state.actors.find(a => a.phase !== 'leaving');
        if (first) dismissActor(first);
      },
      triggerCoins() {
        state.actors.forEach(a => {
          if (a.phase !== 'leaving') {
            a.phase = 'paying';
            a.billTotal = a.billTotal || 19;
            a.storyStage = null;
            startTypewriter(a, null);
            updateActorDOM(a);
          }
        });
      },
      replaySpeech(text) {
        const a = state.actors.find(x => x.phase !== 'leaving');
        if (!a) return;
        a.storyStage = 'arrival';
        a.arrivalLines = [text, 'Tap anywhere on the background to continue.'];
        a.storyIndex = 0;
        state.activeSpeakerUid = a.uid;
        startTypewriter(a, text);
      },
      setPacing(key, val) {
        PACING[key] = val;
        syncPacingCSSVars();
      },
      setCharScale(charId, scale) {
        CFG.CHAR_SCALES[charId] = scale;
        state.actors.forEach(a => updateActorDOM(a));
      },
      setHitboxes(on) {
        state.debugHitboxes = on;
        elStage?.classList.toggle('debug-hitboxes', on);
      },
      clearActors: clearAllActors,
      playIntro() {
        playIntroCutscene(() => playStageIntroDialogue(null));
      },
      playOutro() {
        playCutscene(OUTRO_SCENES, null);
      },
      showFoodCard(itemId) {
        return showFoodCardByItem(itemId, true);
      },
      setTrayItems(item0, item1) {
        state.tray[0] = item0 ? { itemId: item0, madeAt: performance.now(), isCold: false, seasoned: false } : null;
        state.tray[1] = item1 ? { itemId: item1, madeAt: performance.now(), isCold: false, seasoned: false } : null;
        renderTray();
      },
      setDayStations(dayIdx) {
        state.dayIndex = Math.min(Math.max(0, dayIdx), LEVELS.length - 1);
        buildCounterStations();
        renderHUD();
      }
    };
  }

  init();
})();
