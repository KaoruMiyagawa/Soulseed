import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { claimContactNotice, type ContactInbox } from "../../src/CoreContact";
import type { CoreAccount } from "../../src/CoreSession";
import { nativeBuild } from "./runtime";

const android = nativeBuild && Capacitor.getPlatform() === "android";
const channel = "soulseed-companion";
const storageKey = "soulseed.local-notice-attempts.v1";
const remember = new Map<string, number>();

function seenLocally(key: string) {
  try {
    const value = Number(localStorage.getItem(storageKey + ":" + key));
    if (value > Date.now()) return true;
  } catch { /* The server still de-duplicates per active device session. */ }
  return (remember.get(key) ?? 0) > Date.now();
}

function rememberLocally(key: string) {
  const now = Date.now();
  const expiration = now + 86_400_000;
  for (const [existing, expires] of remember) if (expires <= now) remember.delete(existing);
  remember.set(key, expiration);
  try {
    const expired = Object.keys(localStorage).filter((item) => item.startsWith(storageKey + ":") && Number(localStorage.getItem(item)) <= now);
    for (const item of expired) localStorage.removeItem(item);
    localStorage.setItem(storageKey + ":" + key, String(expiration));
  } catch { /* Session-local protection remains available. */ }
}

export function useCoreNotifications(account: CoreAccount | null, inbox: ContactInbox | undefined, open: (id: string) => void) {
  const [allowed, setAllowed] = useState(false);
  const live = useRef({ account, open });
  live.current = { account, open };
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    if (!android) return;
    let active = true;
    void LocalNotifications.createChannel({ id: channel, name: "主动陪伴", importance: 4, visibility: -1 }).catch(() => {});
    const check = () => {
      if (!document.hidden) void LocalNotifications.checkPermissions().then(({ display }) => {
        if (active) setAllowed(display === "granted");
      }).catch(() => {});
    };
    const subscription = LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => {
      const id: unknown = notification.extra?.noticeId;
      if (active && typeof id === "string" && /^[a-f\d-]{36}$/i.test(id)) live.current.open(id);
    });
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", check);
      void subscription.then((listener) => listener.remove()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!android) return;
    queue.current = queue.current.then(async () => {
      if (!account) {
        await LocalNotifications.removeAllDeliveredNotifications();
        return;
      }
      if (!inbox || live.current.account !== account || document.hidden) return;
      const remove = new Set(inbox.items.filter((item) => !item.notify && item.native_id).map((item) => item.native_id));
      if (remove.size) {
        const delivered = await LocalNotifications.getDeliveredNotifications();
        const notifications = delivered.notifications.filter(({ id }) => remove.has(id));
        if (notifications.length) await LocalNotifications.removeDeliveredNotifications({ notifications });
      }
      if (!allowed || (await LocalNotifications.checkPermissions()).display !== "granted") return;
      for (const item of inbox.items) {
        if (document.hidden || live.current.account !== account) return;
        const key = `${account.origin}/${item.id}`;
        if (!item.notify || item.native_id || seenLocally(key)) continue;
        const claim = await claimContactNotice(account, item.id);
        if (!claim.native_id || live.current.account !== account || document.hidden) continue;
        rememberLocally(key);
        await LocalNotifications.schedule({ notifications: [{ id: claim.native_id,
          title: "Soulseed · 主动陪伴", body: "你有一条陪伴消息，点按查看。", channelId: channel,
          isExactNotification: false, foreground: true, autoCancel: true,
          extra: { noticeId: item.id } }] });
      }
    }).catch(() => { /* The persisted inbox remains usable after a delivery interruption. */ });
  }, [account, inbox, allowed]);

  if (!android || allowed) return undefined;
  return async () => {
    const { display } = await LocalNotifications.requestPermissions();
    if (display !== "granted") throw new Error("可在 Android 系统设置中允许 Soulseed 通知。");
    await LocalNotifications.createChannel({ id: channel, name: "主动陪伴", importance: 4, visibility: -1 });
    setAllowed(true);
  };
}
