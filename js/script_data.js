/**
 * A Bowl of Morning Tea — the complete single-day experience (3 customers:
 * Uncle Chan, Long the secondary-school student, and the commuter).
 */
window.LEVEL_DATA = {
  days: [
    {
      dayNumber: 1,
      badge: '☀ Morning',
      maxConcurrent: 1,
      fixedExpenses: [
        { label: 'Rice, meat and fresh soy-milk ingredients for the morning', amount: 46 },
        { label: 'Gas, water and electricity', amount: 18 },
        { label: "⚠ Landlord's rent increase next month (daily share)", amount: 25, isWarning: true }
      ],
      closingQuestion: 'After a whole morning’s work, only a thin margin is left — yet Uncle Chan will be back by the window tomorrow morning, right on time. Who will keep this old congee shop going?',
      customers: [
        // 1. Uncle Chan: plain congee + youtiao (food cards appear in order)
        {
          id: 's1_c1',
          charId: 'uncle_chan',
          name: 'Uncle Chan',
          tutorial: true,
          order: ['plain_congee', 'youtiao'],
          departLines: [
            'Thanks a lot, boss! You’ve been open all these years and you don’t put the prices up all the time — that’s the only reason we can still afford it.',
            'Most important is that when we come in, you’re willing to sit and chat with us old folks.',
            'Otherwise, staying at home would drive us up the wall!'
          ],
          coldLine: 'Ah, the congee’s gone a little lukewarm today…',
          memoryQuote: '“This plain congee is smooth enough to see me through — then I’ll take a slow walk to my check-up.” — Uncle Chan'
        },
        // 2. Long, the secondary-school student: hot soy milk (old soy-milk machine → card); silent, order only
        {
          id: 's1_c2',
          charId: 'student',
          name: 'Long, a secondary school student',
          tutorial: true,
          order: ['soymilk']
        },
        // 3. The commuter: fresh zhaliang (rice-noodle sheet + youtiao on the board, three cuts → dual card)
        {
          id: 's1_c3',
          charId: 'commuter',
          name: 'The commuter',
          tutorial: true,
          isHurried: true,
          order: ['zhaliang'],
          arrivalLines: [
            'Boss, one fresh zhaliang, please! And cut it up for me — thanks!'
          ]
        }
      ]
    }
  ]
};
