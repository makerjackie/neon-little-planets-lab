import type { DistrictId, StationId, UpgradeId } from '../chapter/data';
import type { OrderItem, ShiftStats } from '../contracts';

export interface UpgradeSpec {
  id: UpgradeId;
  name: string;
  icon: string;
  cost: number;
  summary: string;
}

export const UPGRADES: UpgradeSpec[] = [
  { id: 'turbo', name: '涡轮锂电', icon: '⚡', cost: 25, summary: '+22% 极速 & 涡轮回充加速' },
  { id: 'shockbox', name: '陀螺仪减震箱', icon: '📦', cost: 30, summary: '飞坡零晃洒 & -65% 颠簸损伤' },
  { id: 'radar', name: '满级派单雷达', icon: '📡', cost: 35, summary: '+35% 打赏加成 & 更大感应半径' },
];

export interface DeliveryOutcome {
  order: OrderItem;
  stars: 3 | 4 | 5;
  basePay: number;
  tip: number;
  footBonus: number;
  streakCount: number;
  streakMultiplier: number;
  totalEarned: number;
  review: string;
  rushHourJustStarted: boolean;
  shiftJustCompleted: boolean;
}

export interface SpillNotice {
  order: OrderItem;
  damage: number;
  message: string;
}

interface OrderTemplate {
  baseId: string;
  dish: string;
  icon: string;
  trait: OrderItem['trait'];
  pickupStation: StationId;
  pickupName: string;
  pickupDistrict: DistrictId;
  pickupBanter: string;
  dropoffStation: StationId;
  dropoffName: string;
  dropoffDistrict: DistrictId;
  requireFoot?: boolean;
  pay: number;
  rushPay?: number;
  rushSignature?: boolean;
  maxTime: number;
  fragility: number;
  coolRate: number;
  customerNote: string;
  fiveStarReviews: string[];
  fourStarReviews: string[];
  lowStarReviews: string[];
}

export const ORDER_TEMPLATES: OrderTemplate[] = [
  {
    baseId: 'bbq',
    dish: '深夜炭烤串',
    icon: '🍢',
    trait: '热销急单',
    pickupStation: 'shop_bbq',
    pickupName: '老张炭火烧烤',
    pickupDistrict: 'nightmarket',
    pickupBanter: '老张：刚出锅的羊肉串，趁热冲！',
    dropoffStation: 'drop_apartments',
    dropoffName: '老小区楼梯房',
    dropoffDistrict: 'apartments',
    pay: 15,
    maxTime: 75,
    fragility: 0.45,
    coolRate: 0.35,
    customerNote: '多撒孜然辣椒面，谢谢小哥！',
    fiveStarReviews: [
      '烤串还在滋滋冒油！小哥骑得比风还快！',
      '太香了！袋鼠头盔帅到我想给十颗星！',
    ],
    fourStarReviews: [
      '串稍微歪了点，但味道依然绝绝子，好评！',
    ],
    lowStarReviews: [
      '凉了一丢丢不过深夜能吃上炭烤已经很幸福啦！',
    ],
  },
  {
    baseId: 'coffee',
    dish: '冰美式',
    icon: '☕',
    trait: '怕颠洒',
    pickupStation: 'shop_coffee',
    pickupName: '夜市手冲咖啡摊',
    pickupDistrict: 'nightmarket',
    pickupBanter: '手冲摊：冰美式封口加厚啦，别飞坡太猛！',
    dropoffStation: 'drop_cbd',
    dropoffName: 'CBD 写字楼大堂',
    dropoffDistrict: 'cbd',
    pay: 12,
    maxTime: 80,
    fragility: 1.3,
    coolRate: 0.12,
    customerNote: '加冰续命！别走太颠的路呀～',
    fiveStarReviews: [
      '一滴没洒！加班狗的命是小哥救回来的！',
      '杯盖干干净净，这手稳得像装了云台！',
    ],
    fourStarReviews: [
      '洒了一点点在杯壁上，但冰块还在，好评！',
    ],
    lowStarReviews: [
      '袋子里半杯咖啡游了泳…下次过坎慢点呀小哥哈哈',
    ],
  },
  {
    baseId: 'noodle',
    dish: '柳州螺蛳粉',
    icon: '🍜',
    trait: '怕凉',
    pickupStation: 'shop_noodle',
    pickupName: '阿婆螺蛳粉',
    pickupDistrict: 'nightmarket',
    pickupBanter: '阿婆：加满酸笋炸蛋，汤滚烫拿稳咯！',
    dropoffStation: 'drop_village',
    dropoffName: '城中村握手楼',
    dropoffDistrict: 'village',
    requireFoot: true,
    pay: 14,
    maxTime: 85,
    fragility: 0.55,
    coolRate: 0.65,
    customerNote: '加炸蛋酸笋！握手楼窄，路边泊车步行上楼加赏！',
    fiveStarReviews: [
      '小哥爬楼比电梯还快，螺蛳粉烫嘴超正！',
      '酸笋脆炸蛋酥，连整栋握手楼都馋哭了！',
    ],
    fourStarReviews: [
      '汤还热乎着，粉稍微泡软一丢丢但超好吃！',
    ],
    lowStarReviews: [
      '有点温了，不过加个热水照样嗦得飞起！',
    ],
  },
  {
    baseId: 'boba',
    dish: '波霸珍珠奶茶',
    icon: '🧋',
    trait: '怕颠洒',
    pickupStation: 'shop_coffee',
    pickupName: '夜市手冲咖啡摊',
    pickupDistrict: 'nightmarket',
    pickupBanter: '手冲摊：热波霸刚摇好，别颠成奶昔啦！',
    dropoffStation: 'drop_subway',
    dropoffName: '地铁口出站口',
    dropoffDistrict: 'subway',
    pay: 11,
    maxTime: 70,
    fragility: 1.2,
    coolRate: 0.14,
    customerNote: '刚下末班地铁在出口等你，三分糖去冰！',
    fiveStarReviews: [
      '刚出地铁站就喝上热乎波霸，幸福感拉满！',
      '一滴未漏，小哥这车技堪比秋名山电驴！',
    ],
    fourStarReviews: [
      '吸管袋湿了点点，奶茶超好喝！',
    ],
    lowStarReviews: [
      '摇得挺均匀的哈哈，珍珠都摇匀了！',
    ],
  },
  {
    baseId: 'claypot',
    dish: '腊味煲仔饭',
    icon: '🍲',
    trait: '怕凉',
    pickupStation: 'shop_bbq',
    pickupName: '老张炭火烧烤',
    pickupDistrict: 'nightmarket',
    pickupBanter: '老张：瓦煲锅巴还脆着，一路直冲 CBD！',
    dropoffStation: 'drop_cbd',
    dropoffName: 'CBD 写字楼大堂',
    dropoffDistrict: 'cbd',
    pay: 16,
    maxTime: 85,
    fragility: 0.55,
    coolRate: 0.55,
    customerNote: '锅巴一定要脆！趁热送写字楼！',
    fiveStarReviews: [
      '揭盖那一瞬间香气炸裂！锅巴还是脆的！',
      '全层楼都在问我点的哪家，小哥太给力了！',
    ],
    fourStarReviews: [
      '酱汁撒了点在碗边，但腊肠超香！',
    ],
    lowStarReviews: [
      '稍微凉了些，微波炉叮一下照样干饭！',
    ],
  },
  {
    baseId: 'crayfish',
    dish: '蒜蓉小龙虾',
    icon: '🦞',
    trait: '深夜大单',
    pickupStation: 'shop_noodle',
    pickupName: '阿婆螺蛳粉',
    pickupDistrict: 'nightmarket',
    pickupBanter: '阿婆：两大斤蒜蓉小龙虾！午夜大单冲冲冲！',
    dropoffStation: 'drop_coast',
    dropoffName: '海边观景灯塔',
    dropoffDistrict: 'coast',
    pay: 25,
    rushPay: 28,
    rushSignature: true,
    maxTime: 95,
    fragility: 0.72,
    coolRate: 0.42,
    customerNote: '午夜爆单大单！海边露营聚会就等这盆小龙虾！',
    fiveStarReviews: [
      '整盆蒜蓉汤汁一滴不漏！海边聚会瞬间沸腾！',
      '深夜单王名不虚传，双倍打赏必须安排！',
    ],
    fourStarReviews: [
      '蒜香扑鼻！稍微洒了点汤但虾肉超弹！',
    ],
    lowStarReviews: [
      '海风一吹有点凉了，但宵夜小龙虾永远滴神！',
    ],
  },
  {
    baseId: 'cake',
    dish: '草莓生日蛋糕',
    icon: '🍰',
    trait: '超怕摔',
    pickupStation: 'shop_store',
    pickupName: '24H 便利店甜品柜',
    pickupDistrict: 'subway',
    pickupBanter: '甜品店员：奶油刚裱好，飞坡千万稳住！',
    dropoffStation: 'drop_coast',
    dropoffName: '海边观景灯塔',
    dropoffDistrict: 'coast',
    pay: 22,
    rushPay: 26,
    rushSignature: true,
    maxTime: 95,
    fragility: 1.8,
    coolRate: 0.08,
    customerNote: '海边庆生用！千万别颠坏草莓奶油！',
    fiveStarReviews: [
      '草莓一颗都没移位！你是装了陀螺仪吗？！',
      '在灯塔下吹着海风吃完美蛋糕，今晚最棒的惊喜！',
    ],
    fourStarReviews: [
      '边角奶油蹭了一点点，蜡烛一插完全看不出，谢谢小哥！',
    ],
    lowStarReviews: [
      '奶油变成了抽象派油画…但朋友笑得很开心哈哈！',
    ],
  },
  {
    baseId: 'meds',
    dish: '24H 退烧急单',
    icon: '💊',
    trait: '热销急单',
    pickupStation: 'shop_store',
    pickupName: '24H 便利店药柜',
    pickupDistrict: 'subway',
    pickupBanter: '药柜员：深夜退烧急单！到楼下按 F 跑上楼更快！',
    dropoffStation: 'drop_village',
    dropoffName: '城中村握手楼',
    dropoffDistrict: 'village',
    requireFoot: true,
    pay: 18,
    rushPay: 22,
    rushSignature: true,
    maxTime: 65,
    fragility: 0.25,
    coolRate: 0.04,
    customerNote: '发烧头晕下不了楼，请停好车按 F 步行上楼放门口！',
    fiveStarReviews: [
      '太及时了！深夜急单秒达，好人一生平安！',
      '小哥飞奔上楼的样子简直在发光，双倍打赏！',
    ],
    fourStarReviews: [
      '非常感谢小哥大晚上帮忙跑腿！',
    ],
    lowStarReviews: [
      '总算送到了，辛苦小哥爬握手楼楼梯！',
    ],
  },
];

const MAX_ACTIVE_ORDERS = 2;
const AVAILABLE_SLOTS = 2;
const SHIFT_GOAL = 6;
const RUSH_HOUR_THRESHOLD = 3;

export const NEAR_MISS_BONUS = 3;
export const RAMP_JUMP_BONUS = 5;
export const FOOT_CLIMB_BONUS = 4;

export function streakMultiplierFor(streak: number): number {
  if (streak >= 4) return 2.0;
  if (streak === 3) return 1.6;
  if (streak === 2) return 1.3;
  return 1.0;
}

export class DeliveryOrderEngine {
  orders: OrderItem[] = [];
  readonly stats: ShiftStats = {
    delivered: 0,
    goal: SHIFT_GOAL,
    money: 0,
    tips: 0,
    fiveStars: 0,
    streak: 0,
    bestStreak: 0,
    nearMisses: 0,
    rushHour: false,
    spills: 0,
    rampsJumped: 0,
    upgrades: { turbo: false, shockbox: false, radar: false },
  };
  shiftDoneTriggered = false;
  private seq = 1;
  private templateCursor = 0;
  private rushCursor = 0;
  private spillCooldown = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.orders = [];
    this.stats.delivered = 0;
    this.stats.goal = SHIFT_GOAL;
    this.stats.money = 0;
    this.stats.tips = 0;
    this.stats.fiveStars = 0;
    this.stats.streak = 0;
    this.stats.bestStreak = 0;
    this.stats.nearMisses = 0;
    this.stats.rushHour = false;
    this.stats.spills = 0;
    this.stats.rampsJumped = 0;
    this.stats.upgrades = { turbo: false, shockbox: false, radar: false };
    this.shiftDoneTriggered = false;
    this.seq = 1;
    this.templateCursor = 0;
    this.rushCursor = 0;
    this.spillCooldown = 0;

    // Instant zero-friction starter order (`深夜炭烤串` at shop_bbq right beside spawn!)
    const starter = this.instantiate(ORDER_TEMPLATES[0], 'to_pickup');
    this.orders.push(starter);
    this.templateCursor = 1;

    this.refillAvailable();
  }

  private instantiate(tpl: OrderTemplate, phase: OrderItem['phase']): OrderItem {
    const id = `${tpl.baseId}_${this.seq++}`;
    const pay = this.stats.rushHour && tpl.rushPay ? tpl.rushPay : tpl.pay;
    return {
      id,
      dish: tpl.dish,
      icon: tpl.icon,
      trait: tpl.trait,
      pickupStation: tpl.pickupStation,
      pickupName: tpl.pickupName,
      pickupDistrict: tpl.pickupDistrict,
      pickupBanter: tpl.pickupBanter,
      dropoffStation: tpl.dropoffStation,
      dropoffName: tpl.dropoffName,
      dropoffDistrict: tpl.dropoffDistrict,
      requireFoot: tpl.requireFoot,
      pay,
      maxTime: tpl.maxTime,
      timeLeft: tpl.maxTime,
      quality: 100,
      fragility: tpl.fragility,
      coolRate: tpl.coolRate,
      phase,
      customerNote: tpl.customerNote,
    };
  }

  private templateOf(order: OrderItem): OrderTemplate {
    const base = order.id.split('_')[0];
    return ORDER_TEMPLATES.find(t => t.baseId === base) ?? ORDER_TEMPLATES[0];
  }

  get activeOrders(): OrderItem[] {
    return this.orders.filter(o => o.phase === 'to_pickup' || o.phase === 'to_dropoff');
  }

  get availableOrders(): OrderItem[] {
    return this.orders.filter(o => o.phase === 'available');
  }

  get carriedOrders(): OrderItem[] {
    return this.orders.filter(o => o.phase === 'to_dropoff');
  }

  get currentStreakMultiplier(): number {
    return streakMultiplierFor(this.stats.streak);
  }

  canAcceptMore(): boolean {
    return this.activeOrders.length < MAX_ACTIVE_ORDERS;
  }

  /** Keep 2 fresh grabbable orders on phone; prioritize signature big orders during Midnight Rush Hour! */
  refillAvailable(): void {
    const liveDishes = new Set(
      this.orders.filter(o => o.phase !== 'done').map(o => o.dish),
    );
    const rushPool = ORDER_TEMPLATES.filter(t => t.rushSignature);
    let safety = 0;

    while (this.availableOrders.length < AVAILABLE_SLOTS && safety < ORDER_TEMPLATES.length * 3) {
      safety += 1;
      let tpl: OrderTemplate;
      if (this.stats.rushHour && rushPool.length > 0 && safety <= rushPool.length) {
        tpl = rushPool[this.rushCursor % rushPool.length];
        this.rushCursor += 1;
      } else {
        tpl = ORDER_TEMPLATES[this.templateCursor % ORDER_TEMPLATES.length];
        this.templateCursor += 1;
      }
      if (liveDishes.has(tpl.dish)) continue;
      liveDishes.add(tpl.dish);
      this.orders.push(this.instantiate(tpl, 'available'));
    }
  }

  /** Refresh available board with thrilling high-pay Midnight Rush-Hour signature orders! */
  private injectRushHourOrders(): void {
    this.orders = this.orders.filter(o => o.phase !== 'available');
    this.refillAvailable();
  }

  acceptOrder(id: string): OrderItem | null {
    if (!this.canAcceptMore()) return null;
    const order = this.orders.find(o => o.id === id && o.phase === 'available');
    if (!order) return null;
    order.phase = 'to_pickup';
    this.refillAvailable();
    return order;
  }

  tick(dt: number): void {
    if (this.spillCooldown > 0) this.spillCooldown = Math.max(0, this.spillCooldown - dt);
    for (const order of this.orders) {
      if (order.phase === 'to_pickup' || order.phase === 'to_dropoff') {
        order.timeLeft = Math.max(0, order.timeLeft - dt);
      }
      if (order.phase === 'to_dropoff' && order.coolRate > 0) {
        order.quality = Math.max(18, order.quality - order.coolRate * dt);
      }
    }
  }

  /** Apply bump/landing impact (`shockbox` eliminates ramp-jump spills & cuts normal bumps by 65%!). */
  applyImpact(severity: number, fromRampJump = false): SpillNotice | null {
    if (fromRampJump && this.stats.upgrades.shockbox) return null;
    if (this.spillCooldown > 0 || severity < 0.35) return null;
    const carried = this.carriedOrders;
    if (!carried.length) return null;

    const mitigation = this.stats.upgrades.shockbox ? 0.35 : 1.0;
    let worst: SpillNotice | null = null;

    for (const order of carried) {
      const dmg = severity * 14.5 * order.fragility * mitigation;
      if (dmg < 3.6) continue;
      order.quality = Math.max(10, order.quality - dmg);
      if (!worst || dmg > worst.damage) {
        const msg = order.trait === '超怕摔'
          ? `颠了一下！${order.dish}奶油晃歪了一角`
          : order.trait === '怕颠洒'
            ? `颠了一下！${order.dish}晃洒了一点点`
            : `颠簸了一下！${order.dish}在餐箱里弹了弹`;
        worst = { order, damage: dmg, message: msg };
      }
    }

    if (worst) {
      this.stats.spills += 1;
      this.spillCooldown = 1.6;
    }
    return worst;
  }

  pickupOrder(orderId: string): OrderItem | null {
    const order = this.orders.find(o => o.id === orderId && o.phase === 'to_pickup');
    if (!order) return null;
    order.phase = 'to_dropoff';
    return order;
  }

  /** Deliver a carried order, computing 5-star streak multiplier, rush-hour double tips & walk-up climb bonus! */
  deliverOrder(orderId: string, deliveredOnFoot = false): DeliveryOutcome | null {
    const order = this.orders.find(o => o.id === orderId && o.phase === 'to_dropoff');
    if (!order) return null;
    order.phase = 'done';

    const tpl = this.templateOf(order);
    const radarMult = this.stats.upgrades.radar ? 1.35 : 1.0;
    const rushTipMult = this.stats.rushHour ? 2.0 : 1.0;

    let stars: 3 | 4 | 5 = 3;
    let basePay = order.pay;
    let tip = 0;
    let reviewPool = tpl.lowStarReviews;

    if (order.timeLeft > 0 && order.quality >= 80) {
      stars = 5;
      this.stats.fiveStars += 1;
      this.stats.streak += 1;
      this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
      const streakMult = streakMultiplierFor(this.stats.streak);
      const rawTip = order.pay >= 22 ? 7 : order.pay >= 15 ? 5 : 4;
      tip = Math.round(rawTip * streakMult * radarMult * rushTipMult);
      reviewPool = tpl.fiveStarReviews;
    } else if (order.timeLeft > 0 && order.quality >= 50) {
      stars = 4;
      this.stats.streak = 0;
      tip = Math.round(2 * radarMult * rushTipMult);
      reviewPool = tpl.fourStarReviews;
    } else {
      stars = 3;
      this.stats.streak = 0;
      if (order.timeLeft <= 0) basePay = Math.max(8, Math.round(order.pay * 0.85));
      tip = 0;
      reviewPool = tpl.lowStarReviews;
    }

    const footBonus = order.requireFoot && deliveredOnFoot ? FOOT_CLIMB_BONUS : 0;
    const totalEarned = basePay + tip + footBonus;
    this.stats.delivered += 1;
    this.stats.money += totalEarned;
    this.stats.tips += tip + footBonus;

    const rushHourJustStarted = !this.stats.rushHour && this.stats.delivered >= RUSH_HOUR_THRESHOLD;
    if (rushHourJustStarted) {
      this.stats.rushHour = true;
    }

    const shiftJustCompleted = !this.shiftDoneTriggered && this.stats.delivered >= this.stats.goal;
    if (shiftJustCompleted) {
      this.shiftDoneTriggered = true;
    }

    this.orders = this.orders.filter(o => o.phase !== 'done');
    if (rushHourJustStarted) {
      this.injectRushHourOrders();
    } else {
      this.refillAvailable();
    }

    const reviewText = reviewPool[(this.stats.delivered + this.seq) % reviewPool.length];
    const starBadge = stars === 5 ? '★★★★★' : stars === 4 ? '★★★★☆' : '★★★☆☆';
    const streakNote = this.stats.streak >= 2 ? ` 🔥连送×${this.stats.streak}` : '';
    const footNote = footBonus > 0 ? ` 🏃爬楼+¥${footBonus}` : '';
    const tipNote = tip > 0 ? ` +¥${tip}打赏` : '';
    const review = `${starBadge}${streakNote}${tipNote}${footNote} · ${reviewText}`;

    return {
      order,
      stars,
      basePay,
      tip,
      footBonus,
      streakCount: this.stats.streak,
      streakMultiplier: streakMultiplierFor(this.stats.streak),
      totalEarned,
      review,
      rushHourJustStarted,
      shiftJustCompleted,
    };
  }

  /** Award arcade near-miss cash bonus (`⚡ 极限超车 +¥3`). */
  awardNearMiss(): number {
    this.stats.nearMisses += 1;
    this.stats.money += NEAR_MISS_BONUS;
    return NEAR_MISS_BONUS;
  }

  /** Award shortcut ramp stunt cash bonus (`🚀 捷径飞跃 +¥5`). */
  awardRampJump(): number {
    this.stats.rampsJumped += 1;
    this.stats.money += RAMP_JUMP_BONUS;
    return RAMP_JUMP_BONUS;
  }

  buyUpgrade(id: UpgradeId): UpgradeSpec | null {
    const spec = UPGRADES.find(u => u.id === id);
    if (!spec) return null;
    if (this.stats.upgrades[id]) return null;
    if (this.stats.money < spec.cost) return null;
    this.stats.money -= spec.cost;
    this.stats.upgrades[id] = true;
    return spec;
  }

  hasAffordableUpgrade(): boolean {
    return UPGRADES.some(u => !this.stats.upgrades[u.id] && this.stats.money >= u.cost);
  }

  /** Ignite Midnight Rush-Hour directly (for debug / QA verification). */
  forceTriggerRushHour(): void {
    if (!this.stats.rushHour) {
      this.stats.rushHour = true;
      this.injectRushHourOrders();
    }
  }

  /** Force-complete current shift cleanly for QA/debug hook. */
  forceCompleteShift(): void {
    if (this.stats.delivered < this.stats.goal) {
      const missing = this.stats.goal - this.stats.delivered;
      this.stats.delivered = this.stats.goal;
      this.stats.fiveStars = Math.max(this.stats.fiveStars, this.stats.goal - 1);
      this.stats.streak = Math.max(this.stats.streak, 3);
      this.stats.bestStreak = Math.max(this.stats.bestStreak, 3);
      this.stats.nearMisses = Math.max(this.stats.nearMisses, 2);
      this.stats.rampsJumped = Math.max(this.stats.rampsJumped, 1);
      this.stats.rushHour = true;
      this.stats.money += missing * 22;
      this.stats.tips += missing * 7;
    }
    this.shiftDoneTriggered = true;
  }

  /** Dynamic fun Chinese rider title for the Night-King Settlement Card! */
  riderTitle(): string {
    const s = this.stats;
    if (s.fiveStars >= 6 && s.spills === 0) return '传说 · 零泼洒深夜单王';
    if (s.bestStreak >= 4) return '连送之神 · 午夜传奇骑手';
    if (s.fiveStars >= 5) return '五星满贯 · 霓虹袋鼠侠';
    if (s.nearMisses >= 4) return '秋名山电驴 · 极速漂移王';
    if (s.rampsJumped >= 3) return '飞坡特技 · 城际闪电骑手';
    if (s.spills >= 3) return '狂野漂移 · 摇匀大师';
    if (s.money >= 110) return '金牌创收 · 午夜财神骑手';
    return '准点守护 · 深夜暖心骑手';
  }
}
