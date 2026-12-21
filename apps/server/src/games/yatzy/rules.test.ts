import { describe, expect, it } from 'vitest';
import { yatzyMaxScores, yatzyRulesFor } from '@bgx/protocol/games/yatzy';

describe('yatzy rules text', () => {
  it('only shows the selected mode', () => {
    const scandinavian = yatzyRulesFor('scandinavian', false).join('\n');
    expect(scandinavian).toContain('斯堪的纳维亚 Yatzy');
    expect(scandinavian).not.toContain('北美 Yahtzee');
    expect(scandinavian).not.toContain('四季骰');
    expect(scandinavian).not.toContain('EX 骰（本局启用）');

    const american = yatzyRulesFor('american', true).join('\n');
    expect(american).toContain('北美 Yahtzee');
    expect(american).not.toContain('斯堪的纳维亚 Yatzy');
    expect(american).not.toContain('四季骰');
    expect(american).toContain('EX 骰（本局启用）');

    const seasons = yatzyRulesFor('seasons', true).join('\n');
    expect(seasons).toContain('四季骰');
    expect(seasons).toContain('十五之理');
    expect(seasons).not.toContain('斯堪的纳维亚 Yatzy');
    expect(seasons).not.toContain('北美 Yahtzee');
    expect(seasons).toContain('魔法书');
    expect(seasons).toContain('晶化魔盘');
    expect(seasons).toContain('无需特权');
    expect(seasons).toContain('90 分奖励 35 分');
    expect(seasons).not.toContain('十全老人');
    expect(seasons).not.toContain('EX 骰（本局启用）');
  });
});

describe('yatzy theoretical maximum scores', () => {
  it('classic variants only include their own categories', () => {
    expect(yatzyMaxScores('scandinavian')).toMatchObject({
      ones: 5,
      sixes: 30,
      onePair: 12,
      twoPairs: 22,
      threeOfAKind: 18,
      fourOfAKind: 24,
      smallStraight: 15,
      largeStraight: 20,
      fullHouse: 28,
      chance: 30,
      yatzy: 50,
    });
    expect(yatzyMaxScores('american')).toMatchObject({
      ones: 5,
      sixes: 30,
      threeOfAKind: 30,
      fourOfAKind: 30,
      fullHouse: 25,
      smallStraight: 30,
      largeStraight: 40,
      chance: 30,
      yatzy: 50,
    });
    expect(yatzyMaxScores('american').onePair).toBeUndefined();
  });

  it('season maxima follow each season\'s three active elements', () => {
    expect(yatzyMaxScores('seasons', 'winter')).toMatchObject({
      elementWater: 10,
      elementAir: 14,
      elementFire: 18,
      elementEarth: 0,
      stars: 10,
      crystals: 19,
      steps: 15,
      cards: 18,
      transmute: 15,
      triad: 35,
      starCrystal: 20,
      starCrystalCard: 29,
      allPips: 25,
      elementTide: 40,
      tenElders: 20,
      fifteenTruth: 48,
    });
    expect(yatzyMaxScores('seasons', 'spring')).toMatchObject({
      elementEarth: 10,
      elementWater: 14,
      elementAir: 18,
    });
    expect(yatzyMaxScores('seasons', 'summer')).toMatchObject({
      elementFire: 10,
      elementEarth: 14,
      elementWater: 18,
    });
    expect(yatzyMaxScores('seasons', 'autumn')).toMatchObject({
      elementAir: 10,
      elementFire: 14,
      elementEarth: 18,
    });
  });
});
