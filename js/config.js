/**
 * 《一碗早茶》核心可控參數配置（5 關完整 12 台位零重疊佈局）
 */
window.GAME_CONFIG = {
  PACING: {
    day1CustomerGapSec: 2.8,   // 第 1 日：上一位淡出後，隔 2.8 秒迎入下一位
    day2CustomerGapSec: 3.0,   // 第 2–5 日：預設一個一個來
    enterDurationMs: 850,      // 進店從左側門口走入淡入時間
    leaveDurationMs: 850,      // 出店向左移回門口漸隱時間
    slideDurationMs: 680,      // 1人↔2人↔3人 均勻讓位移動時間
    typeSpeedMs: 45,           // Typewriter speed (ms/char); English needs a faster pace than Chinese
    steamerCookSec: 6.5,       // 竹蒸籠蒸熱時間
    soymilkCookSec: 3.5,       // 老式豆漿機接熱豆漿時間
    congeeCoolSec: 50,         // 粥放涼時間
    commuterPatienceSec: 55,   // 趕返工青年圓形倒數鐘
    idleHintDelaySec: 11       // 新手停頓提示秒數
  },

  // 角色體型比例（中學生較成年人略細小）
  CHAR_SCALES: {
    uncle_chan: 1.0,
    auntie_lin: 0.98,
    neighbor: 1.0,
    commuter: 1.02,
    student: 0.93
  },

  // 動森風角色語音音色參數（基準頻率 Hz、波形、清晰度）
  VOICE_PROFILES: {
    uncle_chan: { baseFreq: 265, spread: 65, type: 'triangle', vol: 0.14 },
    auntie_lin: { baseFreq: 390, spread: 85, type: 'triangle', vol: 0.13 },
    neighbor:   { baseFreq: 310, spread: 75, type: 'triangle', vol: 0.13 },
    commuter:   { baseFreq: 355, spread: 95, type: 'triangle', vol: 0.13 },
    student:    { baseFreq: 455, spread: 100, type: 'triangle', vol: 0.13 }
  },

  // 動態人數分佈水平位置（相對於 customer-zone 嘅百分比 left）
  SLOT_LAYOUTS: {
    1: [50],
    2: [31, 69],
    3: [19, 50, 81]
  },

  ITEMS: {
    empty_bowl:      { id: 'empty_bowl',      name: 'Empty bowl',       price: 0,  isFinished: false },
    plain_congee:    { id: 'plain_congee',    name: 'Plain congee',     price: 10, isFinished: true,  canCool: true,  canSeason: true,  unlockDay: 1 },
    youtiao:         { id: 'youtiao',         name: 'Youtiao',          price: 10, isFinished: true,  canCool: false, canSeason: false, unlockDay: 1 },
    topping_beef:    { id: 'topping_beef',    name: 'Minced beef',      price: 0,  isFinished: false, unlockDay: 2 },
    beef_congee:     { id: 'beef_congee',     name: 'Beef congee',      price: 21, isFinished: true,  canCool: true,  canSeason: true,  unlockDay: 2 },
    radish_cake:     { id: 'radish_cake',     name: 'Radish cake',      price: 9,  isFinished: true,  canCool: false, canSeason: true,  unlockDay: 2 },
    topping_century: { id: 'topping_century', name: 'Century egg & pork', price: 0, isFinished: false, unlockDay: 3 },
    century_congee:  { id: 'century_congee',  name: 'Century egg congee', price: 23, isFinished: true, canCool: true,  canSeason: true,  unlockDay: 3 },
    soymilk:         { id: 'soymilk',         name: 'Hot soy milk',     price: 7,  isFinished: true,  canCool: false, canSeason: false, unlockDay: 3 },
    rice_roll:       { id: 'rice_roll',       name: 'Rice noodle sheet', price: 0, isFinished: false, unlockDay: 4 },
    zhaliang:        { id: 'zhaliang',        name: 'Zhaliang',         price: 12, isFinished: true,  canCool: false, canSeason: true,  unlockDay: 4 },
    condiments:      { id: 'condiments',      name: 'Soy sauce & pepper', price: 0, isFinished: false, unlockDay: 5 }
  },

  // 下半部檔口操作台（分 3 大功能區 + 大中小比例層次 + 嚴格零重疊）
  // zone: 'congee'(左·粥區) | 'prep'(中·出餐/點心區) | 'drink'(右·蒸飲/收尾區)
  // size: 'hero'(大器具) | 'flat'(平盤/砧板) | 'medium'(中件) | 'small'(小配料/調料)
  STATIONS: [
    // ===== 左區：熬粥與配料區 =====
    {
      id: 'congee_pot',
      zone: 'congee',
      size: 'hero',
      type: 'pot',
      propImg: 'assets/stations/congee_pot.png?v=18',
      x: 7, y: 1, w: 19, h: 42,
      unlockDay: 1
    },
    {
      id: 'bowl_stack',
      zone: 'congee',
      size: 'medium',
      type: 'source',
      itemId: 'empty_bowl',
      propImg: 'assets/stations/bowl_stack.png?v=18',
      x: 2.5, y: 54, w: 10.5, h: 30,
      unlockDay: 1
    },
    {
      id: 'topping_beef',
      zone: 'congee',
      size: 'small',
      type: 'topping',
      itemId: 'topping_beef',
      propImg: 'assets/stations/topping_beef.png?v=19',
      x: 14.5, y: 58, w: 9, h: 24,
      unlockDay: 1
    },
    {
      id: 'topping_century',
      zone: 'congee',
      size: 'small',
      type: 'topping',
      itemId: 'topping_century',
      propImg: 'assets/stations/topping_century.png?v=22',
      x: 25, y: 58, w: 9, h: 24,
      unlockDay: 1
    },

    // ===== 中區：點心備餐與出餐主區 =====
    {
      id: 'youtiao_tray',
      zone: 'prep',
      size: 'flat',
      type: 'source',
      itemId: 'youtiao',
      propImg: 'assets/stations/youtiao_tray.png?v=18',
      x: 31, y: 5, w: 15, h: 30,
      unlockDay: 1
    },
    {
      id: 'rice_roll_tray',
      zone: 'prep',
      size: 'flat',
      type: 'source',
      itemId: 'rice_roll',
      propImg: 'assets/stations/rice_roll_tray.png?v=22',
      x: 47.5, y: 7, w: 12.5, h: 27,
      unlockDay: 1
    },
    {
      id: 'serving_tray',
      zone: 'prep',
      size: 'flat',
      type: 'tray',
      slots: 2,
      propImg: 'assets/stations/serving_tray.png?v=18',
      x: 34.5, y: 45, w: 25, h: 42,
      unlockDay: 1
    },
    {
      id: 'prep_board',
      zone: 'prep',
      size: 'flat',
      type: 'board',
      propImg: 'assets/stations/prep_board.png?v=22',
      x: 60, y: 54, w: 14.5, h: 29,
      unlockDay: 1
    },

    // ===== 右區：蒸籠、飲品、調味與收尾區 =====
    {
      id: 'steamer_basket',
      zone: 'drink',
      size: 'hero',
      type: 'machine',
      outputItem: 'radish_cake',
      cookSecKey: 'steamerCookSec',
      propImg: 'assets/stations/steamer_basket.png?v=18',
      x: 65, y: 1, w: 15.5, h: 40,
      unlockDay: 1
    },
    {
      id: 'soymilk_machine',
      zone: 'drink',
      size: 'hero',
      type: 'machine',
      outputItem: 'soymilk',
      cookSecKey: 'soymilkCookSec',
      propImg: 'assets/stations/soymilk_machine.png?v=28',
      x: 83, y: -12, w: 15, h: 58,
      unlockDay: 1
    },
    {
      id: 'condiments',
      zone: 'drink',
      size: 'small',
      type: 'condiment',
      itemId: 'condiments',
      propImg: 'assets/stations/condiments.png?v=22',
      x: 76.5, y: 59, w: 7.5, h: 23,
      unlockDay: 1
    },
    {
      id: 'trash_bin',
      zone: 'drink',
      size: 'medium',
      type: 'trash',
      propImg: 'assets/stations/trash_bin.png?v=18',
      x: 87.5, y: 50, w: 10, h: 38,
      unlockDay: 1
    }
  ],

  RESERVED_SLOTS: []
};
