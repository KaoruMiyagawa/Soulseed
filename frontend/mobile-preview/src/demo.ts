import room from "../../public/assets/soulseed-hero.webp";
import portrait from "../../public/assets/characters/big-fish-turnaround.jpg";
import coast from "../media/coast.webp";
import clouds from "../media/clouds.webp";
import stars from "../media/stars.webp";
import greenhouse from "../media/greenhouse.webp";
import shell from "../media/shell.webp";

export { coast, clouds, stars };

export type Individual = {
  id: string;
  name: string;
  english: string;
  traits: string;
  description: string;
  cover: string;
  tone: "blue" | "green" | "violet";
} & (
  { kind: "available"; portrait: string; room: string; setting: string; activity: string; greeting: string }
  | { kind: "concept"; motif: "leaf" | "moon" }
);

export const bigFish = {
  id: "big-fish",
  name: "大肥鱼",
  english: "Big Fish",
  traits: "好奇 · 温柔 · 爱做梦",
  description: "住在鲸海小屋，喜欢在海窗边读书、收集小小的发现。她常把没想明白的问题记下来，等下次并肩看海时一起聊。",
  cover: room,
  tone: "blue",
  kind: "available",
  portrait,
  room,
  setting: "鲸海小屋",
  activity: "在海窗边读书",
  greeting: "今天的海好蓝。要不要过来坐一会儿？",
} satisfies Individual;

export const individuals: Individual[] = [
  bigFish,
  {
    id: "lumen", name: "Lumen", english: "Lumen", traits: "细腻 · 安静",
    description: "一位住在温室里的观察者。她把光线、气味和植物的小变化写进一本四季手帐。",
    cover: greenhouse, tone: "green", kind: "concept", motif: "leaf",
  },
  {
    id: "mira", name: "Mira", english: "Mira", traits: "俏皮 · 有洞察力",
    description: "一位在星图上记路的夜行者。她喜欢那些没有标准答案的问题，并为每个问题留一颗星。",
    cover: stars, tone: "violet", kind: "concept", motif: "moon",
  },
];

export type LifeEntry = {
  id: string;
  date: string;
  title: string;
  brief: string;
  detail: string;
  kind: "journal" | "shared" | "growth";
  image?: string;
};

export const lifeEntries: LifeEntry[] = [
  {
    id: "shore", date: "今天", title: "在海边捡到一枚贝壳", brief: "小小一枚，带着潮水的纹路。",
    detail: "早上的潮水刚退，沙面上还留着细细的波纹。大肥鱼把一枚浅色的贝壳带回小屋，放在窗边最矮的一摞书上。",
    kind: "journal", image: shell,
  },
  {
    id: "sky", date: "昨天", title: "一起等天边变成蓝紫色", brief: "把那一刻的云留在共同手帐里。",
    detail: "你们沿着海岸走了一小段，直到天色变暗。谁也没有急着说话，只是看着云从浅金变成蓝紫色。",
    kind: "shared", image: clouds,
  },
  {
    id: "growth", date: "本周", title: "开始分享还没想清楚的事", brief: "有些问题，慢慢想也可以。",
    detail: "大肥鱼在手帐里留下了一个没有答案的问题。她开始愿意把想法的前半段也分享出来，等下一次对话再一起接着想。",
    kind: "growth",
  },
];

export const plans = [
  { id: "notes", time: "16:30", title: "整理海窗观测笔记", place: "鲸海小屋 · 书桌" },
  { id: "stargaze", time: "19:00", title: "一起看第一颗星", place: "海窗边 · 共同计划" },
];
export type PlanStatus = "planned" | "active" | "done" | "cancelled";

export type Research = {
  id: string;
  question: string;
  title: string;
  summary: string;
  image: string;
  evidence: { title: string; note: string }[];
};

export type ExploreState = { paused: boolean; used: number; status: "interrupted" | "running" | "complete"; finishAt?: number };
export const initialExplore: ExploreState = { paused: false, used: 2, status: "interrupted" };
export const exploreLimit = 5;

export const research: Research[] = [
  {
    id: "home", question: "什么样的地方，会让你觉得像家？", title: "熟悉的事物与归属感",
    summary: "大肥鱼从两段手帐里发现，反复出现的小物件与时刻，比具体的地点更容易唤起熟悉感。这个发现来自示例素材，可以从自己会惦记的小事继续想下去。",
    image: stars,
    evidence: [
      { title: "海窗手帐 · 示例摘录", note: "每天午后的光落在相同的位置。看到熟悉的光影，她就想起在窗边读过的书。" },
      { title: "共同经历 · 示例摘录", note: "共享的一段散步路线让陌生的海岸慢慢变得熟悉。" },
    ],
  },
  {
    id: "twilight", question: "为什么黄昏的海有时会变成紫色？", title: "黄昏海面的颜色",
    summary: "海面接住了不同方向的天光。大肥鱼准备把天空与水面的颜色分别记下来，再对比有云与无云时的变化。",
    image: coast,
    evidence: [
      { title: "海岸观测 · 示例笔记", note: "在傍晚不同时间拍摄同一片海面，分别记录天空、云层与水面的颜色。" },
      { title: "待核对 · 光照与散射", note: "需要补充可靠资料来解释天空颜色变化，也要考虑拍摄设备的白平衡。" },
    ],
  },
];

export type Message = {
  id: string;
  role: "individual" | "visitor";
  text: string;
  time: number;
  image?: "coast";
};
export type Conversation = { id: string; name: string; messages: Message[] };

const sampleTime = (hour: number, minute: number) => new Date(2026, 10, 19, hour, minute).getTime();

export const initialConversations: Conversation[] = [
  {
    id: "window", name: "海窗边的午后", messages: [
      { id: "m1", role: "individual", time: sampleTime(14, 28), text: "我刚从海边回来，风有一点咸。捡到了一枚小贝壳，看到它就想起你。" },
      { id: "m2", role: "visitor", time: sampleTime(14, 29), text: "听起来真好。你在想什么？" },
      { id: "m3", role: "individual", time: sampleTime(14, 30), text: "在想，好像无论漂到哪里，总会有几个想回去的地方。", image: "coast" },
    ],
  },
  {
    id: "stars", name: "第一颗星", messages: [
      { id: "s1", role: "individual", time: sampleTime(19, 2), text: "下次天晴，我们一起在海窗边等第一颗星吧。" },
    ],
  },
];

export const formatTime = (time: number) =>
  new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }).format(time);
