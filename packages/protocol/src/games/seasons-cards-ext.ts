import type { SeasonsCardDef } from './seasons.js';

/** Metadata follows the approved card-data workbook; suggested text takes precedence. */
export const EXT1_CARDS: readonly SeasonsCardDef[] = [
    {
      "id": 51,
      "nameZh": "阿尔戈斯之心",
      "nameEn": "Heart of Argos",
      "type": "magic_item",
      "cost": {"water":0,"earth":2,"fire":0,"air":0,"crystal":0},
      "points": 7,
      "effect": {
        "trigger": "permanent",
        "typeKey": "heart_of_argos",
        "triggers": [],
        "abilities": [
          {
            "kind": "sealed_energy",
            "amount": 1
          }
        ],
        "type": "heart_of_argos"
      },
      "desc": "持续：在行动轮中，如果你激活至少1张齿轮魔法牌，将1个土元素放置于本牌上。回合结束时将该元素放入你的储存区。",
      "descEn": "Heart of Argos",
      "extension": "ext1"
    },
    {
      "id": 52,
      "nameZh": "丰饶羊角",
      "nameEn": "Horn of Plenty",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":0,"air":0,"crystal":0},
      "points": 4,
      "effect": {
        "trigger": "permanent",
        "typeKey": "horn_of_plenty",
        "triggers": [
          "turn_end"
        ],
        "type": "horn_of_plenty"
      },
      "desc": "持续：回合结束时，弃掉1个能量元素，如果你弃掉的是土元素，你获得5颗水晶。",
      "descEn": "Horn of Plenty",
      "extension": "ext1"
    },
    {
      "id": 53,
      "nameZh": "妖精石碑",
      "nameEn": "Fairy Monolith",
      "type": "magic_item",
      "cost": {"water":0,"earth":2,"fire":0,"air":0,"crystal":0},
      "points": 6,
      "effect": {
        "trigger": "permanent",
        "typeKey": "fairy_monolith",
        "triggers": [
          "turn_end",
          "activation"
        ],
        "type": "fairy_monolith"
      },
      "desc": "齿轮：选择本牌上至少1个能量元素放回你的储存区。\n持续：回合结束时你可以从储存区拿取1个能量元素放置于本牌上。",
      "descEn": "Fairy Monolith",
      "extension": "ext1"
    },
    {
      "id": 54,
      "nameZh": "赛琳娜的法典",
      "nameEn": "Selenia′s Codex",
      "type": "magic_item",
      "cost": {"water":1,"earth":0,"fire":0,"air":1,"crystal":0},
      "points": 6,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "selenias_codex",
        "triggers": [
          "on_summon"
        ],
        "type": "selenias_codex"
      },
      "desc": "进场：将你场上的1张魔器拿回手牌中，但该魔器的召唤费用必须包含至少1个能量元素。",
      "descEn": "Selenia′s Codex",
      "extension": "ext1"
    },
    {
      "id": 55,
      "nameZh": "伊斯塔的卷轴",
      "nameEn": "Scroll of Ishtar",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":2,"air":0,"crystal":0},
      "points": 7,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "scroll_of_ishtar",
        "triggers": [
          "on_summon"
        ],
        "type": "scroll_of_ishtar"
      },
      "desc": "进场：提名1种能量元素后，从摸牌堆顶逐张展示卡牌至出现召唤费用含该元素的魔器，将其加入手牌或弃掉。若弃掉，可再执行此效果1次（只能重复1次）。",
      "descEn": "Scroll of Ishtar",
      "extension": "ext1"
    },
    {
      "id": 56,
      "nameZh": "麦瑟迪的魔灯",
      "nameEn": "Mesodae′s Lantern",
      "type": "magic_item",
      "cost": {"water":3,"earth":0,"fire":0,"air":3,"crystal":0},
      "points": 24,
      "effect": {
        "trigger": "permanent",
        "typeKey": "mesodaes_lantern",
        "triggers": [
          "turn_end"
        ],
        "abilities": [
          {
            "kind": "max_energy_plus",
            "amount": -1
          },
          {
            "kind": "no_free_summon"
          }
        ],
        "type": "mesodaes_lantern"
      },
      "desc": "持续：本牌不能通过其他魔法牌的效果免费召唤进场。你的储存区上限减1。回合结束时，你获得3颗水晶。",
      "descEn": "Mesodae′s Lantern",
      "extension": "ext1"
    },
    {
      "id": 57,
      "nameZh": "伊欧莱斯的雕像",
      "nameEn": "Statue of Eolis",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":1,"air":0,"crystal":0},
      "points": 6,
      "effect": {
        "trigger": "permanent",
        "typeKey": "statue_of_eolis",
        "triggers": [
          "season_change"
        ],
        "abilities": [
          {
            "kind": "max_energy_plus",
            "amount": -1
          }
        ],
        "type": "statue_of_eolis"
      },
      "desc": "持续：你的储存区上限减1。每当季节变换时，选择以下1项执行：\r\n（1）获得1个能量元素。\r\n（2）获得2颗水晶，并查看摸牌堆顶1张牌。",
      "descEn": "Statue of Eolis",
      "extension": "ext1"
    },
    {
      "id": 58,
      "nameZh": "神仆罗网",
      "nameEn": "Familiar Catcher",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":1,"air":1,"crystal":0},
      "points": 7,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "familiar_catcher",
        "triggers": [
          "on_summon"
        ],
        "type": "familiar_catcher"
      },
      "desc": "进场：从摸牌堆顶逐张展示卡牌，直到出现1张神仆，将其加入手牌或弃掉。若弃掉，可再执行此效果1次（只能重复1次）。",
      "descEn": "Familiar Catcher",
      "extension": "ext1"
    },
    {
      "id": 59,
      "nameZh": "伊欧的转化魔盘",
      "nameEn": "Io′s Transmuter",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":0,"air":0,"crystal":0},
      "points": 6,
      "effect": {
        "trigger": "permanent",
        "typeKey": "transmute_on_crystal_die",
        "triggers": [],
        "type": "transmute_on_crystal_die"
      },
      "desc": "持续：若你因季节骰获得水晶，本行动轮你可以执行转化行动。若你使用本牌来转化能量元素，回合结束时你获得2颗水晶。",
      "descEn": "Io′s Transmuter",
      "extension": "ext1"
    },
    {
      "id": 60,
      "nameZh": "重生王座",
      "nameEn": "Throne of Renewal",
      "type": "magic_item",
      "cost": {"water":1,"earth":0,"fire":2,"air":0,"crystal":0},
      "points": 10,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "throne_of_renewal",
        "triggers": [
          "on_summon"
        ],
        "type": "throne_of_renewal"
      },
      "desc": "进场：弃掉1张手牌：摸取1张魔法牌加入手牌并将你徽章条上的魔法指示物后退1格。",
      "descEn": "Throne of Renewal",
      "extension": "ext1"
    },
    {
      "id": 61,
      "nameZh": "复活药剂",
      "nameEn": "Potion of Resurrection",
      "type": "magic_item",
      "cost": {"water":0,"earth":1,"fire":1,"air":0,"crystal":0},
      "points": 0,
      "effect": {
        "trigger": "activation",
        "typeKey": "potion_of_resurrection",
        "triggers": [
          "activation"
        ],
        "type": "potion_of_resurrection"
      },
      "desc": "齿轮：牺牲本牌并查看弃牌区顶的5张牌：选择其中1张加入手牌并将其他牌放入弃牌区底。",
      "descEn": "Potion of Resurrection",
      "extension": "ext1"
    },
    {
      "id": 62,
      "nameZh": "远古珍宝",
      "nameEn": "Jewel of the Ancients",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":2,"air":0,"crystal":0},
      "points": 10,
      "effect": {
        "trigger": "activation",
        "typeKey": "jewel_of_the_ancients",
        "triggers": [
          "activation"
        ],
        "abilities": [
          {
            "kind": "eog_score"
          }
        ],
        "type": "jewel_of_the_ancients"
      },
      "desc": "齿轮：拿取你的储存区中3个相同的能量元素：1个放置在本牌上并弃掉其余2个。\n持续：游戏结束时，若本牌上有3个以上（含3个）的能量元素则获得35颗水晶；否则失去10颗水晶。",
      "descEn": "Jewel of the Ancients",
      "extension": "ext1"
    },
    {
      "id": 63,
      "nameZh": "泽拉神盾",
      "nameEn": "Shield of Zira",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":0,"air":1,"crystal":0},
      "points": 5,
      "effect": {
        "trigger": "permanent",
        "typeKey": "shield_of_zira",
        "triggers": [],
        "type": "shield_of_zira"
      },
      "desc": "持续：当你必须牺牲或是弃掉魔法牌时，你可以牺牲本牌来代替。如果你这么做，你还会获得10颗水晶。",
      "descEn": "Shield of Zira",
      "extension": "ext1"
    },
    {
      "id": 64,
      "nameZh": "禅定魔骰",
      "nameEn": "Steadfast Die",
      "type": "magic_item",
      "cost": {"water":0,"earth":1,"fire":0,"air":1,"crystal":0},
      "points": 10,
      "effect": {
        "trigger": "permanent",
        "typeKey": "steadfast_die",
        "triggers": [],
        "type": "steadfast_die"
      },
      "desc": "持续：若不执行季节骰的行动，你可以选择以下1项执行：\r\n（1）召唤等级提升1级。\r\n（2）获得1个能量元素。\r\n（3）该行动轮中可以执行转化行动。",
      "descEn": "Steadfast Die",
      "extension": "ext1"
    },
    {
      "id": 65,
      "nameZh": "时光护符",
      "nameEn": "Amulet of Time",
      "type": "magic_item",
      "cost": {"water":2,"earth":0,"fire":0,"air":0,"crystal":0},
      "points": 9,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "amulet_of_time",
        "triggers": [
          "on_summon"
        ],
        "type": "amulet_of_time"
      },
      "desc": "进场：获得2个能量元素。从手牌中弃掉X张魔法牌然后摸取X张魔法牌加入手牌。",
      "descEn": "Amulet of Time",
      "extension": "ext1"
    },
    {
      "id": 66,
      "nameZh": "邪术望远镜",
      "nameEn": "Arcane Telescope",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":0,"air":0,"crystal":0},
      "points": 8,
      "effect": {
        "trigger": "activation",
        "typeKey": "arcane_telescope",
        "triggers": [
          "activation"
        ],
        "type": "arcane_telescope"
      },
      "desc": "齿轮：弃掉2颗水晶：查看摸牌堆顶的3张牌，然后任意调整它们的顺序再放回摸牌堆顶。",
      "descEn": "Arcane Telescope",
      "extension": "ext1"
    },
    {
      "id": 67,
      "nameZh": "阿尔戈斯的猎鹰",
      "nameEn": "Argos Hawk",
      "type": "familiar",
      "cost": {"water":0,"earth":1,"fire":0,"air":1,"crystal":0},
      "points": 4,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "argos_hawk",
        "triggers": [
          "on_summon",
          "activation"
        ],
        "type": "argos_hawk"
      },
      "desc": "进场：获得10颗水晶且你的召唤等级提升1级。\n齿轮：牺牲本牌：每位对手的召唤等级下降1级但获得6颗水晶。",
      "descEn": "Argos Hawk",
      "extension": "ext1"
    },
    {
      "id": 68,
      "nameZh": "篡夺者乌鸦",
      "nameEn": "Raven the Usurper",
      "type": "familiar",
      "cost": {"water":0,"earth":0,"fire":1,"air":0,"crystal":0},
      "points": 2,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "raven_the_usurper",
        "triggers": [
          "on_summon"
        ],
        "type": "raven_the_usurper"
      },
      "desc": "进场：放1个乌鸦标记在对手的魔器上并支付该魔器的召唤费用：本牌获得复制魔器的效果。\n持续：当本牌复制的魔器离场时，牺牲本牌。",
      "descEn": "Raven the Usyrper",
      "extension": "ext1"
    },
    {
      "id": 69,
      "nameZh": "阿尔戈斯的守望者",
      "nameEn": "Warden of Argos",
      "type": "familiar",
      "cost": {"water":0,"earth":0,"fire":0,"air":1,"crystal":0},
      "points": 6,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "warden_of_argos",
        "triggers": [
          "on_summon"
        ],
        "type": "warden_of_argos"
      },
      "desc": "进场：选择以下的1项效果：\r\n（1）每位玩家从自己的储存区弃掉4个能量元素。\r\n（2）每位玩家弃掉1张魔法牌。",
      "descEn": "Warden of Argos",
      "extension": "ext1"
    },
    {
      "id": 70,
      "nameZh": "暗影小鼠",
      "nameEn": "Ratty Nightshade",
      "type": "familiar",
      "cost": {"water":0,"earth":0,"fire":0,"air":0,"crystal":2},
      "costByPlayers": { "2": { "crystal": 2 }, "3": { "crystal": 4 }, "4": { "crystal": 6 } },
      "points": 8,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "ratty_nightshade",
        "triggers": [
          "on_summon"
        ],
        "type": "ratty_nightshade"
      },
      "desc": "进场：从每位对手的储存区中分别任选至多2个能量元素，放置到你的储存区中。",
      "descEn": "Ratty Nightshade",
      "extension": "ext1"
    }
];

export const EXT2_CARDS: readonly SeasonsCardDef[] = [
    {
      "id": 71,
      "nameZh": "龙魂",
      "nameEn": "Dragonsoul",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":0,"air":0,"crystal":0},
      "points": 8,
      "effect": {
        "trigger": "activation",
        "typeKey": "dragonsoul",
        "triggers": [
          "activation"
        ],
        "type": "dragonsoul"
      },
      "desc": "齿轮：弃掉1颗水晶：重置1张已横置的魔法牌（龙魂除外）。",
      "descEn": "Dragonsoul",
      "extension": "ext2"
    },
    {
      "id": 72,
      "nameZh": "熔岩之心",
      "nameEn": "Magma Core",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":1,"air":0,"crystal":0},
      "points": 0,
      "effect": {
        "trigger": "permanent",
        "typeKey": "magma_core",
        "triggers": [
          "opponent_summon",
          "activation"
        ],
        "type": "magma_core"
      },
      "desc": "持续：每当你的对手召唤1张魔法牌，你立刻获得1个火元素。\n齿轮：牺牲本牌：获得3个火元素。",
      "descEn": "Magma Core",
      "extension": "ext2",
      "costByPlayers": {
        "2": {
          "fire": 1
        },
        "3": {
          "fire": 2
        },
        "4": {
          "fire": 3
        }
      }
    },
    {
      "id": 73,
      "nameZh": "天命不凡",
      "nameEn": "Twist of Fate",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":0,"air":0,"crystal":0},
      "points": 0,
      "effect": {
        "trigger": "permanent",
        "typeKey": "draft_twist",
        "triggers": [
          "draft_end"
        ],
        "abilities": [
          {
            "kind": "draft_twist"
          }
        ],
        "type": "draft_twist"
      },
      "desc": "-：在序章阶段选定9张魔法牌后，将本牌移出游戏并摸取2张魔法牌：将其中1张加入手牌，并弃掉另一张。在竞赛开始前，将摸牌堆中的“天命不凡”移出游戏后重新洗匀。",
      "descEn": "Twist of Fate",
      "extension": "ext2"
    },
    {
      "id": 74,
      "nameZh": "远古药剂",
      "nameEn": "Potion of the Ancients",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":1,"air":1,"crystal":0},
      "points": 0,
      "effect": {
        "trigger": "activation",
        "typeKey": "potion_of_the_ancients",
        "triggers": [
          "activation"
        ],
        "type": "potion_of_the_ancients"
      },
      "desc": "齿轮：牺牲本牌并选择获得以下效果中的2个：\r\n（1）你储存区中所有的能量元素都各转化为4颗水晶。\r\n（2）摸取2张魔法牌，然后选择1张加入手牌，弃掉另1张。\r\n（3）你的召唤等级提升2级。\r\n（4）获得4个能量元素。",
      "descEn": "Potion of the Ancients",
      "extension": "ext2"
    },
    {
      "id": 75,
      "nameZh": "艾赛尔的喷泉",
      "nameEn": "Ethiel′s Fountain",
      "type": "magic_item",
      "cost": {"water":0,"earth":2,"fire":0,"air":0,"crystal":0},
      "points": 7,
      "effect": {
        "trigger": "permanent",
        "typeKey": "ethiels_fountain",
        "triggers": [
          "turn_end"
        ],
        "type": "ethiels_fountain"
      },
      "desc": "持续：回合结束时，若你没有手牌，则获得3颗水晶。",
      "descEn": "Ethiel′s Fountain",
      "extension": "ext2"
    },
    {
      "id": 76,
      "nameZh": "科洛夫的表盘",
      "nameEn": "Dial of Colof",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":1,"air":0,"crystal":0},
      "points": 12,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "dial_of_colof",
        "triggers": [
          "on_summon",
          "turn_end"
        ],
        "type": "dial_of_colof"
      },
      "desc": "进场：你的召唤等级提升2级。\n持续：回合结束时，若你场上的魔法牌比某位对手多，你可重掷本回合未被选取的季节骰。",
      "descEn": "Dial of Colof",
      "extension": "ext2"
    },
    {
      "id": 77,
      "nameZh": "永恒圣杯",
      "nameEn": "Chalice of Eternity",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":1,"air":1,"crystal":0},
      "points": 10,
      "effect": {
        "trigger": "permanent",
        "typeKey": "chalice_of_eternity",
        "triggers": [
          "turn_end",
          "activation"
        ],
        "type": "chalice_of_eternity"
      },
      "desc": "持续：回合结束时，你可以将1个能量元素从储存区放至本牌上。\n齿轮：弃掉本牌上4个能量元素：摸取4张魔法牌，选择1张免费召唤进场，其余3张弃掉。",
      "descEn": "Chalice of Eternity",
      "extension": "ext2"
    },
    {
      "id": 78,
      "nameZh": "凛冬权杖",
      "nameEn": "Staff of Winter",
      "type": "magic_item",
      "cost": {"water":2,"earth":0,"fire":0,"air":0,"crystal":0},
      "points": 6,
      "effect": {
        "trigger": "permanent",
        "typeKey": "staff_of_winter",
        "triggers": [
          "activation"
        ],
        "type": "staff_of_winter"
      },
      "desc": "持续：冬季时，你储存区中的任何元素都可以被视作土元素。\n齿轮：弃掉1个魔器：获得3个能量元素。",
      "descEn": "Staff of Winter",
      "extension": "ext2"
    },
    {
      "id": 79,
      "nameZh": "古墓护符",
      "nameEn": "Sepulchral Amulet",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":2,"air":0,"crystal":0},
      "points": 8,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "sepulchral_amulet",
        "triggers": [
          "on_summon"
        ],
        "type": "sepulchral_amulet"
      },
      "desc": "进场：查看弃牌区顶的3张牌：选择其中1张加入手牌，1张放至摸牌堆顶，1张放入摸牌堆底。",
      "descEn": "Sepulchral Amulet",
      "extension": "ext2"
    },
    {
      "id": 80,
      "nameZh": "艾欧里斯复制器",
      "nameEn": "Eolis′s Replicator",
      "type": "magic_item",
      "cost": {"water":1,"earth":0,"fire":0,"air":0,"crystal":0},
      "points": 7,
      "effect": {
        "trigger": "activation",
        "typeKey": "eolis_replicator",
        "triggers": [
          "activation"
        ],
        "type": "eolis_replicator"
      },
      "desc": "齿轮：弃掉1个水元素：将1张复制魔法牌（7点声望值无任何效果的魔器）放到你的场上。",
      "descEn": "Eolis′s Replicator",
      "extension": "ext2"
    },
    {
      "id": 81,
      "nameZh": "伊斯特的竖琴",
      "nameEn": "Estorian Harp",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":0,"air":1,"crystal":0},
      "points": 8,
      "effect": {
        "trigger": "activation",
        "typeKey": "estorian_harp",
        "triggers": [
          "activation"
        ],
        "type": "estorian_harp"
      },
      "desc": "齿轮：弃掉2个相同的能量元素：召唤等级提升1级，并且获得3颗水晶。",
      "descEn": "Estorian Harp",
      "extension": "ext2"
    },
    {
      "id": 82,
      "nameZh": "时光魔环",
      "nameEn": "Chrono-Ring",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":0,"air":0,"crystal":2},
      "costByPlayers": { "2": { "crystal": 2 }, "3": { "crystal": 1 }, "4": { "crystal": 0 } },
      "points": 12,
      "effect": {
        "trigger": "permanent",
        "typeKey": "chrono_ring",
        "triggers": [
          "month_advance"
        ],
        "type": "chrono_ring"
      },
      "desc": "持续：只要季节指示物一次性前进3格以上（含3格），获得4颗水晶或者1个能量元素。",
      "descEn": "Chrono-Ring",
      "extension": "ext2"
    },
    {
      "id": 83,
      "nameZh": "假冒的阿瑞斯",
      "nameEn": "Arus′s Mimicry",
      "type": "magic_item",
      "cost": {"water":1,"earth":1,"fire":0,"air":1,"crystal":0},
      "points": 10,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "arus_mimicry",
        "triggers": [
          "on_summon"
        ],
        "type": "arus_mimicry"
      },
      "desc": "进场：弃掉或牺牲1张魔法牌：获得12颗水晶。 ",
      "descEn": "Arus′s Mimicry",
      "extension": "ext2"
    },
    {
      "id": 84,
      "nameZh": "食肉铁青树",
      "nameEn": "Carnivora Strombosea",
      "type": "magic_item",
      "cost": {"water":0,"earth":1,"fire":1,"air":1,"crystal":0},
      "points": 12,
      "effect": {
        "trigger": "permanent",
        "typeKey": "carnivora_strombosea",
        "triggers": [
          "turn_end"
        ],
        "type": "carnivora_strombosea"
      },
      "desc": "持续：回合结束时，若你储存区中没有能量元素，查看摸牌堆顶第1张牌，并执行以下之一：\r\n（1）将其放回摸牌堆顶。\r\n（2）将其加入手牌，然后你的召唤等级下降1级。",
      "descEn": "At the end of your turn, if your reserve contains no elements (ignoring water tokens), look at the top card of the draw pile: put it back on top, or add it to your hand and reduce your summoning gauge by 1 (only if you have a spare gauge).",
      "extension": "ext2"
    },
    {
      "id": 85,
      "nameZh": "乌姆的灵魂牢笼",
      "nameEn": "Urmian Psychic Cage",
      "type": "magic_item",
      "cost": {"water":0,"earth":0,"fire":0,"air":0,"crystal":2},
      "points": 10,
      "effect": {
        "trigger": "permanent",
        "typeKey": "urmian_psychic_cage",
        "triggers": [
          "summon"
        ],
        "type": "urmian_psychic_cage"
      },
      "desc": "持续：本牌须配备1个陷阱标记进场。当陷阱标记在本牌上时，任何玩家（包括你）让魔法牌进场须执行以下之一：\r\n（1）弃掉该进场魔法牌，且不能执行其效果。\r\n（2）牺牲1张魔法牌。\r\n在以上任一效果发生后，将陷阱标记移除。",
      "descEn": "Urmian Psychic Cage",
      "extension": "ext2"
    },
    {
      "id": 86,
      "nameZh": "拉格菲尔德的仆从",
      "nameEn": "Servant of Ragfield",
      "type": "familiar",
      "cost": {"water":0,"earth":0,"fire":1,"air":1,"crystal":0},
      "points": 10,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "servant_of_ragfield",
        "triggers": [
          "on_summon"
        ],
        "type": "servant_of_ragfield"
      },
      "desc": "进场：拥有10颗以上（含10颗）水晶的所有玩家将召唤等级提升1级，并各摸取1张魔法牌将其加入手牌或是弃掉。",
      "descEn": "Servant of Ragfield",
      "extension": "ext2"
    },
    {
      "id": 87,
      "nameZh": "阿尔戈斯的魔藤",
      "nameEn": "Argosian Tangleweed",
      "type": "familiar",
      "cost": {"water":0,"earth":1,"fire":0,"air":1,"crystal":0},
      "points": 14,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "argosian_tangleweed",
        "triggers": [
          "on_summon"
        ],
        "type": "argosian_tangleweed"
      },
      "desc": "进场：放一个钢锁标记到1位对手的神仆牌上。\n持续：带有钢锁标记的神仆失去其所有效果。",
      "descEn": "Argosian Tangleweed",
      "extension": "ext2"
    },
    {
      "id": 88,
      "nameZh": "伊欧的爪牙",
      "nameEn": "Io′s Minion",
      "type": "familiar",
      "cost": {"water":0,"earth":0,"fire":0,"air":1,"crystal":0},
      "points": -5,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "ios_minion",
        "triggers": [
          "on_summon",
          "activation"
        ],
        "type": "ios_minion"
      },
      "desc": "进场：获得1个风元素，并将召唤等级提升1级。\n持续：你无法获得水晶。\n齿轮：弃掉1个风元素：重置本牌并传给下家。",
      "descEn": "Io′s Minion",
      "extension": "ext2"
    },
    {
      "id": 89,
      "nameZh": "猫头鹰的神谕",
      "nameEn": "Otus the Oracle",
      "type": "familiar",
      "cost": {"water":1,"earth":0,"fire":0,"air":1,"crystal":0},
      "points": 10,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "otus_the_oracle",
        "triggers": [
          "on_summon"
        ],
        "type": "otus_the_oracle"
      },
      "desc": "进场：摸取等同玩家人数的魔法牌摊开在游戏区中央，每位玩家在自己的行动轮中只能召唤其中的1张牌，并须支付其费用。",
      "descEn": "Otus the Oracle",
      "extension": "ext2"
    },
    {
      "id": 90,
      "nameZh": "暗影诡计",
      "nameEn": "Crafty Nightshade",
      "type": "familiar",
      "cost": {"water":0,"earth":0,"fire":1,"air":0,"crystal":0},
      "points": 4,
      "effect": {
        "trigger": "on_summon",
        "typeKey": "crafty_nightshade",
        "triggers": [
          "on_summon"
        ],
        "type": "crafty_nightshade"
      },
      "desc": "进场：将摸牌堆顶的2张牌加入你的手牌：你任选1张手牌给予场上魔法牌最少的对手。",
      "descEn": "Crafty Nightshade",
      "extension": "ext2"
    }
];

export const EXT_CARDS: readonly SeasonsCardDef[] = [...EXT1_CARDS, ...EXT2_CARDS];
export const EXT_CARD_BY_ID: ReadonlyMap<number, SeasonsCardDef> = new Map(
  EXT_CARDS.map((item) => [item.id, item]),
);
export const EXTENSIONS = {
  ext1: { id: 'ext1', name: '魔法王国', cards: EXT1_CARDS },
  ext2: { id: 'ext2', name: '命运之路', cards: EXT2_CARDS },
} as const;
