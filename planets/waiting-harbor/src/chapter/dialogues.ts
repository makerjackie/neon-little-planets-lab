import type { FableFact, InteractId, NpcId } from './data';
import type { Gesture, StoryState } from '../contracts';

export interface ResidentProfile {
  id: NpcId;
  name: string;
  role: string;
  talkPrompt: string;
}

export const RESIDENT_PROFILES: Record<NpcId, ResidentProfile> = {
  keeper: { id: 'keeper', name: '老陈', role: '泊位老港长', talkPrompt: '与老港长交谈' },
  clockmaker: { id: 'clockmaker', name: '阿晴', role: '钟楼校准师', talkPrompt: '与校准师阿晴交谈' },
  lightkeeper: { id: 'lightkeeper', name: '渡灯人', role: '岬角守塔人', talkPrompt: '与守塔人交谈' },
  passenger: { id: 'passenger', name: '小满', role: '候船旅人', talkPrompt: '与候船旅人交谈' },
  boatwright: { id: 'boatwright', name: '梁叔', role: '老造船匠', talkPrompt: '与老造船匠交谈' },
  cat: { id: 'cat', name: '潮汐', role: '港湾橘猫', talkPrompt: '摸摸港湾橘猫' },
};

export interface DialogueScript {
  speaker: string;
  role: string;
  lines: string[];
  gesture?: Gesture;
}

function untiedRopeCount(facts: Record<FableFact, boolean>): number {
  return (facts.rope_1_untied ? 1 : 0) + (facts.rope_2_untied ? 1 : 0) + (facts.rope_3_untied ? 1 : 0);
}

/** Dynamic non-preachy adult-fable dialogues for all 6 harbor residents. */
export function getResidentDialogue(id: NpcId, state: StoryState): DialogueScript {
  const profile = RESIDENT_PROFILES[id];
  const f = state.facts;
  const ropes = untiedRopeCount(f);
  const visited = state.talked[id] ?? 0;

  if (f.boat_sailed) {
    switch (id) {
      case 'keeper':
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'nod',
          lines: [
            '帆影淡出港湾的时候，我才发现怀表早就不用再往回拨了。',
            '原以为把日期空着，就能多留住一点把握；其实风从不看船票上的字。',
            '这会儿海面真宽。有空去星花坡的长椅坐坐吧，那儿看环月最清楚。',
          ],
        };
      case 'clockmaker':
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'wave',
          lines: f.clock_freed
            ? [
                '刚才帆船转过岬角那一下，钟楼正好敲了一声半点。',
                '听久了才明白，齿轮不怕走歪，它只怕一直被按着不动。',
              ]
            : [
                '帆船自己走了，我的手居然还扶在制动杆旁边。',
                '……看来就算少校准这五分钟，海面也不会乱掉。',
              ],
        };
      case 'lightkeeper':
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'nod',
          lines: f.beacon_opened
            ? [
                '光柱一路送它出了外湾，浪花在远处亮了一小片。',
                '以前总嫌海太黑，不敢把百叶推开；真照出去了，反倒踏实。',
              ]
            : [
                '它没等灯塔全亮就开出去了。',
                '也是，心里有了方向的时候，连星光都够照路。',
              ],
        };
      case 'passenger':
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'wave',
          lines: [
            '船走的时候，我手里的船票突然不那么沉了。',
            '没有写日期也没关系——它本来就不是催人上船的凭证，只是提醒我，海一直都在。',
            '下一阵风来之前，我想再把老街的台阶慢慢走一遍。',
          ],
        };
      case 'boatwright':
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'nod',
          lines: [
            '看见没？主帆一吃上风，船身连一点犹豫都没有。',
            '修船的人最怕空泊位，可今晚看着这片空水，心里居然松快得很。',
          ],
        };
      case 'cat':
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'cheer',
          lines: [
            '「喵——」潮汐踩着温热的石沿转了一圈，尾巴高高翘起，指向远处发亮的海面。',
            '晚风穿过它的胡须，港湾里第一次没有绳索咯吱作响的声音。',
          ],
        };
    }
  }

  switch (id) {
    case 'keeper': {
      if (ropes > 0) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'talk',
          lines: [
            ropes === 1
              ? '刚才听见木桩那儿啪嗒一声——是你松开了一根缆绳？'
              : '已经有两根缆绳落水了，小船的船头正自己往湾口偏呢。',
            '我这只怀表快晃得拿不稳了……若三根缆绳都解开，它可真要趁这阵风出门了。',
          ],
        };
      }
      if (f.clock_freed && f.beacon_opened) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'nod',
          lines: [
            '山顶的钟走起来了，岬角的灯也推开了。',
            '说来好笑，我每天都在售票亭边数“还差半格风”，这会儿倒找不到借口了。',
            '栈桥沿边还系着三根缆绳。去看看梁叔修好的船吧。',
          ],
        };
      }
      if (visited === 0) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'talk',
          lines: [
            '晚上好，远道而来的提灯人。欢迎落脚等风港。',
            '这儿不大，走一圈不过半支烟的工夫。大家都在等一阵“刚刚好”的晚风。',
            f.clock_freed
              ? '山顶的钟刚才居然走了，可岬角的灯塔还合着百叶，栈桥的船也拴得死紧。'
              : '你看我这怀表——山顶天文钟停在起航前五分钟，我的表也就跟着慢半拍。',
          ],
        };
      }
      return {
        speaker: profile.name,
        role: profile.role,
        gesture: 'talk',
        lines: [
          !f.clock_freed
            ? '阿晴在山顶天文钟楼忙着“再校准五分钟”，顺着老街石阶就能上去。'
            : !f.beacon_opened
              ? '钟声传下来了，西边岬角灯塔的百叶还闭着呢，渡灯人大概又在发呆。'
              : '风声听起来已经挺像回事了，只差栈桥上那三根系得太紧的缆绳。',
        ],
      };
    }

    case 'clockmaker': {
      if (f.clock_freed) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'wave',
          lines: [
            '听见那声咔哒了吗？风标转起来的时候，连山顶的星光都活泛了。',
            '原来最费神的不是走下去，是一直用力把秒针按在原地。',
            f.beacon_opened
              ? '下面栈桥的帆船晃得挺厉害，好像也在等谁去松开缆绳。'
              : '顺着西边山道下去就是岬角灯塔，帮我瞧瞧渡灯人把百叶推开了没有。',
          ],
        };
      }
      if (visited === 0) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'work',
          lines: [
            '别急，别急……我再把分针往回拨五分钟。',
            '港里人总说还没收拾妥当，我就把钟楼底下的黄铜制动杆锁住了——停在这儿，谁都不会错过船期。',
            '……可它停了太久，连风标都懒得转了。你要是觉得够久了，门口那根制动杆并没有上锁。',
          ],
        };
      }
      return {
        speaker: profile.name,
        role: profile.role,
        gesture: 'talk',
        lines: [
          '黄铜制动杆就在钟楼门前。',
          '我手心出汗，总不敢自己去掰它……要是你替我松开，我就不拦着它走了。',
        ],
      };
    }

    case 'lightkeeper': {
      if (f.beacon_opened) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'nod',
          lines: [
            '百叶敞开以后，光柱扫过去，我才看见湾口外头其实并不吓人。',
            '黑夜把海放大了十倍，照亮一小段路，人就不再怕那么远的地方。',
            f.clock_freed
              ? '栈桥那边灯影正暖，回港湾看看那艘船吧。'
              : '山顶天文钟好像还安静着，有空上去听听风标的声音。',
          ],
        };
      }
      if (visited === 0) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'talk',
          lines: [
            '嘘——海雾刚退。我把灯室的百叶只留了半条缝。',
            '光要是照得太远，就会清清楚楚看见前面没有第二座岸，光想想就让人心里发空。',
            '不过灯闸摇柄就在台阶边上。如果你不介意看清那片海，就替我把它摇开吧。',
          ],
        };
      }
      return {
        speaker: profile.name,
        role: profile.role,
        gesture: 'talk',
        lines: [
          '灯塔台阶旁的黄铜灯闸还在那儿。',
          '也许光本来就不是为了照见对岸，只是为了告诉行船的人，身后有人亮着灯。',
        ],
      };
    }

    case 'passenger': {
      if (ropes > 0) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'talk',
          lines: [
            '我在台阶上看见船帆轻轻动了！',
            '手里这张没写日期的船票攥得有点皱……奇怪，心跳变快了，反而没那么慌了。',
          ],
        };
      }
      if (f.clock_freed || f.beacon_opened) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'nod',
          lines: [
            '老街的灯影好像比刚才暖了一点。',
            '大家都在说等风，可我刚才低头看水面，浪纹早就往外湾流了。',
            '也许我们等的不是风，只是有人先替港湾解开第一个结。',
          ],
        };
      }
      return {
        speaker: profile.name,
        role: profile.role,
        gesture: 'talk',
        lines: [
          '我的行李早就装好了，船票也买好了——只是港长说，日期等风来了再盖。',
          '站在这条灯火老街上看港湾挺舒服的：既像随时要出发，又不用真的告别。',
          '你会觉得，在这里多等一个晚上，也没什么不好吗？',
        ],
      };
    }

    case 'boatwright': {
      if (ropes === 1) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'talk',
          lines: [
            '嘿，松了一根。船身吃水一下子轻了半寸。',
            '栈桥沿线还有两根活结——拉了三个季节，其实一抽就开。',
          ],
        };
      }
      if (ropes === 2) {
        return {
          speaker: profile.name,
          role: profile.role,
          gesture: 'nod',
          lines: [
            '只剩最后一根缆绳拉着它了。',
            '别担心船板，我用桐油刷了三遍。松开最后一道结，晚风自己会接住它。',
          ],
        };
      }
      return {
        speaker: profile.name,
        role: profile.role,
        gesture: 'work',
        lines: [
          '船壳早修好了，龙骨稳得很，连白帆都补成了新的。',
          '就是不知怎么的，每天收工前总忍不住把三根缆绳再缠紧一圈——绳子松了，它就真留不住了。',
          '三个系缆桩就在木栈桥水边，打的都是活结。',
        ],
      };
    }

    case 'cat': {
      return {
        speaker: profile.name,
        role: profile.role,
        gesture: 'cheer',
        lines:
          visited === 0
            ? [
                '「喵呜～」橘猫潮汐把下巴轻轻抵在你的靴面上，喉咙里滚出平稳的呼噜声。',
                '它轻快地原地蹦了一下，翘起尾巴决定跟着你的提灯一起去吹晚风。',
              ]
            : [
                '潮汐慢吞吞地蹭了蹭你的脚踝，金色瞳孔里映着你手里那盏暖黄的黄铜提灯。',
                '「呼噜呼噜……」它轻快地甩着尾巴，陪在你身旁。',
              ],
      };
    }
  }
}

/** Short atmospheric murmurs displayed in floating ambient bubbles without interrupting movement. */
export function getAmbientLine(id: NpcId, state: StoryState, tick: number): string {
  const f = state.facts;
  const ropes = untiedRopeCount(f);
  const pick = (list: readonly string[]) => list[Math.abs(tick) % list.length];

  if (f.boat_sailed) {
    switch (id) {
      case 'keeper': return pick(['没盖日期的票，反而最准时。', '今晚的海风真敞亮。']);
      case 'clockmaker': return pick(['听见了吗，它自己走起来了。', '风标转得正好。']);
      case 'lightkeeper': return pick(['光铺出去以后，海面也没那么冷了。', '一路顺风啊。']);
      case 'passenger': return pick(['原来风早就到了。', '行李突然轻了好多。']);
      case 'boatwright': return pick(['船吃上风的样子，真好看。', '空泊位也挺顺眼。']);
      case 'cat': return pick(['喵～', '呼噜……']);
    }
  }

  switch (id) {
    case 'keeper':
      if (ropes > 0) return pick(['缆绳松了……船在轻轻晃。', '怀表走得比刚才快了一点。']);
      if (f.clock_freed) return pick(['山顶的钟居然响了……', '只差港湾里那几根缆绳了。']);
      return pick(['风还差半格……', '再等五分钟，船票不急着盖章。']);
    case 'clockmaker':
      return f.clock_freed
        ? pick(['咔哒、咔哒……真好听。', '它终于自己向前走了。'])
        : pick(['再校准五分钟，总不会错。', '停在起航前，最稳妥。']);
    case 'lightkeeper':
      return f.beacon_opened
        ? pick(['这束光，照得比想象中还暖。', '远处浪花亮起来了。'])
        : pick(['百叶合着，心里踏实些。', '海太远了……']);
    case 'passenger':
      return ropes > 0
        ? pick(['帆好像鼓起来了……', '风是不是真的来了？'])
        : pick(['船票还没写日期，应该不急吧。', '大家都在等，我也再等一会儿。']);
    case 'boatwright':
      return ropes > 0
        ? pick(['这结拉了三季，倒松得干脆。', '帆布已经兜住风了。'])
        : pick(['三道活结，拉紧点才安心。', '船板早修好了，只差松手。']);
    case 'cat':
      return pick(['喵～', '呼噜呼噜……', '（伸了个长长的懒腰）']);
  }
}

/** Cheerful short living-world reaction when the traveler rings the brass lantern (`R`). */
export function getWindCallReaction(id: NpcId, state: StoryState, seq: number): { text: string; gesture: Gesture } {
  const f = state.facts;
  const pick = <T,>(items: readonly T[]): T => items[Math.abs(seq) % items.length];

  switch (id) {
    case 'keeper':
      return {
        text: f.boat_sailed
          ? pick(['哟，今晚的风真顺！', '听见风铃响啦！'])
          : pick(['哟，起风了！', '听见风铃响啦！', '去高处看看吧！']),
        gesture: 'wave',
      };
    case 'clockmaker':
      return {
        text: f.clock_freed
          ? pick(['听见风铃响啦！', '风标都在应和呢！'])
          : pick(['去高处看看吧！', '哟，起风了！']),
        gesture: 'wave',
      };
    case 'lightkeeper':
      return {
        text: f.beacon_opened
          ? pick(['海风往远方吹呢！', '听见风铃响啦！'])
          : pick(['哟，起风了！', '去高处看看吧！']),
        gesture: 'nod',
      };
    case 'passenger':
      return {
        text: pick(['哟，起风了！', '听见风铃响啦！', '提灯的声儿真暖！']),
        gesture: 'wave',
      };
    case 'boatwright':
      return {
        text: pick(['哟，起风了！', '好风，帆布都在响！', '去高处看看吧！']),
        gesture: 'nod',
      };
    case 'cat':
      return {
        text: pick(['喵呜～', '喵～']),
        gesture: 'cheer',
      };
  }
}

/** Immediate live bubble reaction from harbor master 老陈 as each mooring rope is untied (1, 2, 3). */
export function getRopeKeeperReaction(untiedCount: number): { text: string; gesture: Gesture } {
  if (untiedCount <= 1) return { text: '慢点慢点，风才刚起呢……', gesture: 'shrug' };
  if (untiedCount === 2) return { text: '……你真要把它们都松开？', gesture: 'talk' };
  return { text: '原来，松手之后船才会往前走啊。', gesture: 'nod' };
}

export function getInteractLabel(id: InteractId, state: StoryState): string | null {
  const f = state.facts;
  switch (id) {
    case 'clock_brake':
      return f.clock_freed ? null : '松开天文钟制动杆';
    case 'lighthouse_shutter':
      return f.beacon_opened ? null : '摇开灯塔百叶闸';
    case 'rope_1':
      return f.rope_1_untied || f.boat_sailed ? null : '松开北端缆绳';
    case 'rope_2':
      return f.rope_2_untied || f.boat_sailed ? null : '松开中段缆绳';
    case 'rope_3':
      return f.rope_3_untied || f.boat_sailed ? null : '松开南端缆绳';
    case 'bench_wait':
      return '坐在观海长椅';
  }
}
