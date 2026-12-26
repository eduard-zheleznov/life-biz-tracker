import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API, useAuth, useWorkspace } from "../App";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "../components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose, DialogFooter } from "../components/ui/dialog";
import { Textarea } from "../components/ui/textarea";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Checkbox } from "../components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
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
  DropdownMenuSeparator,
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
  Building2,
  ArrowLeftRight,
  Users,
  History,
  Calculator,
} from "lucide-react";
import { buildOfflineSnapshotKey, readOfflineSnapshot, saveOfflineSnapshot } from "../lib/offline-cache";

export default function BusinessDashboard() {
  const navigate = useNavigate();
  const { user, logout, updateUser } = useAuth();
  const { businessId, businesses, switchBusiness, loadBusinesses, switchWorkspace } = useWorkspace();
  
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
  const [newBusinessName, setNewBusinessName] = useState("");
  const [showNewBusinessDialog, setShowNewBusinessDialog] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const offlineFallbackShownRef = useRef(false);

  const markBusinessInstructionsSeen = async () => {
    try {
      await axios.post(`${API}/auth/mark-instructions-seen?workspace=business`);
      updateUser({ seen_instructions_business: true });
    } catch (e) {
      // ignore
    }
  };

  const fetchData = useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }

    const snapshotKey = buildOfflineSnapshotKey({
      userId: user?.id,
      workspace: "business",
      businessId,
      period: selectedPeriod,
    });

    try {
      const [spheresRes, indicatorsRes, statsRes] = await Promise.all([
        axios.get(`${API}/spheres?workspace=business&business_id=${businessId}`),
        axios.get(`${API}/indicators?workspace=business&business_id=${businessId}`),
        axios.get(`${API}/stats?workspace=business&business_id=${businessId}&period=${selectedPeriod}`),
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
          toast.warning(`Сеть недоступна. Показан последний снимок бизнеса от ${savedAt}.`);
          offlineFallbackShownRef.current = true;
        }
      } else {
        toast.error("Ошибка загрузки данных");
      }
    } finally {
      setLoading(false);
    }
  }, [selectedPeriod, businessId, user?.id]);

  useEffect(() => {
    loadBusinesses();
  }, [loadBusinesses]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleQuickAdd = async (indicatorId, value) => {
    try {
      const res = await axios.post(`${API}/indicators/${indicatorId}/quick-add`, { value });
      setIndicators((prev) =>
        prev.map((ind) => (ind.id === indicatorId ? res.data : ind))
      );
      // Recalculate formula indicators
      await axios.post(`${API}/indicators/recalculate-formulas?workspace=business&business_id=${businessId}`);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || "Ошибка обновления");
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

  const handleManualValueUpdate = async (indicatorId, newValue, isAddition = false) => {
    try {
      const indicator = indicators.find(i => i.id === indicatorId);
      let finalValue = parseFloat(newValue) || 0;
      
      if (isAddition && indicator) {
        finalValue = indicator.accumulated_value + finalValue;
      }
      
      const res = await axios.put(`${API}/indicators/${indicatorId}`, {
        accumulated_value: finalValue,
      });
      setIndicators((prev) =>
        prev.map((ind) => (ind.id === indicatorId ? res.data : ind))
      );
      setEditingValue(null);
      // Recalculate formula indicators
      await axios.post(`${API}/indicators/recalculate-formulas?workspace=business&business_id=${businessId}`);
      fetchData();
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

  const createBusiness = async () => {
    if (!newBusinessName.trim()) {
      toast.error("Введите название бизнеса");
      return;
    }
    try {
      const res = await axios.post(`${API}/businesses`, { name: newBusinessName });
      await loadBusinesses();
      switchBusiness(res.data.id);
      setNewBusinessName("");
      setShowNewBusinessDialog(false);
      updateUser({ workspaces: [...new Set([...(user.workspaces || ["life"]), "business"])] });
      toast.success("Бизнес создан");
    } catch (error) {
      toast.error("Ошибка создания бизнеса");
    }
  };

  // Reflections
  const openReflectionSheet = async (indicator) => {
    setSelectedIndicator(indicator);
    setReflectionSheetOpen(true);
    try {
      const res = await axios.get(`${API}/reflections?indicator_id=${indicator.id}`);
      setReflections(res.data);
    } catch (e) {
      setReflections([]);
    }
  };

  const createReflection = async () => {
    if (!newReflection.trim() || !selectedIndicator) return;
    try {
      const res = await axios.post(`${API}/reflections`, {
        indicator_id: selectedIndicator.id,
        text: newReflection,
        decision_made: false
      });
      setReflections([res.data, ...reflections]);
      setNewReflection("");
    } catch (e) {
      toast.error("Ошибка создания рефлексии");
    }
  };

  const toggleReflectionDecision = async (reflectionId, currentDecision) => {
    try {
      await axios.put(`${API}/reflections/${reflectionId}`, { decision_made: !currentDecision });
      setReflections(reflections.map(r => 
        r.id === reflectionId ? { ...r, decision_made: !currentDecision } : r
      ));
    } catch (e) {
      toast.error("Ошибка");
    }
  };

  const loadHistory = async () => {
    try {
      const res = await axios.get(`${API}/history?workspace=business&business_id=${businessId}`);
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
      await axios.post(`${API}/history/save?workspace=business&business_id=${businessId}`);
      toast.success("Сохранено в историю");
    } catch (error) {
      toast.error("Ошибка сохранения");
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

  const formatNumber = (num) => {
    if (num === undefined || num === null) return "0";
    const rounded = Math.round(num * 10) / 10;
    return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(1);
  };

  const getFilteredSpheres = () => {
    if (!statusFilter) return spheres;
    const sphereIdsWithStatus = new Set(
      indicators.filter((i) => i.status === statusFilter).map((i) => i.sphere_id)
    );
    return spheres.filter((s) => sphereIdsWithStatus.has(s.id));
  };

  const getFilteredIndicators = (sphereId) => {
    const sphereIndicators = indicators.filter((i) => i.sphere_id === sphereId);
    if (!statusFilter) return sphereIndicators;
    return sphereIndicators.filter((i) => i.status === statusFilter);
  };

  const currentBusiness = businesses.find(b => b.id === businessId);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  // No business selected or no businesses exist
  if (!businessId || businesses.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="max-w-sm w-full">
          <CardHeader className="text-center">
            <Building2 className="w-12 h-12 mx-auto mb-2 text-blue-500" />
            <CardTitle>Трекер бизнеса</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground text-center">
              Создайте свой первый бизнес для отслеживания показателей
            </p>
            <div className="space-y-2">
              <Input
                placeholder="Название бизнеса"
                value={newBusinessName}
                onChange={(e) => setNewBusinessName(e.target.value)}
                style={{ fontSize: '16px' }}
              />
              <Button onClick={createBusiness} className="w-full">
                <Plus className="w-4 h-4 mr-2" />
                Создать бизнес
              </Button>
            </div>
            {user?.workspaces?.includes("life") && (
              <Button 
                variant="outline" 
                className="w-full"
                onClick={() => {
                  switchWorkspace("life");
                  navigate("/");
                }}
              >
                <ArrowLeftRight className="w-4 h-4 mr-2" />
                Перейти к сферам жизни
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const filteredSpheres = getFilteredSpheres();

  return (
    <div className="min-h-screen pb-6" data-testid="business-dashboard">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/80 backdrop-blur-lg border-b border-border/50">
        <div className="max-w-4xl mx-auto px-3 py-2.5 flex items-center justify-between">
          <div>
            {/* Business Selector */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="text-base font-bold flex items-center gap-1 hover:text-primary transition-colors">
                  <Building2 className="w-4 h-4" />
                  {currentBusiness?.name || "Бизнес"}
                  <ChevronDown className="w-3 h-3" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {businesses.map((biz) => (
                  <DropdownMenuItem
                    key={biz.id}
                    onClick={() => switchBusiness(biz.id)}
                    className={businessId === biz.id ? "bg-secondary" : ""}
                  >
                    {biz.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setShowNewBusinessDialog(true)}>
                  <Plus className="w-4 h-4 mr-2" />
                  Добавить бизнес
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            
            {/* Period selector */}
            <div className="text-xs text-muted-foreground flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {stats?.period === "day" && `День ${stats?.period_passed} из ${stats?.period_total}`}
              {stats?.period === "week" && `Неделя ${stats?.period_passed} из ${stats?.period_total}`}
              {stats?.period === "month" && `Месяц ${stats?.period_passed} из ${stats?.period_total}`}
              {stats?.period === "quarter" && `Квартал ${stats?.period_passed} из ${stats?.period_total}`}
            </div>
          </div>
          
          <div className="flex items-center gap-1">
            {/* Instructions button */}
            <Dialog open={instructionsOpen} onOpenChange={(open) => {
              setInstructionsOpen(open);
              if (open && !user?.seen_instructions_business) {
                markBusinessInstructionsSeen();
              }
            }}>
              <DialogTrigger asChild>
                <button
                  className={`rounded-full h-9 w-9 flex items-center justify-center transition-all ${
                    !user?.seen_instructions_business ? "animate-pulse-soft" : ""
                  }`}
                  data-testid="business-instructions-btn"
                >
                  <HelpCircle className={`w-5 h-5 ${!user?.seen_instructions_business ? "text-blue-500" : "text-muted-foreground"}`} />
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle className="text-center">Инструкция</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground text-center">
                    Трекер бизнеса поможет вам отслеживать важные<br />бизнес-показатели. Посмотрите видео.
                  </p>
                  <div className="aspect-video bg-slate-100 rounded-lg flex items-center justify-center">
                    <span className="text-muted-foreground text-sm">Видео инструкция для бизнеса</span>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-2">
                    <p>• Создавайте бизнесы и сферы (Маркетинг, Продажи и др.)</p>
                    <p>• Добавляйте показатели с целями или референсными значениями</p>
                    <p>• Используйте формулы для автоматического расчёта (CPL, конверсия)</p>
                    <p>• Приглашайте участников команды с разными правами</p>
                    <p>• Система "светофор" покажет статус каждого показателя</p>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            {/* History */}
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-9 w-9"
              onClick={loadHistory}
            >
              <History className="w-4 h-4" />
            </Button>
            
            {/* Switch to Life tracker */}
            {user?.workspaces?.includes("life") && (
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full h-9 w-9"
                onClick={() => {
                  switchWorkspace("life");
                  navigate("/");
                }}
                title="Сферы жизни"
                aria-label="Сферы жизни"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </Button>
            )}
            
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-9 w-9"
              onClick={() => navigate("/business/settings")}
            >
              <Settings className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-9 w-9"
              onClick={logout}
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Stats Summary */}
      {stats && (
        <div className="max-w-4xl mx-auto px-3 py-3">
          {stats.pending > 0 && (
            <button
              className="mb-2 w-full rounded-lg bg-slate-100 py-2 text-sm text-slate-700 hover:bg-slate-200"
              aria-pressed={statusFilter === "pending"}
              onClick={() => setStatusFilter(statusFilter === "pending" ? null : "pending")}
            >
              Ожидают старта · {stats.pending}
            </button>
          )}
          <div className={stats.total === 0 && stats.pending ? "hidden" : "grid grid-cols-4 gap-1.5"}>
            {[
              { status: "green", label: "Норма", color: "emerald" },
              { status: "yellow", label: "Внимание", color: "amber" },
              { status: "red", label: "Критично", color: "rose" },
              { status: "blue", label: "Выше нормы", color: "blue" },
            ].map(({ status, label, color }) => (
              <button
                key={status}
                onClick={() => setStatusFilter(statusFilter === status ? null : status)}
                className={`rounded-xl p-2 text-center transition-all ${
                  statusFilter === status 
                    ? `bg-${color}-200 ring-2 ring-${color}-500` 
                    : `bg-${color}-50 hover:bg-${color}-100`
                }`}
              >
                <div className={`text-xl font-bold text-${color}-600`}>{stats[status]}</div>
                <div className={`text-[10px] text-${color}-700 leading-tight`}>{label}</div>
              </button>
            ))}
          </div>
          {statusFilter && (
            <div className="mt-2 flex justify-center">
              <button
                onClick={() => setStatusFilter(null)}
                className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"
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
          if (sphereIndicators.length === 0 && statusFilter) return null;

          return (
            <Collapsible
              key={sphere.id}
              open={!sphere.is_collapsed}
              onOpenChange={() => toggleSphereCollapse(sphere.id, sphere.is_collapsed)}
            >
              <Card className="sphere-card border-border/40">
                <CollapsibleTrigger className="w-full">
                  <CardHeader className="py-2 px-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-sm font-semibold">{sphere.name}</CardTitle>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {sphereIndicators.length} показателей
                        </span>
                        {sphere.is_collapsed ? (
                          <ChevronRight className="w-4 h-4 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-muted-foreground" />
                        )}
                      </div>
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>

                <CollapsibleContent>
                  <CardContent className="pt-0 pb-2 px-2 space-y-1.5">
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
                        className={`p-2 rounded-lg space-y-1.5 ${
                          indicator.status === "red" ? "bg-rose-50" :
                          indicator.status === "yellow" ? "bg-amber-50" :
                          indicator.status === "blue" ? "bg-blue-50" :
                          "bg-slate-50"
                        }`}
                      >
                        {/* Row 1: Reflection + Note + Name + Status */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {/* Reflection button */}
                            <button
                              onClick={() => openReflectionSheet(indicator)}
                              className="text-muted-foreground hover:text-foreground shrink-0"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                            {indicator.note && (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button className="text-muted-foreground hover:text-foreground shrink-0">
                                    <Info className="w-3.5 h-3.5" />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent className="w-64 text-sm">
                                  {indicator.note}
                                </PopoverContent>
                              </Popover>
                            )}
                            <div className={`w-2 h-2 rounded-full shrink-0 ${getStatusColor(indicator.status)}`} />
                            <span className="text-xs font-medium truncate">{indicator.name}</span>
                            {indicator.input_type === "formula" && (
                              <Calculator className="w-3 h-3 text-blue-500 shrink-0" />
                            )}
                          </div>
                        </div>

                        {/* Row 2: Quick add buttons + value */}
                        <div className="flex items-center gap-1">
                          {indicator.input_type !== "formula" && (
                            <>
                              {/* Custom Add Button */}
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

                              {/* Quick Add Buttons */}
                              <div className="flex items-center gap-0.5 flex-1 min-w-0">
                                {indicator.quick_steps?.slice(0, 4).map((step) => (
                                  <button
                                    key={step}
                                    onClick={() => handleQuickAdd(indicator.id, step)}
                                    className="h-7 min-w-[26px] px-1 rounded-full text-[11px] font-medium bg-white/80 hover:bg-white active:bg-primary active:text-primary-foreground transition-all active:scale-95 shrink-0"
                                  >
                                    {formatNumber(step)}
                                  </button>
                                ))}
                                {indicator.quick_steps?.length > 4 && (
                                  <Popover>
                                    <PopoverTrigger asChild>
                                      <button className="h-7 w-7 rounded-full text-xs font-medium bg-white/80 hover:bg-white flex items-center justify-center shrink-0">
                                        <MoreHorizontal className="w-3.5 h-3.5" />
                                      </button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-2">
                                      <div className="flex gap-1 flex-wrap">
                                        {indicator.quick_steps?.slice(4).map((step) => (
                                          <button
                                            key={step}
                                            onClick={() => handleQuickAdd(indicator.id, step)}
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
                            </>
                          )}

                          {/* Formula indicator - just show value */}
                          {indicator.input_type === "formula" && (
                            <div className="flex-1 text-xs text-muted-foreground">
                              Рассчитывается автоматически
                            </div>
                          )}

                          {/* Value display with edit capability */}
                          {editingValue === indicator.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <Input
                                type="number"
                                step="0.1"
                                inputMode="decimal"
                                defaultValue=""
                                placeholder="0"
                                className="w-16 h-7 text-xs"
                                style={{ fontSize: '16px' }}
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    const input = e.target;
                                    const val = parseFloat(input.value);
                                    if (!isNaN(val)) {
                                      handleManualValueUpdate(indicator.id, val, true);
                                    } else {
                                      setEditingValue(null);
                                    }
                                  }
                                  if (e.key === "Escape") setEditingValue(null);
                                }}
                              />
                              <button
                                onClick={() => {
                                  const input = document.querySelector(`input[type="number"]`);
                                  const val = parseFloat(input?.value);
                                  if (!isNaN(val)) {
                                    handleManualValueUpdate(indicator.id, val, true);
                                  } else {
                                    setEditingValue(null);
                                  }
                                }}
                                className="text-xs px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                              >
                                +
                              </button>
                              <button
                                onClick={() => setEditingValue(null)}
                                className="text-xs px-1.5 py-0.5 bg-slate-100 rounded hover:bg-slate-200"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => indicator.input_type !== "formula" && setEditingValue(indicator.id)}
                              className={`flex items-center gap-0.5 shrink-0 ${indicator.input_type !== "formula" ? "hover:bg-white/50 rounded px-1 -mx-1" : ""}`}
                              disabled={indicator.input_type === "formula"}
                            >
                              <span className="font-bold text-sm tabular-nums">
                                {formatNumber(indicator.accumulated_value)}
                              </span>
                              {indicator.reference_value ? (
                                <span className="text-[10px] text-muted-foreground">
                                  vs {formatNumber(indicator.reference_value)}
                                </span>
                              ) : indicator.yearly_goal > 0 && (
                                <span className="text-[10px] text-muted-foreground">
                                  из {formatNumber(indicator.yearly_goal)}
                                </span>
                              )}
                            </button>
                          )}
                        </div>

                        {/* Row 3: Progress */}
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 bg-white/60 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${getStatusColor(indicator.status)}`}
                              style={{
                                width: indicator.yearly_goal > 0 
                                  ? `${Math.min((indicator.accumulated_value / indicator.yearly_goal) * 100, 100)}%`
                                  : "0%"
                              }}
                            />
                          </div>
                          <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                            {indicator.progress_text}
                          </span>
                          {indicator.daily_rate > 0 && (
                            <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                              {formatNumber(indicator.daily_rate)}/д
                            </span>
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
      </div>

      {/* New Business Dialog */}
      <Dialog open={showNewBusinessDialog} onOpenChange={setShowNewBusinessDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Новый бизнес</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Название</Label>
              <Input
                value={newBusinessName}
                onChange={(e) => setNewBusinessName(e.target.value)}
                placeholder="Название бизнеса"
                style={{ fontSize: '16px' }}
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Отмена</Button>
            </DialogClose>
            <Button onClick={createBusiness}>Создать</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

      {/* Reflection Sheet */}
      <Sheet open={reflectionSheetOpen} onOpenChange={setReflectionSheetOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              Рефлексия
            </SheetTitle>
          </SheetHeader>
          {selectedIndicator && (
            <div className="mt-4 space-y-4">
              <div className="p-3 bg-slate-100 rounded-lg">
                <div className="text-sm font-medium">{selectedIndicator.name}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  {formatNumber(selectedIndicator.accumulated_value)} из {formatNumber(selectedIndicator.yearly_goal)}
                </div>
              </div>
              
              <div className="space-y-2">
                <Textarea
                  placeholder="Запишите свои мысли, что получилось, что не получилось..."
                  value={newReflection}
                  onChange={(e) => setNewReflection(e.target.value)}
                  className="min-h-[100px]"
                />
                <Button 
                  onClick={createReflection} 
                  className="w-full"
                  disabled={!newReflection.trim()}
                >
                  Добавить запись
                </Button>
              </div>

              <div className="space-y-2 max-h-[50vh] overflow-y-auto">
                {reflections.map((r) => (
                  <div key={r.id} className="p-3 bg-slate-50 rounded-lg">
                    <p className="text-sm whitespace-pre-wrap">{r.text}</p>
                    <div className="flex items-center justify-between mt-2">
                      <span className="text-xs text-muted-foreground">
                        {new Date(r.created_at).toLocaleString("ru")}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Checkbox
                          id={`decision-${r.id}`}
                          checked={r.decision_made}
                          onCheckedChange={() => toggleReflectionDecision(r.id, r.decision_made)}
                        />
                        <label htmlFor={`decision-${r.id}`} className="text-xs text-muted-foreground">
                          Решение принято
                        </label>
                      </div>
                    </div>
                  </div>
                ))}
                {reflections.length === 0 && (
                  <p className="text-center text-muted-foreground text-sm py-4">
                    Записей пока нет
                  </p>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
