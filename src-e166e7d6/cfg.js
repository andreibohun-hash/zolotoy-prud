/* Все числа игры. Метры, секунды. Ядро и симулятор читают их отсюда. */
export const GOLD = 0, SILVER = 1, COPPER = 2, EMERALD = 3, RUBY = 4;
export const TYPES = [
  { id: GOLD,    key: 'gold',    name: 'Золото',  color: '#ffc23a' },
  { id: SILVER,  key: 'silver',  name: 'Серебро', color: '#dfe7f2' },
  { id: COPPER,  key: 'copper',  name: 'Медь',    color: '#d96a34' },
  { id: EMERALD, key: 'emerald', name: 'Изумруд', color: '#1fd07f' },
  { id: RUBY,    key: 'ruby',    name: 'Рубин',   color: '#ff3560' },
];

export const CFG = {
  CAM_DIST: 9.8,            // игровая камера до барона, м; на неё же садится последний кадр заставки
  // Поле
  X0: -6, Z0: -8, NX: 30, NZ: 40, CELL: .4,   // клетки 0,4 м; поле 12 × 16
  DH: .042,            // высота одной монеты в столбике клетки (объём монеты / площадь клетки)
  MAXH: 110,           // потолок столбика, монет
  SHOW: 6,             // сколько верхних монет клетки рисуем
  R: .16, T: .05,      // монета: радиус и толщина
  SLOPE: 5, SLOPE_D: 7,   // осыпь: перепад соседних клеток в монетах (прямой и по диагонали)
  SLIDES: 260,         // осыпаний за шаг, не больше

  // Барон
  RUN: 5.9, SWIM: 4.5, ACC_RUN: 34, ACC_SWIM: 20,   // скорость и разгон на полу и в монетах
  DEEP0: .06, DEEP1: .5,    // глубина «вброд» … «плывёт»
  SINK: .62,           // насколько глубоко сидит в куче
  SLOPE_PUSH: 7,       // скатывание с горки, м/с² на единицу уклона
  BODY: .5,            // радиус тела в куче
  PLOW: 190,           // монет в секунду раздвигает на полном ходу
  SPRAY: 46,           // брызг в секунду на полном ходу
  WALL: .45,           // отступ от края поля

  // Магнит
  MAG_R: 1.75, MAG_RATE: 130, MAG_DEPTH: 9,    // радиус, монет в секунду, на сколько монет вглубь
  SUCK_T0: .26, SUCK_T1: .5,                  // время полёта к башне
  LAST: 14,            // последние монеты сорта сами бегут к барону
  // Башня
  CAP: 150, PER_LAYER: 7, HEAD: 1.52,         // вместимость, монет в слое, высота макушки цилиндра
  // Колбы
  DEP_R: 3.0, DEP_RATE: 230, DEP_T: .42,
  // Бомбочка
  JUMP_T: .56, JUMP_H: 1.75, BOMB_R: 2.0, BOMB_CD: 2.1, BOMB_MAX: 230, BOMB_CATCH: 3.4,
  G: 15,               // тяжесть летящих монет

  // Усиления: прибавка за ступень
  UP: { magnet: { r: .28, rate: 40, depth: 2 }, tower: { cap: 60 }, fins: { k: .13 }, bomb: { r: .35, cd: -.3, max: 90 } },
  UP_MAX: 6,
};

/* Места колб (см. PLAN.md) */
export const SPOTS = { w1: [-6.8, -5], e1: [6.8, -5], w2: [-6.8, 1], e2: [6.8, 1], n: [0, -9] };

/* Уровни. heaps: x, z, радиус, высота, доли сортов (если нет — общие mix). order — порядок сортов у магнита. star — секунды на 3 и 2 звезды. */
export const LEVELS = [
  { name: 'Купальня', seed: 11, mood: 'day', start: [0, 5.2],
    order: [COPPER, GOLD], silos: { [COPPER]: 'w1', [GOLD]: 'n' }, mix: [.62, 0, .38, 0, 0],
    heaps: [{ x: .1, z: 1.1, r: 1.7, h: .7 }, { x: -2.6, z: -2.5, r: 1.95, h: 1.05 }, { x: 2.3, z: -3.4, r: 2.05, h: 1.2 }],
    scatter: 110, finds: [], star: [90, 130] },
  { name: 'Две трубы', seed: 23, mood: 'day', start: [0, 5.6],
    order: [COPPER, SILVER, GOLD], silos: { [COPPER]: 'w1', [SILVER]: 'e1', [GOLD]: 'n' }, mix: [.48, .27, .25, 0, 0],
    heaps: [{ x: -2.7, z: 1.2, r: 1.8, h: .95, mix: [.4, .1, .5, 0, 0] }, { x: 2.8, z: .6, r: 1.8, h: .95, mix: [.4, .52, .08, 0, 0] }, { x: 0, z: -4, r: 2.4, h: 1.35 }],
    scatter: 220, finds: [{ id: 'chest', x: 0, z: -4.2, gold: 160 }], star: [130, 180] },
  { name: 'Ночная смена', seed: 37, mood: 'night', start: [0, 6],
    order: [EMERALD, SILVER, GOLD], silos: { [EMERALD]: 'e2', [SILVER]: 'w1', [GOLD]: 'n' }, mix: [.5, .28, 0, .22, 0],
    heaps: [{ x: -3.4, z: 2.4, r: 1.7, h: .95 }, { x: 3.2, z: 1.2, r: 1.9, h: 1.15, mix: [.35, .1, 0, .55, 0] }, { x: -2.6, z: -3.2, r: 2.2, h: 1.4, mix: [.42, .5, 0, .08, 0] }, { x: 3, z: -4.6, r: 2.1, h: 1.3 }],
    scatter: 260, finds: [{ id: 'piggy', x: -2.7, z: -3.3 }, { id: 'chest', x: 3.1, z: -4.6, gold: 220 }], star: [165, 230] },
  { name: 'Рубиновый вечер', seed: 53, mood: 'ruby', start: [0, 6.2],
    order: [RUBY, COPPER, SILVER, GOLD], silos: { [RUBY]: 'e1', [COPPER]: 'w1', [SILVER]: 'w2', [GOLD]: 'n' }, mix: [.42, .2, .22, 0, .16],
    heaps: [{ x: 0, z: 1.6, r: 2.1, h: 1.3 }, { x: -3.8, z: -2, r: 2, h: 1.3, mix: [.35, .12, .5, 0, .03] }, { x: 3.8, z: -2.2, r: 2, h: 1.3, mix: [.4, .08, .08, 0, .44] }, { x: 0, z: -5.4, r: 2.3, h: 1.45, mix: [.45, .45, .06, 0, .04] }],
    scatter: 300, finds: [{ id: 'crown', x: 0, z: 1.5 }, { id: 'gramophone', x: 3.9, z: -2.4 }, { id: 'chest', x: 0, z: -5.4, gold: 260 }], star: [200, 280] },
  { name: 'Большой завал', seed: 71, mood: 'sunset', start: [0, 6.9],
    order: [COPPER, EMERALD, RUBY, SILVER, GOLD], silos: { [COPPER]: 'w2', [EMERALD]: 'e2', [RUBY]: 'e1', [SILVER]: 'w1', [GOLD]: 'n' }, mix: [.42, .16, .16, .13, .13],
    heaps: [{ x: 0, z: -2.2, r: 3.5, h: 1.9 }, { x: -4, z: 3.6, r: 1.7, h: 1, mix: [.3, .05, .6, .05, 0] }, { x: 4, z: 3.4, r: 1.7, h: 1, mix: [.3, .05, .05, .6, 0] }, { x: 4.2, z: -5.6, r: 1.7, h: 1.2, mix: [.35, .05, .05, .05, .5] }, { x: -4.2, z: -5.6, r: 1.7, h: 1.2, mix: [.35, .5, .05, .05, .05] }],
    scatter: 380, finds: [{ id: 'safe', x: 0, z: -2.4 }, { id: 'statue', x: -4, z: -5.4 }, { id: 'chest', x: 4, z: 3.4, gold: 200 }, { id: 'chest', x: 2.2, z: -3.6, gold: 260 }], star: [340, 480] },
];

/* Находки: радиус и высота тела — для касания и для «показалась из-под монет». boom — открывается бомбочкой. */
export const FINDS = {
  chest: { r: .55, h: .8, boom: true }, safe: { r: .5, h: .95, boom: true }, piggy: { r: .45, h: .75 },
  crown: { r: .38, h: .5 }, gramophone: { r: .45, h: 1 }, statue: { r: .35, h: .95 },
};
export const UPGRADES = ['magnet', 'tower', 'fins', 'bomb'];
