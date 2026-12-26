let isRefreshing = false;

function isSecureAppContext() {
  if (typeof window === "undefined") {
    return false;
  }

  return (
    window.isSecureContext ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
  );
}

function dispatchPwaEvent(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function registerServiceWorker() {
  if (
    process.env.NODE_ENV !== "production" ||
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !isSecureAppContext()
  ) {
    return;
  }

  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register(`${process.env.PUBLIC_URL || ""}/sw.js`);

      if (registration.waiting) {
        dispatchPwaEvent("pwa:update-ready", { registration });
      }

      registration.addEventListener("updatefound", () => {
        const installingWorker = registration.installing;
        if (!installingWorker) {
          return;
        }

        installingWorker.addEventListener("statechange", () => {
          if (installingWorker.state === "installed") {
            if (navigator.serviceWorker.controller) {
              dispatchPwaEvent("pwa:update-ready", { registration });
            } else {
              dispatchPwaEvent("pwa:offline-ready", { registration });
            }
          }
        });
      });
    } catch (error) {
      console.error("Service worker registration failed", error);
    }
  };

  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    if (isRefreshing) {
      return;
    }

    isRefreshing = true;
    window.location.reload();
  });

  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "SW_ACTIVATED") {
      dispatchPwaEvent("pwa:offline-ready", event.data);
    }
  });

  window.addEventListener("load", register);
}

export function requestServiceWorkerUpdate(registration) {
  if (registration?.waiting) {
    registration.waiting.postMessage({ type: "SKIP_WAITING" });
  }
}
