import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";

if (Capacitor.getPlatform() === "android") {
  const navy = "#0B1F3A";
  // On edge-to-edge Android the header also paints behind the status icons.
  void Promise.allSettled([
    StatusBar.setStyle({ style: Style.Dark }),
    StatusBar.setBackgroundColor({ color: navy }),
    SplashScreen.hide()
  ]);

  App.addListener("backButton", ({ canGoBack }) => {
    const back = new CustomEvent("nitimarg-back", { cancelable: true, detail: { canGoBack } });
    if (document.dispatchEvent(back)) App.exitApp();
  });

  document.addEventListener("click", async event => {
    const link = event.target.closest("a[href]");
    if (!link || event.defaultPrevented || link.hasAttribute("download") ||
        link.protocol !== "https:" || link.origin === location.origin) return;
    event.preventDefault();
    try {
      await Browser.open({ url: link.href, toolbarColor: navy });
    } catch {
      document.dispatchEvent(new Event("nitimarg-link-error"));
    }
  });
}
