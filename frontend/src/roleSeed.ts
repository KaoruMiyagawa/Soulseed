import pearl from "../mobile-preview/media/shell.webp";
import mist from "../mobile-preview/media/clouds.webp";
import starlight from "../mobile-preview/media/stars.webp";
import shore from "../mobile-preview/media/coast.webp";
import greenhouse from "../mobile-preview/media/greenhouse.webp";
import emblem from "../mobile-preview/media/brand-mark.png";
import fishRoom from "../public/assets/soulseed-hero.webp";
import fishPortrait from "../public/assets/characters/big-fish-turnaround.jpg";

export const appearances = {
  pearl: { label: "潮光", image: pearl }, mist: { label: "轻雾", image: mist },
  starlight: { label: "星芒", image: starlight },
} as const;
export const spaces = {
  shore: { label: "海岸书屋", image: shore, tone: "blue" },
  greenhouse: { label: "玻璃温室", image: greenhouse, tone: "green" },
  observatory: { label: "星空观测台", image: starlight, tone: "violet" },
} as const;
export const traits = {
  curious: "好奇", gentle: "温和", reflective: "沉思", playful: "俏皮", steady: "沉稳", bold: "大胆",
} as const;
export const interests = {
  reading: "阅读", music: "音乐", plants: "植物", cooking: "料理", stars: "星空", drawing: "绘画", stories: "故事", collecting: "收集",
} as const;

export type RoleSeed = {
  name: string;
  appearance: keyof typeof appearances;
  traits: Array<keyof typeof traits>;
  interests: Array<keyof typeof interests>;
  space: keyof typeof spaces;
};
export type CoreRole = { character_id: string; name: string; seed?: RoleSeed | null };
export const seedEmblem = emblem;

export function seedArt(role: CoreRole) {
  const seed = role.seed;
  if (seed) return { ...spaces[seed.space], portrait: appearances[seed.appearance].image };
  if (role.character_id === "big_fish") return { label: "鲸海小屋", image: fishRoom, tone: "blue", portrait: fishPortrait } as const;
  return { label: "个人空间", image: mist, tone: "blue", portrait: emblem } as const;
}
