import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";

/** The Chrome of this computer or, without it, the Chromium of Playwright. Without a window or sound. */
export const openBrowser = (): Promise<Browser> => {
  const args = ["--enable-gpu", "--enable-unsafe-swiftshader", "--mute-audio"];
  return chromium
    .launch({ channel: "chrome", args })
    .catch(() => chromium.launch({ channel: "chromium", args }))
    .catch((cause: unknown) => {
      throw new Error("Install Chrome or run: bunx playwright-core install chromium", { cause });
    });
};
