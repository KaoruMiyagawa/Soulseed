import { bigFish, clouds, coast } from "./demo";
import { type MomentRecord } from "./realMoments";

type MomentCardFields = {
  id: string;
  title: string;
  context: string;
  brief: string;
};

export type Moment = MomentCardFields & ({
  image: string;
  paragraphs: readonly string[];
  note: string;
  record?: never;
} | {
  record: MomentRecord;
  image?: never;
});

// These are editorial preview stories. They are separate from generated events and existing life records.
export const sampleMoments: Readonly<Record<string, readonly Moment[]>> = {
  [bigFish.id]: [
    {
      id: "big-fish:window", title: "海窗边的午后", context: "鲸海小屋 · 午后",
      brief: "日光在书页上停了一会儿。",
      image: bigFish.room,
      paragraphs: [
        "翻到下一页时，窗框的影子已经碰到了书角。海风钻过半开的窗，把桌上的纸片吹得转了一个方向。",
        "大肥鱼没有急着把书合上。她把纸片夹进刚读到的位置，在上面写了一行字：下一次起风时，从这里继续。",
      ],
      note: "给一段不紧不慢的时间，留一个书签。",
    },
    {
      id: "big-fish:tide", title: "傍晚的潮线", context: "海岸 · 傍晚",
      brief: "同一片海，在天黑前换了好几种颜色。",
      image: coast,
      paragraphs: [
        "最后一点日光落到海面，大肥鱼顺着潮线往前走。每来一道浪，沙上的脚印就浅了一些。",
        "她想试着把海的颜色记下来。写到第三种蓝时，她在旁边空了一小格，等下一次傍晚再来看看。",
      ],
      note: "有些答案，值得在同一个地方多等一会儿。",
    },
    {
      id: "big-fish:clouds", title: "留给明天的一朵云", context: "海窗边 · 入夜前",
      brief: "她给一朵跑得很慢的云留了一个名字。",
      image: clouds,
      paragraphs: [
        "有一朵云很像摊开的信纸。大肥鱼从窗边看着它慢慢往东走，直到再也看不清它原来的形状。",
        "她没有画下云的轮廓，只记了它离开时的颜色。明天如果遇见相似的一朵，就把这页翻出来。",
      ],
      note: "有些小事只出现一会儿，也值得记下来。",
    },
  ],
};
