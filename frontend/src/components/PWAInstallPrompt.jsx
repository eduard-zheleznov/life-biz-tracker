import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCcw, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { requestServiceWorkerUpdate } from "../lib/pwa";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";

const DISMISS_KEY = "life-biz-tracker:pwa-dismissed-until";
const DISMISS_INTERVAL_MS = 1000 * 60 * 60 * 24 * 3;

function isStandaloneMode() {
  if (typeof window === "undefined") {
    return false;
  }

  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function getDismissedUntil() {
  if (typeof window === "undefined") {
    return 0;
  }

  return Number(window.localStorage.getItem(DISMISS_KEY) || 0);
}

function postponePrompt() {
  window.localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_INTERVAL_MS));
}

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(isStandaloneMode());
  const [isDismissed, setIsDismissed] = useState(getDismissedUntil() > Date.now());
  const [updateRegistration, setUpdateRegistration] = useState(null);

  const isIosSafari = useMemo(() => {
    if (typeof window === "undefined") {
      return false;
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    return /iphone|ipad|ipod/.test(userAgent) && userAgent.includes("safari") && !userAgent.includes("crios");
  }, []);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      setIsDismissed(getDismissedUntil() > Date.now());
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setUpdateRegistration(null);
      window.localStorage.removeItem(DISMISS_KEY);
      toast.success("Приложение установлено");
    };

    const handleUpdateReady = (event) => {
      setUpdateRegistration(event.detail?.registration || null);
    };

    const handleOfflineReady = () => {
      toast.success("PWA готово к офлайн-запуску");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("pwa:update-ready", handleUpdateReady);
    window.addEventListener("pwa:offline-ready", handleOfflineReady);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("pwa:update-ready", handleUpdateReady);
      window.removeEventListener("pwa:offline-ready", handleOfflineReady);
    };
  }, []);

  const showInstallPrompt = !isInstalled && !isDismissed && (Boolean(deferredPrompt) || isIosSafari);

  const dismissPrompt = () => {
    postponePrompt();
    setIsDismissed(true);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) {
      return;
    }

    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;

    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
    } else {
      dismissPrompt();
    }
  };

  const handleRefresh = () => {
    requestServiceWorkerUpdate(updateRegistration);
    toast.info("Обновляю приложение…");
    setUpdateRegistration(null);
  };

  if (updateRegistration) {
    return (
      <div className="fixed inset-x-4 top-4 z-50 flex justify-center">
        <Card className="w-full max-w-md border-slate-200/80 bg-white/95 shadow-2xl backdrop-blur-xl">
          <CardContent className="flex items-start gap-3 p-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white shadow-lg">
              <RefreshCcw className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-950">Доступно обновление</p>
              <p className="mt-1 text-sm leading-5 text-slate-600">
                Новая версия уже загружена. Перезапустите приложение, чтобы применить обновление.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" className="rounded-full" onClick={handleRefresh}>
                  Обновить сейчас
                </Button>
                <Button size="sm" variant="ghost" className="rounded-full" onClick={() => setUpdateRegistration(null)}>
                  Позже
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!showInstallPrompt) {
    return null;
  }

  return (
    <div className="fixed inset-x-4 bottom-4 z-50 flex justify-center">
      <Card className="w-full max-w-lg overflow-hidden border border-slate-200/80 bg-white/95 shadow-2xl backdrop-blur-xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-sky-500 via-emerald-500 to-amber-400" />
        <CardContent className="flex items-start gap-4 p-4 sm:p-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white shadow-lg">
            {isIosSafari ? <Share2 className="h-5 w-5" /> : <Download className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-950">Установить как приложение</p>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Быстрый запуск, отдельная иконка на экране и офлайн-доступ к последнему сохранённому дашборду.
                </p>
              </div>
              <button
                type="button"
                onClick={dismissPrompt}
                className="rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Закрыть подсказку"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {isIosSafari ? (
              <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
                Нажмите <span className="font-semibold">Поделиться</span>, затем выберите
                <span className="font-semibold"> «На экран Домой»</span>.
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" className="rounded-full" onClick={handleInstall}>
                  Установить
                </Button>
                <Button size="sm" variant="ghost" className="rounded-full" onClick={dismissPrompt}>
                  Позже
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
