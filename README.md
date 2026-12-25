# Neon Little Planets Lab（3D 小星球实验归档）

> **实验时间**：2026-12-25（11:50 – 15:45 CST / +08）  
> **在线体验地址**：`https://neon-little-planets-lab.pages.dev/`  
> **发起人**：MakerJackie（[@makerjackie](https://github.com/makerjackie)）  
> **执行模型与方式**：Gemini Neon（XHigh）+ Antigravity CLI 多 Agent Swarm 协作实验

---

## 这是什么项目？

这是一次在 **2026 年 12 月 25 日** 进行的集中式 AI 3D 小星球游戏能力评测与创作实验。  
起因是 Jackie 提出一个非常直接的问题：**「Gemini Neon 做 3D 球面小星球效果到底行不行？」**，并要求基于团队既有的球面 Three.js 引擎（参考《潮汕小星球》与《Messenger》复刻版），连续尝试制作三个主题完全不同的 3D 可玩小星球与一支宣传片：

1. **《给大人的小星球 · 等风港》**（`/harbor/` · [planets/waiting-harbor](planets/waiting-harbor)）
   - 蓝调暮色港湾治愈主题：提灯呼风导引、唤醒停摆钟楼、打开灯塔光束、松开三道缆绳扬帆出港、山顶折纸滑翔翼、岸边放发光纸船、橘猫「潮汐」跟随与自定义寄语船票明信片。
   - 配套低清版 16 组卡拍快剪实机宣传片：[media/waiting-harbor-trailer-low.mp4](media/waiting-harbor-trailer-low.mp4)（480p / 33.8s / 3.8 MB）。
2. **《小墨 · 水墨屋顶猫星球》**（`/xiaomo/` · [planets/xiaomo-ink-planet](planets/xiaomo-ink-planet)）
   - 基于「泼墨猫小墨」IP 定妆照的纯东方水墨 3D 屋顶星球：360° 宋明黛瓦马头墙院落、巨型竹节毛笔长桥、踩瓦留梅花墨脚印、四只官方水墨猫（白宣/青黛/朱砂/焦墨）独立小任务与五猫观月宣纸长卷。
3. **《深夜外卖模拟小星球 · 袋鼠快送》**（`/delivery/` · [planets/delivery-planet](planets/delivery-planet)）
   - 深夜中式微缩城市骑行送单模拟：77 栋连排建筑与 37 块发光中式霓虹灯箱、流动城市车流与极限超车、黄衣袋鼠耳电瓶车骑行 + `F` 侧撑泊车步行爬楼、8 款夜宵防洒温控模拟、午夜爆单高峰与真实中文语音派单播报。

| 等风港 | 小墨 · 水墨屋顶猫星球 | 深夜外卖模拟小星球 |
| :---: | :---: | :---: |
| ![等风港](media/thumbs/harbor.jpg) | ![小墨水墨屋顶猫星球](media/thumbs/xiaomo.jpg) | ![深夜外卖模拟小星球](media/thumbs/delivery.jpg) |

---

## 实验结论与坦诚复盘

本次实验从立项、概念图生成、音频与语音制作、v1 初版开发到 v2 按 Messenger/潮汕标杆重做，全程历时约 4 小时，最终 **公开归档并结束本轮尝试**。核心结论如下：

- **做得不错的部分**：
  - 球面物理、碰撞、WebGL2 MRT 描边、多角色跟随、音频工作流（Seed Audio 1.0 + Seed TTS 3.0）与自动化 WebGL 验证链路可以快速跑通，三颗星球均保持 55–60 FPS 且无运行报错。
  - 纯代码在结构化玩法系统（接单模拟、连送倍率、四猫小任务、明信片/长卷导出）上迭代很快。
- **明显未达到标杆（Messenger / 潮汕小星球）的短板**：
  - **纯代码程序化拼装几何的天花板**：缺少 Blender / Hunyuan3D 级别的有机精雕资产、烘焙材质与手绘贴图图集，近景建筑、人物/猫咪体块与街头道具依然有明显的「代码拼块感」，视觉完成度距离真正精品独立游戏仍有明显落差。
  - **AI 宣传片导演与审美上限**：即便引入节拍检测与 16 组卡拍快剪，镜头张力、运动美学与情绪吸引力依然远不及专业人工/精致剪辑片。
  - **多目标并发分散精力**：一轮同时铺开三颗星球导致 v1 质量仓促失控；即便 v2 做了密度翻倍与系统重写，整体观感仍未达到 Jackie 认可的发布水准。

完整的时间线与对话纪要见：[docs/conversation-log.md](docs/conversation-log.md)。

---

## 仓库结构

```text
neon-little-planets-lab/
├── README.md                              # 实验说明、在线链接与诚实复盘
├── docs/conversation-log.md               # 2026-12-25 全程时间线与对话记录
├── media/
│   ├── waiting-harbor-trailer-low.mp4     # 《等风港》低清版实机宣传片（480p, 3.8 MB）
│   └── thumbs/                            # 三颗星球展示缩略图
├── portal/index.html                      # 统一线上入口页与视频影院
├── planets/
│   ├── waiting-harbor/                    # 星球 1：等风港源码与音频
│   ├── xiaomo-ink-planet/                 # 星球 2：小墨水墨屋顶猫星球源码与音频
│   └── delivery-planet/                   # 星球 3：深夜外卖模拟小星球源码与音频
└── scripts/build-site.sh                  # 一键合并构建全部静态站点到 site-dist/
```

## 本地复现构建

```bash
bash scripts/build-site.sh
# 构建产物输出在 site-dist/（包含 /、/harbor/、/xiaomo/、/delivery/ 与 /media/）
```

## 音频模型透明记录

- **背景音乐、环境音与材质音效**：全部由火山引擎 **Seed Audio 1.0** 生成（因当前账号未开通独立 AI 音乐 v5.0 `GenBGMForTime`，故纯器乐循环配乐均透明采用 Seed Audio 1.0）。
- **中文旁白与外卖派单语音**：由 **Seed TTS 3.0（流畅女声）** 生成。
- **概念参考图**：《等风港》与《深夜外卖》由 Nano Banana 生成，《小墨水墨猫星球》结合官方定妆照通过即梦 Seedream 5.5 生成。
