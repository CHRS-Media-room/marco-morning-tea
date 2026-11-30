/**
 * 《一碗早茶》單一大關完整體驗流程（3 位角色：陳伯 / 中學生阿朗 / 趕返工青年）
 */
window.LEVEL_DATA = {
  days: [
    {
      dayNumber: 1,
      badge: '☀ 朝早',
      title: '時間漸漸到中午時分，觀察到陸續有好多長者客入黎',
      maxConcurrent: 1,
      fixedExpenses: [
        { label: '今朝米糧、肉料與鮮豆漿食材', amount: 46 },
        { label: '明火煤氣及水電雜費', amount: 18 },
        { label: '⚠ 業主下月加租預告（日均攤分）', amount: 25, isWarning: true }
      ],
      closingQuestion: '成朝忙完只剩微薄結餘，但陳伯聽朝一樣會準時坐喺窗前——誰來撐住呢間老粥店？',
      customers: [
        // 1. 陳伯：明火白粥 + 油炸鬼（依次彈出白粥與油炸鬼介紹卡）
        {
          id: 's1_c1',
          charId: 'uncle_chan',
          name: '陳伯',
          tutorial: true,
          order: ['plain_congee', 'youtiao'],
          departLines: [
            '多謝晒呀老闆！開咗咁多年，啲嘢食又唔係成日加價，我哋先至食得起。',
            '最緊要係，嚟到你又肯陪我哋班老野傾下計。',
            '如果唔係，留喺屋企真係悶到發溫！'
          ],
          coldLine: '哎呀，今日碗粥微涼咗少少呀…',
          memoryQuote: '「呢碗白粥夠晒綿，飲完先慢慢行去覆診。」—— 陳伯'
        },
        // 2. 中學生阿朗：熱豆漿（老式豆漿機 -> 豆漿介紹卡）；唔出聲，只落單
        {
          id: 's1_c2',
          charId: 'student',
          name: '中學生阿朗',
          tutorial: true,
          order: ['soymilk']
        },
        // 3. 趕返工青年：即捲炸兩（腸粉皮 + 油炸鬼上砧板，連切 3 下 -> 炸兩雙圖介紹卡）
        {
          id: 's1_c3',
          charId: 'commuter',
          name: '趕返工青年',
          tutorial: true,
          isHurried: true,
          order: ['zhaliang'],
          arrivalLines: [
            '老闆，要份即捲炸兩！幫我切開埋吖唔該！'
          ]
        }
      ]
    }
  ]
};
