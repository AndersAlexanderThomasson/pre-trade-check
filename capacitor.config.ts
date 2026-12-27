import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "de.projektunterbewusstsein.pretradecheck",
  appName: "Pre-Trade Check",
  webDir: "out",
  android: {
    allowMixedContent: false,
    backgroundColor: "#0b0f14",
  },
  server: {
    androidScheme: "https",
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0b0f14",
    },
  },
};

export default config;
