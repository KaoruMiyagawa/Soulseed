import { App } from "@capacitor/app";
import { Capacitor, SystemBars, SystemBarsStyle, type PluginListenerHandle } from "@capacitor/core";
import { Keyboard } from "@capacitor/keyboard";

export function connectNativeShell(back: () => boolean) {
  if (!Capacitor.isNativePlatform()) return;
  const root = document.documentElement;
  const android = Capacitor.getPlatform() === "android";
  if (android) root.dataset.nativeBack = "true";
  void SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => {});

  const handles: Array<Promise<PluginListenerHandle>> = [
    Keyboard.addListener("keyboardWillShow", () => { root.dataset.nativeKeyboard = "true"; }),
    Keyboard.addListener("keyboardDidHide", () => { delete root.dataset.nativeKeyboard; }),
    App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) window.dispatchEvent(new Event("resize"));
    }),
  ];
  if (android) {
    handles.push(App.addListener("backButton", () => {
      if (!back()) void App.minimizeApp().catch(() => {});
    }));
  }
  return () => {
    delete root.dataset.nativeBack;
    delete root.dataset.nativeKeyboard;
    void Promise.allSettled(handles.map(async (handle) => (await handle).remove()));
  };
}
