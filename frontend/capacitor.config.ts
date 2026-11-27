import type { CapacitorConfig } from "@capacitor/cli";
import { KeyboardResize } from "@capacitor/keyboard";

const config: CapacitorConfig = {
  appId: "com.soulseed.mobile",
  appName: "Soulseed",
  webDir: "dist-native",
  backgroundColor: "#f7f2ea",
  server: { androidScheme: "https", cleartext: false },
  ios: { contentInset: "never" },
  plugins: {
    SystemBars: { insetsHandling: "native" },
    Keyboard: { resize: KeyboardResize.Native },
  },
};

export default config;
