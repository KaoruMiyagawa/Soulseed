export const nativeBuild = import.meta.env.MODE === "native";

export const demoStorageKey = nativeBuild
  ? "soulseed.mobile-app.demo.v1"
  : "soulseed.mobile-preview.v1";
