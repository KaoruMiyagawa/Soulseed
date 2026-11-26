type Title = {
  node: HTMLElement;
  rect: DOMRect;
  text: string;
  font: string;
  fontSize: number;
  color: string;
  spacing: string;
};

export type Surface = {
  node: HTMLElement;
  rect: DOMRect;
  radius: string;
  src?: string;
  art?: HTMLElement;
  position: string;
  title?: Title;
};

export function measureSurface(root: HTMLElement | null | undefined): Surface | undefined {
  const node = root?.querySelector<HTMLElement>("[data-morph-image]");
  const image = node?.querySelector("img");
  const placeholder = node?.querySelector<HTMLElement>("[data-morph-art]");
  if (!node || (!image && !placeholder)) return;
  const rect = node.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const titleNode = root?.querySelector<HTMLElement>("[data-morph-title]");
  const titleStyle = titleNode && getComputedStyle(titleNode);
  return {
    node, rect, radius: getComputedStyle(node).borderTopLeftRadius,
    src: image?.currentSrc || image?.src,
    art: placeholder?.cloneNode(true) as HTMLElement | undefined,
    position: image ? getComputedStyle(image).objectPosition : "center",
    title: titleNode && titleStyle ? {
      node: titleNode, rect: titleNode.getBoundingClientRect(), text: titleNode.textContent ?? "",
      font: titleStyle.font || `${titleStyle.fontWeight} ${titleStyle.fontSize}/${titleStyle.lineHeight} ${titleStyle.fontFamily}`,
      fontSize: Number.parseFloat(titleStyle.fontSize),
      color: titleStyle.color, spacing: titleStyle.letterSpacing,
    } : undefined,
  };
}

export function motionAllowed(reduceMotion: boolean) {
  return !reduceMotion && !matchMedia("(prefers-reduced-motion: reduce)").matches
    && typeof Element.prototype.animate === "function";
}

const geometry = ({ rect, radius }: Surface) => ({
  left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`,
  height: `${rect.height}px`, borderRadius: radius,
});
const timing = { duration: 455, easing: "cubic-bezier(.22,.72,.24,1)", fill: "both" } as const;

export function revealLibrary(screen: HTMLElement) {
  const page = screen.querySelector<HTMLElement>(".lm-seed-page");
  const seed = page?.querySelector(".lm-seed-pearl");
  if (!page || !seed) return;
  const { left, top, width, height } = screen.getBoundingClientRect();
  const pearl = seed.getBoundingClientRect();
  const x = pearl.left - left + pearl.width / 2;
  const y = pearl.top - top + pearl.height / 2;
  const layer = document.createElement("div");
  layer.className = "lm-morph-layer lm-seed-reveal";
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { inset: "auto", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  layer.append(page.cloneNode(true));
  document.body.append(layer);
  const animation = layer.animate([
    { clipPath: `circle(${Math.hypot(width, height)}px at ${x}px ${y}px)`, opacity: 1 },
    { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: .6 },
  ], { ...timing, duration: 560 });
  const finish = () => { layer.remove(); animation.cancel(); };
  void animation.finished.then(finish, finish);
  return finish;
}

// Only the fixed artwork and its title move. The page behind them can lay out at its final size immediately.
export function morphSurface(from: Surface, to: Surface, host: HTMLElement, reverse = false,
  onFinish: () => void = () => {}) {
  const layer = document.createElement("div");
  layer.className = "lm-morph-layer";
  layer.setAttribute("aria-hidden", "true");
  layer.dataset.direction = reverse ? "return" : "open";
  const art = document.createElement("div");
  art.className = "lm-morph-art";
  const image = from.src ? document.createElement("img") : undefined;
  if (image && from.src) { image.src = from.src; image.alt = ""; art.append(image); }
  else if (from.art) art.append(from.art);
  layer.append(art);
  host.append(layer);
  const options = reverse ? { ...timing, duration: 385 } : timing;
  const animations = [
    art.animate([geometry(from), geometry(to)], options),
  ];
  if (image) animations.push(image.animate([{ objectPosition: from.position }, { objectPosition: to.position }], options));
  if (from.src !== to.src || from.art?.className !== to.art?.className) {
    const ending = to.src ? document.createElement("img") : to.art;
    if (ending instanceof HTMLImageElement && to.src) {
      ending.src = to.src; ending.alt = ""; ending.style.objectPosition = to.position;
    }
    if (ending) {
      ending.classList.add("lm-morph-image-end");
      art.append(ending);
      animations.push(ending.animate([{ opacity: 0 }, { opacity: 1 }], { ...options, delay: options.duration / 3, duration: options.duration * 2 / 3 }));
    }
  }
  const hide = new Map<HTMLElement, string>();
  for (const node of [from.node, to.node, from.title?.node, to.title?.node]) {
    if (!node || hide.has(node)) continue;
    hide.set(node, node.style.opacity);
    node.style.opacity = "0";
  }
  if (from.title && to.title) {
    const start = from.title;
    const finish = to.title;
    const label = document.createElement("span");
    label.className = "lm-morph-title";
    label.textContent = start.text;
    Object.assign(label.style, {
      left: `${start.rect.left}px`, top: `${start.rect.top}px`, font: start.font, letterSpacing: start.spacing,
    });
    layer.append(label);
    animations.push(label.animate([
      { transform: "none", color: start.color, opacity: 1 },
      {
        transform: `translate(${finish.rect.left - start.rect.left}px,${finish.rect.top - start.rect.top}px) scale(${finish.fontSize / start.fontSize})`,
        color: finish.color, opacity: start.text === finish.text ? 1 : .15,
      },
    ], options));
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.removeEventListener("resize", finish);
    for (const animation of animations) animation.cancel();
    for (const [node, opacity] of hide) node.style.opacity = opacity;
    layer.remove();
    onFinish();
  };
  window.addEventListener("resize", finish);
  void animations[0].finished.then(finish, finish);
  return finish;
}
