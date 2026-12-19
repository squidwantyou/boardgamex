/**
 * 四季骰面数据：从 /home/squid/DSH_workspace/bgx_seasons/src/server/rules/dice.ts
 * 逐项复制（2026-12-19）。每季 5 颗、每颗 6 面；骰面 roll 1–6 同时是
 * bgx_seasons 的骰面图标文件名后缀。
 *
 * 本文件只保存数据，不依赖 bgx_seasons；不要在运行时 import 该仓库。
 */
export const yatzyElements = ['water', 'earth', 'fire', 'air'] as const;
export type YatzyElement = (typeof yatzyElements)[number];

export const yatzySeasons = ['winter', 'spring', 'summer', 'autumn'] as const;
export type YatzySeason = (typeof yatzySeasons)[number];

export interface YatzySeasonDieRewards {
  summon?: true;
  transmute?: true;
  card?: true;
  crystals?: number;
  water?: number;
  earth?: number;
  fire?: number;
  air?: number;
}

export interface YatzySeasonDieFace {
  roll: number;
  pip: number;
  rewards: YatzySeasonDieRewards;
}

export interface YatzySeasonDie {
  id: number;
  faces: readonly YatzySeasonDieFace[];
}

export interface YatzySeasonInfo {
  label: string;
  /** 该季的主元素 */
  element: YatzyElement;
  letter: string;
  /** 两个丰富元素（图标分数 ×2） */
  richElements: readonly YatzyElement[];
  /** 欠缺元素（图标分数 ×3） */
  scarceElement: YatzyElement;
  /** 该季完全不出现的元素 */
  missingElement: YatzyElement;
}

export const YATZY_SEASON_INFO: Record<YatzySeason, YatzySeasonInfo> = {
  winter: { label: '冬季', element: 'water', letter: 'w', richElements: ['water', 'air'], scarceElement: 'fire', missingElement: 'earth' },
  spring: { label: '春季', element: 'earth', letter: 's', richElements: ['earth', 'water'], scarceElement: 'air', missingElement: 'fire' },
  summer: { label: '夏季', element: 'fire', letter: 'u', richElements: ['fire', 'earth'], scarceElement: 'water', missingElement: 'air' },
  autumn: { label: '秋季', element: 'air', letter: 'f', richElements: ['air', 'fire'], scarceElement: 'earth', missingElement: 'water' },
};

export const YATZY_SEASON_DICE: Record<YatzyElement, readonly YatzySeasonDie[]> = {
  "water": [
    {
      "id": 1,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "water": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "water": 1,
            "air": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 6
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "crystals": 2,
            "water": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "fire": 1
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "air": 1
          }
        }
      ]
    },
    {
      "id": 2,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "fire": 1
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "air": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "air": 2
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "water": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "crystals": 6
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "water": 2
          }
        }
      ]
    },
    {
      "id": 3,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "water": 2
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "summon": true,
            "fire": 1
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "summon": true,
            "transmute": true,
            "air": 1
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "transmute": true,
            "water": 1,
            "air": 1
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "crystals": 3,
            "water": 2
          }
        }
      ]
    },
    {
      "id": 4,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "crystals": 3,
            "water": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "water": 1,
            "air": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "summon": true,
            "water": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "air": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "fire": 1
          }
        }
      ]
    },
    {
      "id": 5,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "fire": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "air": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "water": 1,
            "air": 1
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "water": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "water": 2
          }
        }
      ]
    }
  ],
  "earth": [
    {
      "id": 1,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "water": 1,
            "earth": 1
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "earth": 2
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 6
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "crystals": 2,
            "earth": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "water": 1
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "air": 1
          }
        }
      ]
    },
    {
      "id": 2,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "air": 1
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "water": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "earth": 2
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "water": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "earth": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "crystals": 6
          }
        }
      ]
    },
    {
      "id": 3,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "earth": 2
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "summon": true,
            "transmute": true,
            "water": 1
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "summon": true,
            "air": 1
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "crystals": 3,
            "earth": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "transmute": true,
            "water": 1,
            "earth": 1
          }
        }
      ]
    },
    {
      "id": 4,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "crystals": 3,
            "earth": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "water": 1,
            "earth": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "summon": true,
            "earth": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "air": 1
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "water": 2
          }
        }
      ]
    },
    {
      "id": 5,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "air": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "water": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "water": 1,
            "earth": 1
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "earth": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "earth": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "card": true
          }
        }
      ]
    }
  ],
  "fire": [
    {
      "id": 1,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "fire": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "fire": 1,
            "earth": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 6
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "crystals": 2,
            "fire": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "water": 1
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "earth": 1
          }
        }
      ]
    },
    {
      "id": 2,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "water": 1
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "earth": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "fire": 2
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "earth": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "crystals": 6
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "fire": 2
          }
        }
      ]
    },
    {
      "id": 3,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "crystals": 3,
            "fire": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "fire": 1,
            "earth": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "summon": true,
            "fire": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "earth": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "water": 1
          }
        }
      ]
    },
    {
      "id": 4,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "fire": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "summon": true,
            "transmute": true,
            "earth": 1
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "summon": true,
            "water": 1
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "crystals": 3,
            "fire": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "transmute": true,
            "fire": 1,
            "earth": 1
          }
        }
      ]
    },
    {
      "id": 5,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "earth": 1
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "water": 2
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "fire": 2
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "fire": 1,
            "earth": 1
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "fire": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "card": true
          }
        }
      ]
    }
  ],
  "air": [
    {
      "id": 1,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "air": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "air": 1,
            "fire": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 6
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "crystals": 2,
            "air": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "fire": 1
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "earth": 1
          }
        }
      ]
    },
    {
      "id": 2,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "fire": 1
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "earth": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "air": 2
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "fire": 2
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "crystals": 6
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "air": 2
          }
        }
      ]
    },
    {
      "id": 3,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "crystals": 3,
            "air": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "transmute": true,
            "air": 1,
            "fire": 1
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "summon": true,
            "air": 2
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "transmute": true,
            "earth": 1
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "summon": true,
            "fire": 2
          }
        }
      ]
    },
    {
      "id": 4,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "air": 2
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "card": true
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "summon": true,
            "transmute": true,
            "fire": 1
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "summon": true,
            "earth": 1
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "crystals": 3,
            "air": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "transmute": true,
            "fire": 1,
            "air": 1
          }
        }
      ]
    },
    {
      "id": 5,
      "faces": [
        {
          "roll": 1,
          "pip": 1,
          "rewards": {
            "summon": true,
            "transmute": true,
            "fire": 1
          }
        },
        {
          "roll": 2,
          "pip": 1,
          "rewards": {
            "summon": true,
            "earth": 2
          }
        },
        {
          "roll": 3,
          "pip": 2,
          "rewards": {
            "crystals": 1,
            "air": 2
          }
        },
        {
          "roll": 4,
          "pip": 2,
          "rewards": {
            "transmute": true,
            "air": 1,
            "fire": 1
          }
        },
        {
          "roll": 5,
          "pip": 3,
          "rewards": {
            "summon": true,
            "air": 2
          }
        },
        {
          "roll": 6,
          "pip": 3,
          "rewards": {
            "card": true
          }
        }
      ]
    }
  ]
};

export function yatzySeasonDice(season: YatzySeason): readonly YatzySeasonDie[] {
  return YATZY_SEASON_DICE[YATZY_SEASON_INFO[season].element];
}
