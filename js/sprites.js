/**
 * 麥兜水彩手繪素材庫（全 5 關角色、檯面器具、食材成品 PNG 預載與渲染）
 */
window.SPRITE_LIB = (() => {
  const customStatus = {};

  function preloadImage(url) {
    if (!url || url in customStatus) return;
    customStatus[url] = 'loading';
    const img = new Image();
    img.onload = () => {
      customStatus[url] = 'ready';
      document.dispatchEvent(new CustomEvent('sprite-loaded', { detail: { url } }));
    };
    img.onerror = () => {
      customStatus[url] = 'missing';
    };
    img.src = url;
  }

  function initPreload() {
    preloadImage('assets/intro_storefront.jpg?v=32');
    preloadImage('assets/intro_signboard.jpg?v=36');
    preloadImage('assets/intro_interior_real.jpg?v=36');
    preloadImage('assets/intro_menu_wall.jpg?v=37');
    preloadImage('assets/chars/uncle_chan_full.png?v=38');
    preloadImage('assets/cards/card_congee.jpg?v=40');
    preloadImage('assets/cards/card_soymilk.jpg?v=40');
    preloadImage('assets/cards/card_zhaliang_1.jpg?v=40');
    preloadImage('assets/cards/card_zhaliang_2.jpg?v=40');
    preloadImage('assets/cards/card_youtiao.jpg?v=41');
    preloadImage('assets/outro_condiments.jpg?v=42');
    preloadImage('assets/outro_straw_can.jpg?v=44');
    preloadImage('assets/outro_receipt.jpg?v=45');
    preloadImage('assets/outro_pay_1.jpg?v=47');
    preloadImage('assets/outro_pay_2.jpg?v=47');
    preloadImage('assets/outro_cover.jpg?v=48');
    preloadImage('assets/bg.png?v=11');
    // 只預載實際會出場嘅客人（蓮姐 / 王叔 已於 2026-11-30 從劇本移除）
    ['uncle_chan', 'student', 'commuter'].forEach(id => {
      preloadImage(`assets/chars/${id}.png?v=15`);
    });
    [
      'empty_bowl', 'plain_congee', 'beef_congee', 'youtiao', 'radish_cake', 'topping_beef',
      'topping_century', 'century_congee', 'soymilk', 'rice_roll', 'zhaliang', 'zhaliang_uncut', 'condiments'
    ].forEach(id => {
      preloadImage(`assets/items/${id}.png?v=22`);
    });
    window.GAME_CONFIG.STATIONS.forEach(st => {
      if (st.propImg) preloadImage(st.propImg);
    });
    preloadImage('assets/stations/steamer_empty.png?v=21');
    preloadImage('assets/stations/steamer_closed.png?v=21');
    preloadImage('assets/stations/soymilk_pouring.png?v=28');
  }

  function isReady(url) {
    return customStatus[url] === 'ready';
  }

  function renderStationPropHTML(st) {
    if (st.propImg && isReady(st.propImg)) {
      return `<img class="station-prop-img" src="${st.propImg}" alt="${st.id}" draggable="false" />`;
    }
    return `<div class="station-prop-svg">${getFallbackStationSVG(st.id)}</div>`;
  }

  function renderCharHTML(charId, mood = 'normal') {
    const url = `assets/chars/${charId}.png?v=15`;
    if (isReady(url)) {
      return `<img class="char-sprite-img mood-${mood}" src="${url}" alt="" draggable="false" />`;
    }
    return `<div class="char-sprite-svg mood-${mood}">${getFallbackCharSVG(charId)}</div>`;
  }

  function renderItemHTML(itemId, opts = {}) {
    const cls = opts.sizeClass || 'sprite-md';
    const url = `assets/items/${itemId}.png?v=22`;
    if (isReady(url)) {
      const coldCls = opts.isCold ? ' is-cold-item' : '';
      return `<img class="sprite-img ${cls} item-${itemId}${coldCls}" src="${url}" alt="" draggable="false" />`;
    }
    return `<div class="sprite-svg ${cls} item-${itemId}" aria-hidden="true">${getFoodSVG(itemId, !!opts.isCold)}</div>`;
  }

  function renderCoinsSVG() {
    return `<svg viewBox="0 0 64 52" class="coins-svg">
      <ellipse cx="24" cy="36" rx="14" ry="7" fill="#d97706" stroke="#5c3b1e" stroke-width="2"/>
      <ellipse cx="24" cy="31" rx="14" ry="7" fill="#fbbf24" stroke="#5c3b1e" stroke-width="2"/>
      <ellipse cx="24" cy="26" rx="14" ry="7" fill="#fde047" stroke="#5c3b1e" stroke-width="2"/>
      <ellipse cx="41" cy="39" rx="12" ry="6" fill="#ca8a04" stroke="#5c3b1e" stroke-width="2"/>
      <ellipse cx="41" cy="34" rx="12" ry="6" fill="#fde047" stroke="#5c3b1e" stroke-width="2"/>
      <path d="M19 25 L29 27 M24 23 L24 29" stroke="#92400e" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M46 14 L48 18 L52 20 L48 22 L46 26 L44 22 L40 20 L44 18 Z" fill="#fef08a" stroke="#b45309" stroke-width="1.2"/>
    </svg>`;
  }

  function renderHandPointerSVG() {
    return `<svg viewBox="0 0 56 64" class="tutorial-hand-svg">
      <path d="M23 10 C23 5, 31 5, 31 10 L31 27 C34 25, 38 26, 39 29 C42 27, 46 29, 46 33 C49 32, 52 34, 52 38 L52 46 C52 54, 44 60, 34 60 L25 60 C17 60, 12 54, 10 47 L7 36 C5 31, 11 27, 15 31 L22 39 L23 10 Z"
            fill="#fff4e0" stroke="#523b28" stroke-width="2.6" stroke-linejoin="round"/>
      <circle cx="27" cy="9" r="3" fill="#fde047" opacity="0.7"/>
    </svg>`;
  }

  function getFoodSVG(itemId, isCold = false) {
    const steam = isCold ? '' : `
      <path class="svg-steam" d="M22 14 Q19 9 23 4" fill="none" stroke="#8c7a68" stroke-width="2.1" stroke-linecap="round" opacity="0.75"/>
      <path class="svg-steam s2" d="M36 13 Q39 8 35 3" fill="none" stroke="#8c7a68" stroke-width="2.1" stroke-linecap="round" opacity="0.75"/>
    `;
    const bowlFill = isCold ? '#e8ecef' : '#fffdf5';
    switch (itemId) {
      case 'empty_bowl':
        return `<svg viewBox="0 0 64 54">
          <ellipse cx="32" cy="24" rx="22" ry="8" fill="#fef3c7" stroke="#523b28" stroke-width="2.4"/>
          <path d="M10 24 C11 43, 21 48, 32 48 C43 48, 53 43, 54 24 Z" fill="#f6c23e" stroke="#523b28" stroke-width="2.4"/>
          <path d="M39 22 L54 11 Q57 9 55 15 L43 25 Z" fill="#63b978" stroke="#2c5938" stroke-width="2"/>
        </svg>`;
      case 'plain_congee':
      case 'beef_congee':
      case 'century_congee':
        return `<svg viewBox="0 0 64 56">
          ${steam}
          <path d="M10 27 C11 46, 21 50, 32 50 C43 50, 53 46, 54 27 Z" fill="#f6c23e" stroke="#523b28" stroke-width="2.4"/>
          <ellipse cx="32" cy="27" rx="22" ry="8.5" fill="${bowlFill}" stroke="#523b28" stroke-width="2.2"/>
          <path d="M39 24 L54 14 Q57 12 55 17 L43 27 Z" fill="#63b978" stroke="#2c5938" stroke-width="2"/>
        </svg>`;
      case 'youtiao':
      case 'zhaliang':
        return `<svg viewBox="0 0 64 52">
          <ellipse cx="32" cy="36" rx="25" ry="10" fill="#cbe2ee" stroke="#523b28" stroke-width="2.2"/>
          <rect x="12" y="20" width="40" height="9" rx="4.5" transform="rotate(-7 32 25)" fill="#f3ae42" stroke="#523b28" stroke-width="2.2"/>
        </svg>`;
      case 'radish_cake':
        return `<svg viewBox="0 0 64 52">
          ${steam}
          <ellipse cx="32" cy="37" rx="24" ry="9" fill="#e5e7eb" stroke="#523b28" stroke-width="2.2"/>
          <rect x="15" y="23" width="17" height="12" rx="3" fill="#fef5b8" stroke="#523b28" stroke-width="2.1"/>
        </svg>`;
      case 'soymilk':
        return `<svg viewBox="0 0 48 56"><rect x="10" y="12" width="28" height="36" rx="4" fill="#fef9e7" stroke="#523b28" stroke-width="2.2"/></svg>`;
      default:
        return `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="16" fill="#fef3c7" stroke="#523b28" stroke-width="2.2"/></svg>`;
    }
  }

  function getFallbackStationSVG(id) {
    if (id === 'congee_pot') return getFoodSVG('plain_congee');
    if (id === 'bowl_stack') return getFoodSVG('empty_bowl');
    if (id === 'youtiao_tray') return getFoodSVG('youtiao');
    if (id === 'steamer_basket') return getFoodSVG('radish_cake');
    if (id === 'soymilk_machine') return getFoodSVG('soymilk');
    return getFoodSVG('empty_bowl');
  }

  function getFallbackCharSVG() {
    return `<svg viewBox="0 0 120 130"><circle cx="60" cy="48" r="22" fill="#f3ceb5" stroke="#523b28" stroke-width="2.5"/></svg>`;
  }

  return {
    initPreload,
    isReady,
    renderStationPropHTML,
    renderCharHTML,
    renderItemHTML,
    renderCoinsSVG,
    renderHandPointerSVG
  };
})();
