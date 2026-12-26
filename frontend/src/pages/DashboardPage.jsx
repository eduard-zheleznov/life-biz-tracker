import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API, useAuth, useWorkspace } from "../App";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "../components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "../components/ui/dialog";
import { Textarea } from "../components/ui/textarea";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import {
  ChevronDown,
  ChevronRight,
  Settings,
  MessageSquare,
  Info,
  MoreHorizontal,
  Calendar,
  LogOut,
  X,
  Plus,
  HelpCircle,
  ExternalLink,
  ArrowLeftRight,
  Building2,
  History,
} from "lucide-react";
import { buildOfflineSnapshotKey, readOfflineSnapshot, saveOfflineSnapshot } from "../lib/offline-cache";

const PERIODS = [
  { value: "day", label: "День", total: "days_in_year" },
  { value: "week", label: "Неделя", passed: 52 },
  { value: "month", label: "Месяц", passed: 12 },
  { value: "quarter", label: "Квартал", passed: 4 },
];

// Adaptive Quick Add Buttons component
function QuickAddButtons({ indicator, onQuickAdd, formatNumber }) {
  const [visibleCount, setVisibleCount] = useState(5);
  const containerRef = useRef(null);
  const steps = indicator.quick_steps || [];
  
  // Determine how many buttons to show based on value length
  useEffect(() => {
    const valueStr = formatNumber(indicator.accumulated_value);
    const goalStr = formatNumber(indicator.yearly_goal);
    const combinedLength = valueStr.length + goalStr.length;
    
    // Adaptive: reduce visible buttons if values are long
    if (combinedLength > 10) {
      setVisibleCount(Math.max(2, 5 - Math.floor((combinedLength - 10) / 3)));
    } else {
      setVisibleCount(5);
    }
  }, [indicator.accumulated_value, indicator.yearly_goal, formatNumber]);

  const visibleSteps = steps.slice(0, visibleCount);
  const hiddenSteps = steps.slice(visibleCount);

  return (
    <div ref={containerRef} className="flex items-center gap-0.5 flex-1 min-w-0 overflow-hidden">
      {visibleSteps.map((step) => (
        <button
          key={step}
          onClick={() => onQuickAdd(indicator.id, step)}
          className="h-7 min-w-[26px] px-1 rounded-full text-[11px] font-medium bg-white/80 hover:bg-white active:bg-primary active:text-primary-foreground transition-all active:scale-95 shrink-0"
          data-testid={`quick-add-${indicator.id}-${step}`}
        >
          {formatNumber(step)}
        </button>
      ))}
      {hiddenSteps.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button className="h-7 w-7 rounded-full text-xs font-medium bg-white/80 hover:bg-white flex items-center justify-center shrink-0">
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-2">
            <div className="flex gap-1 flex-wrap">
              {hiddenSteps.map((step) => (
                <button
                  key={step}
                  onClick={() => onQuickAdd(indicator.id, step)}
                  className="h-7 min-w-[32px] px-2 rounded-full text-xs font-medium bg-secondary hover:bg-secondary/80 active:bg-primary active:text-primary-foreground transition-all"
                >
                  {formatNumber(step)}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, logout, updateUser } = useAuth();
  const { switchWorkspace, loadBusinesses } = useWorkspace();
  const [spheres, setSpheres] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedIndicator, setSelectedIndicator] = useState(null);
  const [reflections, setReflections] = useState([]);
  const [newReflection, setNewReflection] = useState("");
  const [reflectionSheetOpen, setReflectionSheetOpen] = useState(false);
  const [editingValue, setEditingValue] = useState(null);
  const [addingValue, setAddingValue] = useState(null);
  const [customAddValue, setCustomAddValue] = useState("");
  const [statusFilter, setStatusFilter] = useState(null);
  const [selectedPeriod, setSelectedPeriod] = useState("day");
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const offlineFallbackShownRef = useRef(false);

  const fetchData = useCallback(async () => {
    const snapshotKey = buildOfflineSnapshotKey({
      userId: user?.id,
      workspace: "life",
      period: selectedPeriod,
    });

    try {
      const [spheresRes, indicatorsRes, statsRes] = await Promise.all([
        axios.get(`${API}/spheres?workspace=life`),
        axios.get(`${API}/indicators?workspace=life`),
        axios.get(`${API}/stats?workspace=life&period=${selectedPeriod}`),
      ]);

      setSpheres(spheresRes.data);
      setIndicators(indicatorsRes.data);
      setStats(statsRes.data);
      saveOfflineSnapshot(snapshotKey, {
        spheres: spheresRes.data,
        indicators: indicatorsRes.data,
        stats: statsRes.data,
      });
      offlineFallbackShownRef.current = false;
    } catch (error) {
      const cachedSnapshot = readOfflineSnapshot(snapshotKey);

      if (cachedSnapshot?.data) {
        setSpheres(cachedSnapshot.data.spheres || []);
        setIndicators(cachedSnapshot.data.indicators || []);
        setStats(cachedSnapshot.data.stats || null);

        if (!offlineFallbackShownRef.current) {
          const savedAt = new Date(cachedSnapshot.savedAt).toLocaleString("ru-RU");
          toast.warning(`Сеть недоступна. Показан последний сохранённый снимок от ${savedAt}.`);
          offlineFallbackShownRef.current = true;
        }
      } else {
        toast.error("Ошибка загрузки данных");
      }
    } finally {
      setLoading(false);
    }
  }, [selectedPeriod, user?.id]);

  useEffect(() => {
    fetchData();
    const refresh = () => { if (!document.hidden) fetchData(); };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [fetchData]);

  const handleQuickAdd = async (indicatorId, value) => {
    try {
      const res = await axios.post(`${API}/indicators/${indicatorId}/quick-add`, { value });
      setIndicators((prev) =>
        prev.map((ind) => (ind.id === indicatorId ? res.data : ind))
      );
      const statsRes = await axios.get(`${API}/stats?workspace=life&period=${selectedPeriod}`);
      setStats(statsRes.data);
    } catch (error) {
      toast.error("Ошибка обновления");
    }
  };

  const handleCustomAdd = async (indicatorId) => {
    const value = parseFloat(customAddValue);
    if (isNaN(value) || value === 0) {
      setAddingValue(null);
      setCustomAddValue("");
      return;
    }
    await handleQuickAdd(indicatorId, value);
    setAddingValue(null);
    setCustomAddValue("");
  };

  const loadHistory = async () => {
    try {
      const res = await axios.get(`${API}/history?workspace=life`);
      setHistoryList(res.data);
      setHistoryOpen(true);
    } catch (error) {
      toast.error("Ошибка загрузки истории");
    }
  };

  const restoreHistory = async (historyId) => {
    try {
      await axios.post(`${API}/history/${historyId}/restore`);
      toast.success("Данные восстановлены");
      setHistoryOpen(false);
      fetchData();
    } catch (error) {
      toast.error("Ошибка восстановления");
    }
  };

  const saveHistoryManual = async () => {
    try {
      await axios.post(`${API}/history/save?workspace=life`);
      toast.success("Сохранено в историю");
    } catch (error) {
      toast.error("Ошибка сохранения");
    }
  };

  const goToBusiness = async () => {
    switchWorkspace("business");
    await loadBusinesses();
    navigate("/business");
  };

  const handleManualValueUpdate = async (indicatorId, newValue, isAddition = false) => {
    try {
      const indicator = indicators.find(i => i.id === indicatorId);
      let finalValue = parseFloat(newValue) || 0;
      
      if (isAddition && indicator) {
        return handleQuickAdd(indicatorId, finalValue);
      }
      
      const res = await axios.put(`${API}/indicators/${indicatorId}`, {
        accumulated_value: finalValue,
      });
      setIndicators((prev) =>
        prev.map((ind) => (ind.id === indicatorId ? res.data : ind))
      );
      setEditingValue(null);
      const statsRes = await axios.get(`${API}/stats?workspace=life&period=${selectedPeriod}`);
      setStats(statsRes.data);
    } catch (error) {
      toast.error("Ошибка обновления");
    }
  };

  const toggleSphereCollapse = async (sphereId, isCollapsed) => {
    try {
      await axios.put(`${API}/spheres/${sphereId}`, { is_collapsed: !isCollapsed });
      setSpheres((prev) =>
        prev.map((s) => (s.id === sphereId ? { ...s, is_collapsed: !isCollapsed } : s))
      );
    } catch (error) {
      console.error("Failed to toggle sphere");
    }
  };

  const openReflectionSheet = async (indicator) => {
    setSelectedIndicator(indicator);
    setReflectionSheetOpen(true);
    try {
      const res = await axios.get(`${API}/reflections?indicator_id=${indicator.id}`);
      setReflections(res.data);
    } catch (error) {
      toast.error("Ошибка загрузки рефлексий");
    }
  };

  const addReflection = async () => {
    if (!newReflection.trim()) return;
    try {
      const res = await axios.post(`${API}/reflections`, {
        indicator_id: selectedIndicator.id,
        text: newReflection,
        decision_made: false,
      });
      setReflections((prev) => [res.data, ...prev]);
      setNewReflection("");
      toast.success("Рефлексия добавлена");
    } catch (error) {
      toast.error("Ошибка добавления");
    }
  };

  const toggleDecisionMade = async (reflectionId, currentValue) => {
    try {
      await axios.put(`${API}/reflections/${reflectionId}`, {
        decision_made: !currentValue,
      });
      setReflections((prev) =>
        prev.map((r) =>
          r.id === reflectionId ? { ...r, decision_made: !currentValue } : r
        )
      );
    } catch (error) {
      toast.error("Ошибка обновления");
    }
  };

  const markInstructionsSeen = async () => {
    try {
      await axios.post(`${API}/auth/mark-instructions-seen?workspace=life`);
      updateUser({ seen_instructions_life: true });
    } catch (e) {
      // ignore
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "green": return "bg-emerald-500";
      case "yellow": return "bg-amber-500";
      case "red": return "bg-rose-500";
      case "blue": return "bg-blue-500";
      default: return "bg-gray-400";
    }
  };

  const getProgressColor = (status) => {
    switch (status) {
      case "green": return "bg-emerald-500";
      case "yellow": return "bg-amber-500";
      case "red": return "bg-rose-500";
      case "blue": return "bg-blue-500";
      default: return "bg-gray-400";
    }
  };

  const getSphereOverallStatus = (sphereId) => {
    const sphereIndicators = indicators.filter((i) => i.sphere_id === sphereId);
    if (sphereIndicators.length === 0) return "green";
    
    if (sphereIndicators.every((i) => i.status === "pending")) return "pending";
    const hasRed = sphereIndicators.some((i) => i.status === "red");
    const hasYellow = sphereIndicators.some((i) => i.status === "yellow");
    const allBlue = sphereIndicators.every((i) => i.status === "blue");
    
    if (hasRed) return "red";
    if (hasYellow) return "yellow";
    if (allBlue) return "blue";
    return "green";
  };

  const formatNumber = (num) => {
    if (num === undefined || num === null) return "0";
    const rounded = Math.round(num * 10) / 10;
    return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(1);
  };

  const getFilteredSpheres = () => {
    if (!statusFilter) return spheres;
    
    const sphereIdsWithStatus = new Set(
      indicators
        .filter((i) => i.status === statusFilter)
        .map((i) => i.sphere_id)
    );
    
    return spheres.filter((s) => sphereIdsWithStatus.has(s.id));
  };

  const getFilteredIndicators = (sphereId) => {
    const sphereIndicators = indicators.filter((i) => i.sphere_id === sphereId);
    if (!statusFilter) return sphereIndicators;
    return sphereIndicators.filter((i) => i.status === statusFilter);
  };

  const handleStatusFilterClick = async (status) => {
    if (statusFilter === status) {
      setStatusFilter(null);
    } else {
      setStatusFilter(status);
      const sphereIdsWithStatus = new Set(
        indicators
          .filter((i) => i.status === status)
          .map((i) => i.sphere_id)
      );
      
      const spheresToExpand = spheres.filter(
        (s) => sphereIdsWithStatus.has(s.id) && s.is_collapsed
      );
      
      for (const sphere of spheresToExpand) {
        try {
          await axios.put(`${API}/spheres/${sphere.id}`, { is_collapsed: false });
        } catch (e) {}
      }
      
      setSpheres((prev) =>
        prev.map((s) =>
          sphereIdsWithStatus.has(s.id) ? { ...s, is_collapsed: false } : s
        )
      );
    }
  };

  const getPeriodLabel = () => {
    const period = PERIODS.find(p => p.value === selectedPeriod);
    return period?.label || "День";
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  const filteredSpheres = getFilteredSpheres();

  return (
    <div className="min-h-screen pb-6" data-testid="dashboard-page">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/80 backdrop-blur-lg border-b border-border/50">
        <div className="max-w-4xl mx-auto px-3 py-2.5 flex items-center justify-between">
          <div>
            <h1 className="text-sm sm:text-base font-bold">
              <span className="hidden sm:inline">Трекер сфер жизни</span>
              <span className="sm:hidden">Жизнь</span>
            </h1>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap">
                  <Calendar className="hidden sm:block w-3 h-3" />
                  {getPeriodLabel()} {stats?.period_passed}<span className="hidden sm:inline">из</span><span className="sm:hidden">/</span>{stats?.period_total}
                  <ChevronDown className="w-3 h-3" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {PERIODS.map((period) => (
                  <DropdownMenuItem
                    key={period.value}
                    onClick={() => setSelectedPeriod(period.value)}
                    className={selectedPeriod === period.value ? "bg-secondary" : ""}
                  >
                    {period.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex items-center gap-1">
            {/* Instructions button with pulsation */}
            <Dialog open={instructionsOpen} onOpenChange={(open) => {
              setInstructionsOpen(open);
              if (open && !user?.seen_instructions_life) {
                markInstructionsSeen();
              }
            }}>
              <DialogTrigger asChild>
                <button
                  className={`rounded-full h-9 w-9 flex items-center justify-center transition-all ${
                    !user?.seen_instructions_life ? "animate-pulse-soft" : ""
                  }`}
                  data-testid="instructions-btn"
                >
                  <HelpCircle className={`w-5 h-5 ${!user?.seen_instructions_life ? "text-blue-500" : "text-muted-foreground"}`} />
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle className="text-center">Инструкция</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground text-center">
                    Трекер сфер жизни поможет вам отслеживать важные<br />для вас показатели. Посмотрите видео.
                  </p>
                  <div className="aspect-video bg-slate-100 rounded-lg flex items-center justify-center">
                    <span className="text-muted-foreground text-sm">Видео инструкция для сфер жизни</span>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-2">
                    <p>• Создавайте сферы жизни (Здоровье, Отношения, Карьера и др.)</p>
                    <p>• Добавляйте показатели в каждую сферу</p>
                    <p>• Ежедневно отмечайте прогресс с помощью быстрых кнопок</p>
                    <p>• Система "светофор" покажет ваш статус</p>
                    <p>• Делайте рефлексии для осмысления результатов</p>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            {/* History button */}
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-9 w-9"
              onClick={loadHistory}
              title="История изменений"
            >
              <History className="w-4 h-4" />
            </Button>

            {/* Switch to Business tracker */}
            <Button
              variant="ghost"
              className="h-9 px-2 text-xs gap-1 text-blue-700 hover:bg-blue-50"
              onClick={goToBusiness}
              title="Трекер бизнеса"
              aria-label="Трекер бизнеса"
            >
              <Building2 className="w-4 h-4" />
              <span className="hidden min-[380px]:inline">Бизнес</span>
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-9 w-9"
              onClick={() => navigate("/settings")}
              data-testid="settings-btn"
            >
              <Settings className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-9 w-9"
              onClick={logout}
              data-testid="logout-btn"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* History Sheet */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <History className="w-5 h-5" />
              История изменений
            </SheetTitle>
          </SheetHeader>
          <div className="mt-4 space-y-2">
            <Button onClick={saveHistoryManual} variant="outline" className="w-full">
              Сохранить текущее состояние
            </Button>
            <div className="text-xs text-muted-foreground mb-2">
              Автосохранение каждые 30 минут
            </div>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {historyList.map((h) => (
                <div key={h.id} className="p-3 bg-slate-50 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium">
                        {new Date(h.created_at).toLocaleString("ru")}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {h.auto_save ? "Автосохранение" : "Ручное сохранение"}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => restoreHistory(h.id)}
                    >
                      Восстановить
                    </Button>
                  </div>
                </div>
              ))}
              {historyList.length === 0 && (
                <p className="text-center text-muted-foreground py-4">
                  История пуста
                </p>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Stats Summary with Filter */}
      {stats && (
        <div className="max-w-4xl mx-auto px-3 py-3">
          {indicators.some(i => i.decision_priorities?.length) && (
            <a className="mb-2 block text-xs text-blue-700 hover:underline" href="https://onlyday.biz-vip.pro">
              Открыть Pro Привычки ↗
            </a>
          )}
          {stats.pending > 0 && (
            <button
              className="mb-2 w-full rounded-lg bg-slate-100 py-2 text-sm text-slate-700 hover:bg-slate-200"
              onClick={() => handleStatusFilterClick("pending")}
              aria-pressed={statusFilter === "pending"}
            >
              Ожидают старта · {stats.pending}
            </button>
          )}
          <div className={stats.total === 0 && stats.pending ? "hidden" : "grid grid-cols-4 gap-1.5"}>
            <button
              onClick={() => handleStatusFilterClick("green")}
              className={`rounded-xl p-2 text-center transition-all ${
                statusFilter === "green" 
                  ? "bg-emerald-200 ring-2 ring-emerald-500" 
                  : "bg-emerald-50 hover:bg-emerald-100"
              }`}
              data-testid="filter-green"
            >
              <div className="text-xl font-bold text-emerald-600">{stats.green}</div>
              <div className="text-[10px] text-emerald-700 leading-tight">Норма</div>
            </button>
            <button
              onClick={() => handleStatusFilterClick("yellow")}
              className={`rounded-xl p-2 text-center transition-all ${
                statusFilter === "yellow" 
                  ? "bg-amber-200 ring-2 ring-amber-500" 
                  : "bg-amber-50 hover:bg-amber-100"
              }`}
              data-testid="filter-yellow"
            >
              <div className="text-xl font-bold text-amber-600">{stats.yellow}</div>
              <div className="text-[10px] text-amber-700 leading-tight">Внимание</div>
            </button>
            <button
              onClick={() => handleStatusFilterClick("red")}
              className={`rounded-xl p-2 text-center transition-all ${
                statusFilter === "red" 
                  ? "bg-rose-200 ring-2 ring-rose-500" 
                  : "bg-rose-50 hover:bg-rose-100"
              }`}
              data-testid="filter-red"
            >
              <div className="text-xl font-bold text-rose-600">{stats.red}</div>
              <div className="text-[10px] text-rose-700 leading-tight">Критично</div>
            </button>
            <button
              onClick={() => handleStatusFilterClick("blue")}
              className={`rounded-xl p-2 text-center transition-all ${
                statusFilter === "blue" 
                  ? "bg-blue-200 ring-2 ring-blue-500" 
                  : "bg-blue-50 hover:bg-blue-100"
              }`}
              data-testid="filter-blue"
            >
              <div className="text-xl font-bold text-blue-600">{stats.blue}</div>
              <div className="text-[10px] text-blue-700 leading-tight whitespace-nowrap">Выше нормы</div>
            </button>
          </div>
          {statusFilter && (
            <div className="mt-2 flex justify-center">
              <button
                onClick={() => setStatusFilter(null)}
                className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"
                data-testid="clear-filter"
              >
                <X className="w-3 h-3" />
                Сбросить фильтр
              </button>
            </div>
          )}
        </div>
      )}

      {/* Spheres List */}
      <div className="max-w-4xl mx-auto px-2 space-y-2 pb-4">
        {filteredSpheres.map((sphere) => {
          const sphereIndicators = getFilteredIndicators(sphere.id);
          const sphereStatus = getSphereOverallStatus(sphere.id);

          if (sphereIndicators.length === 0 && statusFilter) return null;

          return (
            <Collapsible
              key={sphere.id}
              open={!sphere.is_collapsed}
              onOpenChange={() => toggleSphereCollapse(sphere.id, sphere.is_collapsed)}
            >
              <Card className="sphere-card border-border/40" data-testid={`sphere-${sphere.id}`}>
                <CollapsibleTrigger className="w-full">
                  <CardHeader className="py-2 px-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className={`w-2.5 h-2.5 rounded-full ${getStatusColor(sphereStatus)}`} />
                        <CardTitle className="text-sm font-semibold">{sphere.name}</CardTitle>
                        <span className="text-xs text-muted-foreground">
                          ({sphereIndicators.length})
                        </span>
                      </div>
                      {sphere.is_collapsed ? (
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>

                <CollapsibleContent>
                  <CardContent className="pt-0 px-2 pb-2 space-y-1.5">
                    {sphereIndicators.map((indicator) => indicator.status === "pending" ? (
                      <div key={indicator.id} className="rounded-lg bg-slate-100 px-3 py-2.5">
                        <p className="text-sm font-medium break-words">{indicator.name}</p>
                        <p className="mt-1 text-xs text-slate-600">
                          {indicator.progress_text} · Цель {formatNumber(indicator.yearly_goal)} {indicator.unit}
                        </p>
                      </div>
                    ) : (
                      <div
                        key={indicator.id}
                        className="bg-slate-100 rounded-lg p-2"
                        data-testid={`indicator-${indicator.id}`}
                      >
                        {/* Row 1: Name + Status */}
                        <div className="flex items-center gap-1.5 mb-1">
                          <div className={`w-2 h-2 rounded-full shrink-0 ${getStatusColor(indicator.status)}`} />
                          <Popover>
                            <PopoverTrigger asChild>
                              <button className="font-medium text-sm truncate text-left hover:text-primary transition-colors flex-1">
                                {indicator.name}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto max-w-xs p-2">
                              <p className="text-sm font-medium">{indicator.name}</p>
                              {indicator.note && (
                                <p className="text-xs text-muted-foreground mt-1">{indicator.note}</p>
                              )}
                            </PopoverContent>
                          </Popover>
                        </div>

                        {/* Row 2: Reflection + Info + Custom Add + Quick buttons + Value */}
                        <div className="flex items-center gap-0.5 mb-1">
                          {/* Reflection button */}
                          <Sheet open={reflectionSheetOpen && selectedIndicator?.id === indicator.id} onOpenChange={(open) => {
                            if (open) {
                              openReflectionSheet(indicator);
                            } else {
                              setReflectionSheetOpen(false);
                            }
                          }}>
                            <SheetTrigger asChild>
                              <button
                                className="h-7 w-7 rounded-full bg-white/80 hover:bg-white flex items-center justify-center transition-all shrink-0"
                                data-testid={`reflection-btn-${indicator.id}`}
                              >
                                <MessageSquare className="w-3.5 h-3.5 text-slate-600" />
                              </button>
                            </SheetTrigger>
                            <SheetContent side="bottom" className="h-[80vh] rounded-t-2xl">
                              <SheetHeader>
                                <SheetTitle className="text-left">
                                  Рефлексия: {selectedIndicator?.name}
                                </SheetTitle>
                              </SheetHeader>
                              <div className="mt-4 space-y-4">
                                <div className="space-y-2">
                                  <Textarea
                                    placeholder="Напишите ваши мысли, решения..."
                                    value={newReflection}
                                    onChange={(e) => setNewReflection(e.target.value)}
                                    className="min-h-[100px]"
                                    style={{ fontSize: '16px' }}
                                    data-testid="new-reflection-input"
                                  />
                                  <Button
                                    onClick={addReflection}
                                    className="w-full rounded-full"
                                    data-testid="add-reflection-btn"
                                  >
                                    Добавить рефлексию
                                  </Button>
                                </div>
                                <div className="space-y-3 max-h-[40vh] overflow-y-auto">
                                  {reflections.map((ref) => (
                                    <div
                                      key={ref.id}
                                      className={`p-3 rounded-lg border ${
                                        ref.decision_made
                                          ? "bg-green-50 border-green-200"
                                          : "bg-secondary/30 border-transparent"
                                      }`}
                                      data-testid={`reflection-${ref.id}`}
                                    >
                                      <div className="flex items-start gap-3">
                                        <Checkbox
                                          checked={ref.decision_made}
                                          onCheckedChange={() =>
                                            toggleDecisionMade(ref.id, ref.decision_made)
                                          }
                                          data-testid={`reflection-checkbox-${ref.id}`}
                                        />
                                        <div className="flex-1">
                                          <p className="text-sm">{ref.text}</p>
                                          <p className="text-xs text-muted-foreground mt-1">
                                            {new Date(ref.created_at).toLocaleString("ru")}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                  {reflections.length === 0 && (
                                    <p className="text-center text-muted-foreground text-sm py-8">
                                      Пока нет рефлексий
                                    </p>
                                  )}
                                </div>
                              </div>
                            </SheetContent>
                          </Sheet>

                          {/* Info button (if note exists) */}
                          {indicator.note && (
                            <Popover>
                              <PopoverTrigger asChild>
                                <button className="h-7 w-7 rounded-full bg-white/80 hover:bg-white flex items-center justify-center transition-all shrink-0">
                                  <Info className="w-3.5 h-3.5 text-slate-600" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto max-w-xs p-2">
                                <p className="text-xs">{indicator.note}</p>
                              </PopoverContent>
                            </Popover>
                          )}

                          {/* Custom Add Button (+) - always first */}
                          <Popover open={addingValue === indicator.id} onOpenChange={(open) => {
                            if (!open) {
                              setAddingValue(null);
                              setCustomAddValue("");
                            }
                          }}>
                            <PopoverTrigger asChild>
                              <button
                                onClick={() => setAddingValue(indicator.id)}
                                className="h-7 w-7 rounded-full text-sm font-bold bg-blue-100 hover:bg-blue-200 text-blue-700 flex items-center justify-center transition-all shrink-0"
                                data-testid={`custom-add-btn-${indicator.id}`}
                              >
                                +
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-2">
                              <div className="flex gap-2">
                                <Input
                                  type="number"
                                  step="0.1"
                                  inputMode="decimal"
                                  placeholder="Число"
                                  value={customAddValue}
                                  onChange={(e) => setCustomAddValue(e.target.value.replace(',', '.'))}
                                  className="w-20 h-8"
                                  style={{ fontSize: '16px' }}
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleCustomAdd(indicator.id);
                                    if (e.key === "Escape") {
                                      setAddingValue(null);
                                      setCustomAddValue("");
                                    }
                                  }}
                                />
                                <Button size="sm" className="h-8" onClick={() => handleCustomAdd(indicator.id)}>
                                  OK
                                </Button>
                              </div>
                            </PopoverContent>
                          </Popover>

                          {/* Quick Add Buttons (without + symbol, adaptive visibility) */}
                          <QuickAddButtons
                            indicator={indicator}
                            onQuickAdd={handleQuickAdd}
                            formatNumber={formatNumber}
                          />

                          {/* Value display */}
                          <div className="flex items-center gap-0.5 shrink-0">
                            <Popover open={editingValue === indicator.id} onOpenChange={(open) => {
                              if (!open) setEditingValue(null);
                            }}>
                              <PopoverTrigger asChild>
                                <button
                                  onClick={() => setEditingValue(indicator.id)}
                                  className="font-bold text-sm tabular-nums hover:bg-white px-1 py-0.5 rounded transition-colors"
                                  data-testid={`indicator-value-${indicator.id}`}
                                >
                                  {formatNumber(indicator.accumulated_value)}
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-2">
                                <div className="space-y-2">
                                  <p className="text-xs text-muted-foreground">
                                    {indicator.decision_priorities?.length
                                      ? `Pro Привычки: ${indicator.automatic_value} · Вручную: ${formatNumber(indicator.accumulated_value - indicator.automatic_value)}`
                                      : "Прибавить или заменить?"}
                                  </p>
                                  {indicator.decision_priorities?.length > 0 && <p className="text-xs">«=» заменяет ручную часть</p>}
                                  <div className="flex gap-2">
                                    <Input
                                      type="number"
                                      step="0.1"
                                      inputMode="decimal"
                                      placeholder="Число"
                                      className="w-20 h-8"
                                      style={{ fontSize: '16px' }}
                                      id={`edit-value-${indicator.id}`}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          handleManualValueUpdate(indicator.id, e.target.value, false);
                                        }
                                      }}
                                    />
                                    <Button 
                                      size="sm" 
                                      variant="outline"
                                      className="h-8"
                                      onClick={() => {
                                        const input = document.getElementById(`edit-value-${indicator.id}`);
                                        handleManualValueUpdate(indicator.id, input?.value || "0", true);
                                      }}
                                    >
                                      +
                                    </Button>
                                    <Button 
                                      size="sm" 
                                      className="h-8"
                                      onClick={() => {
                                        const input = document.getElementById(`edit-value-${indicator.id}`);
                                        handleManualValueUpdate(indicator.id, input?.value || "0", false);
                                      }}
                                    >
                                      =
                                    </Button>
                                  </div>
                                </div>
                              </PopoverContent>
                            </Popover>
                            <span className="text-[10px] text-muted-foreground whitespace-nowrap">из {formatNumber(indicator.yearly_goal)}</span>
                          </div>
                        </div>

                        {/* Row 3: Progress Bar + Percentage + Daily Rate */}
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 bg-white/60 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${getProgressColor(indicator.status)}`}
                              style={{
                                width: `${Math.min((indicator.accumulated_value / indicator.yearly_goal) * 100, 100)}%`,
                              }}
                            />
                          </div>
                          <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                            {indicator.progress_text}
                          </span>
                          {indicator.daily_rate > 0 && (
                            <span className="text-[10px] text-emerald-600 whitespace-nowrap">
                              +{formatNumber(indicator.daily_rate)}/д
                            </span>
                          )}
                          {indicator.daily_rate === 0 && indicator.status === "blue" && (
                            <span className="text-[10px] text-blue-600">отдых</span>
                          )}
                        </div>
                      </div>
                    ))}

                    {sphereIndicators.length === 0 && !statusFilter && (
                      <p className="text-center text-muted-foreground text-sm py-4">
                        Нет показателей в этой сфере
                      </p>
                    )}
                  </CardContent>
                </CollapsibleContent>
              </Card>
            </Collapsible>
          );
        })}

        {filteredSpheres.length === 0 && statusFilter && (
          <Card className="sphere-card">
            <CardContent className="py-8 text-center">
              <p className="text-muted-foreground mb-4">Нет показателей с таким статусом</p>
              <Button onClick={() => setStatusFilter(null)} variant="outline" className="rounded-full">
                Сбросить фильтр
              </Button>
            </CardContent>
          </Card>
        )}

        {spheres.length === 0 && (
          <Card className="sphere-card">
            <CardContent className="py-8 text-center">
              <p className="text-muted-foreground mb-4">Нет сфер для отображения</p>
              <Button onClick={() => navigate("/settings")} className="rounded-full">
                Добавить сферы
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Support Footer */}
        <div className="mt-8 text-center">
          <p className="text-sm text-muted-foreground mb-2">Рост показателей начинается здесь</p>
          <Dialog open={supportOpen} onOpenChange={setSupportOpen}>
            <DialogTrigger asChild>
              <button className="text-sm text-blue-600 hover:underline" data-testid="support-btn">
                Поддержка
              </button>
            </DialogTrigger>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle className="text-center">Поддержка</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground text-center">
                  Если у вас возникла идея о том, как улучшить сервис или возникли вопросы, пожалуйста, свяжитесь с нами удобным для вас способом.
                </p>
                <div className="space-y-2">
                  <a href="tel:88005115521" className="flex items-center gap-2 text-sm hover:text-primary justify-center">
                    <span className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">📞</span>
                    8-800-511-55-21
                  </a>
                  <a href="mailto:info@biz-vip.ru" className="flex items-center gap-2 text-sm hover:text-primary justify-center">
                    <span className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">✉️</span>
                    info@biz-vip.ru
                  </a>
                </div>
                <div className="flex gap-3 justify-center pt-2">
                  <a href="https://t.me/Zheleznov123" target="_blank" rel="noopener noreferrer" 
                     className="w-10 h-10 rounded-full bg-blue-500 flex items-center justify-center text-white hover:bg-blue-600 transition-colors">
                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.12.02-1.96 1.25-5.54 3.67-.52.36-1 .53-1.42.52-.47-.01-1.37-.26-2.03-.48-.82-.27-1.47-.42-1.42-.88.03-.24.37-.49 1.02-.74 3.99-1.74 6.65-2.89 7.99-3.45 3.8-1.58 4.59-1.86 5.1-1.87.11 0 .37.03.54.17.14.12.18.28.2.45-.01.06.01.24 0 .38z"/>
                    </svg>
                  </a>
                  <a href="https://api.whatsapp.com/send/?phone=79529842121&text&type=phone_number&app_absent=0" target="_blank" rel="noopener noreferrer"
                     className="w-10 h-10 rounded-full bg-green-500 flex items-center justify-center text-white hover:bg-green-600 transition-colors">
                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                    </svg>
                  </a>
                  <a href="https://vk.com/eduard.zheleznov" target="_blank" rel="noopener noreferrer"
                     className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white hover:bg-blue-700 transition-colors">
                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
                      <path d="M15.684 0H8.316C1.592 0 0 1.592 0 8.316v7.368C0 22.408 1.592 24 8.316 24h7.368C22.408 24 24 22.408 24 15.684V8.316C24 1.592 22.408 0 15.684 0zm3.692 17.123h-1.744c-.66 0-.864-.525-2.05-1.727-1.033-1-1.49-1.135-1.744-1.135-.356 0-.458.102-.458.593v1.575c0 .424-.135.678-1.253.678-1.846 0-3.896-1.118-5.335-3.202C4.624 10.857 4 8.756 4 8.316c0-.254.102-.491.593-.491h1.744c.44 0 .61.203.78.678.847 2.455 2.27 4.607 2.862 4.607.22 0 .322-.102.322-.66V9.9c-.068-1.186-.695-1.287-.695-1.71 0-.203.17-.407.44-.407h2.744c.373 0 .508.203.508.643v3.473c0 .372.17.508.271.508.22 0 .407-.136.814-.542 1.27-1.422 2.18-3.61 2.18-3.61.119-.254.305-.491.746-.491h1.744c.525 0 .644.27.525.643-.22 1.017-2.354 4.031-2.354 4.031-.186.305-.254.44 0 .78.186.254.796.779 1.203 1.253.745.847 1.32 1.558 1.473 2.05.17.49-.085.744-.576.744z"/>
                    </svg>
                  </a>
                  <a href="https://www.instagram.com/eduard.zheleznov" target="_blank" rel="noopener noreferrer"
                     className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-orange-400 flex items-center justify-center text-white hover:opacity-90 transition-opacity">
                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/>
                    </svg>
                  </a>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </div>
  );
}
