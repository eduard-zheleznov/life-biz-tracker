import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API, useAuth } from "../App";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "../components/ui/sheet";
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
  ChevronDown,
  ChevronRight,
  Settings,
  MessageSquare,
  Info,
  MoreHorizontal,
  Calendar,
  LogOut,
  X,
} from "lucide-react";

export default function DashboardPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [spheres, setSpheres] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedIndicator, setSelectedIndicator] = useState(null);
  const [reflections, setReflections] = useState([]);
  const [newReflection, setNewReflection] = useState("");
  const [reflectionSheetOpen, setReflectionSheetOpen] = useState(false);
  const [editingValue, setEditingValue] = useState(null);
  const [statusFilter, setStatusFilter] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const [spheresRes, indicatorsRes, statsRes] = await Promise.all([
        axios.get(`${API}/spheres`),
        axios.get(`${API}/indicators`),
        axios.get(`${API}/stats`),
      ]);
      setSpheres(spheresRes.data);
      setIndicators(indicatorsRes.data);
      setStats(statsRes.data);
    } catch (error) {
      toast.error("Ошибка загрузки данных");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleQuickAdd = async (indicatorId, value) => {
    try {
      const res = await axios.post(`${API}/indicators/${indicatorId}/quick-add`, { value });
      setIndicators((prev) =>
        prev.map((ind) => (ind.id === indicatorId ? res.data : ind))
      );
      const statsRes = await axios.get(`${API}/stats`);
      setStats(statsRes.data);
    } catch (error) {
      toast.error("Ошибка обновления");
    }
  };

  const handleManualValueUpdate = async (indicatorId, newValue) => {
    try {
      const res = await axios.put(`${API}/indicators/${indicatorId}`, {
        accumulated_value: parseFloat(newValue) || 0,
      });
      setIndicators((prev) =>
        prev.map((ind) => (ind.id === indicatorId ? res.data : ind))
      );
      setEditingValue(null);
      const statsRes = await axios.get(`${API}/stats`);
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
    
    const hasRed = sphereIndicators.some((i) => i.status === "red");
    const hasYellow = sphereIndicators.some((i) => i.status === "yellow");
    const allBlue = sphereIndicators.every((i) => i.status === "blue");
    
    if (hasRed) return "red";
    if (hasYellow) return "yellow";
    if (allBlue) return "blue";
    return "green";
  };

  // Format number to max 1 decimal place
  const formatNumber = (num) => {
    if (num === undefined || num === null) return "0";
    const rounded = Math.round(num * 10) / 10;
    return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(1);
  };

  // Filter indicators by status
  const getFilteredSpheres = () => {
    if (!statusFilter) return spheres;
    
    // Get sphere IDs that have at least one indicator with the selected status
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

  const handleStatusFilterClick = (status) => {
    if (statusFilter === status) {
      setStatusFilter(null); // Reset filter
    } else {
      setStatusFilter(status);
    }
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
            <h1 className="text-base font-bold">Трекер сфер жизни</h1>
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              День {stats?.days_passed} из {stats?.days_in_year}
            </p>
          </div>
          <div className="flex items-center gap-1">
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

      {/* Stats Summary with Filter */}
      {stats && (
        <div className="max-w-4xl mx-auto px-3 py-3">
          <div className="grid grid-cols-4 gap-1.5">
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
              <div className="text-[10px] text-blue-700 leading-tight">Вперёд</div>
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
      <div className="max-w-4xl mx-auto px-3 space-y-2 pb-4">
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
                  <CardHeader className="py-2.5 px-3">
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
                  <CardContent className="pt-0 px-3 pb-3 space-y-2">
                    {sphereIndicators.map((indicator) => (
                      <div
                        key={indicator.id}
                        className="bg-secondary/30 rounded-lg p-2.5"
                        data-testid={`indicator-${indicator.id}`}
                      >
                        {/* Row 1: Name and Value */}
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <div className={`w-2 h-2 rounded-full shrink-0 ${getStatusColor(indicator.status)}`} />
                            <Popover>
                              <PopoverTrigger asChild>
                                <button className="font-medium text-sm truncate text-left hover:text-primary transition-colors">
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
                        </div>

                        {/* Row 2: Progress info + value */}
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{indicator.progress_text}</span>
                            {indicator.note && (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button className="hover:text-foreground">
                                    <Info className="w-3 h-3" />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto max-w-xs p-2">
                                  <p className="text-xs">{indicator.note}</p>
                                </PopoverContent>
                              </Popover>
                            )}
                            {indicator.daily_rate > 0 && (
                              <span className="text-emerald-600">+{formatNumber(indicator.daily_rate)}/д</span>
                            )}
                            {indicator.daily_rate === 0 && indicator.status === "blue" && (
                              <span className="text-blue-600">отдых</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            {editingValue === indicator.id ? (
                              <Input
                                type="number"
                                step="0.1"
                                inputMode="decimal"
                                className="w-16 h-7 text-sm text-right"
                                style={{ fontSize: '16px' }}
                                defaultValue={formatNumber(indicator.accumulated_value)}
                                onBlur={(e) => handleManualValueUpdate(indicator.id, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    handleManualValueUpdate(indicator.id, e.target.value);
                                  }
                                  if (e.key === "Escape") {
                                    setEditingValue(null);
                                  }
                                }}
                                autoFocus
                                data-testid={`indicator-value-input-${indicator.id}`}
                              />
                            ) : (
                              <button
                                onClick={() => setEditingValue(indicator.id)}
                                className="font-bold text-base tabular-nums hover:bg-secondary px-1.5 py-0.5 rounded transition-colors"
                                data-testid={`indicator-value-${indicator.id}`}
                              >
                                {formatNumber(indicator.accumulated_value)}
                              </button>
                            )}
                            <span className="text-xs text-muted-foreground">/{formatNumber(indicator.yearly_goal)}</span>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="h-1 w-full bg-secondary rounded-full overflow-hidden mb-2">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${getProgressColor(indicator.status)}`}
                            style={{
                              width: `${Math.min((indicator.accumulated_value / indicator.yearly_goal) * 100, 100)}%`,
                            }}
                          />
                        </div>

                        {/* Quick Add Buttons - Compact single row */}
                        <div className="flex items-center gap-1">
                          {indicator.quick_steps.slice(0, 4).map((step) => (
                            <button
                              key={step}
                              onClick={() => handleQuickAdd(indicator.id, step)}
                              className="h-8 min-w-[36px] px-2 rounded-full text-xs font-medium bg-secondary/80 hover:bg-secondary active:bg-primary active:text-primary-foreground transition-all active:scale-95"
                              data-testid={`quick-add-${indicator.id}-${step}`}
                            >
                              +{formatNumber(step)}
                            </button>
                          ))}
                          {indicator.quick_steps.length > 4 && (
                            <Popover>
                              <PopoverTrigger asChild>
                                <button className="h-8 w-8 rounded-full text-xs font-medium bg-secondary/80 hover:bg-secondary flex items-center justify-center">
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-2">
                                <div className="flex gap-1 flex-wrap">
                                  {indicator.quick_steps.slice(4).map((step) => (
                                    <button
                                      key={step}
                                      onClick={() => handleQuickAdd(indicator.id, step)}
                                      className="h-8 min-w-[40px] px-3 rounded-full text-xs font-medium bg-secondary hover:bg-secondary/80 active:bg-primary active:text-primary-foreground transition-all"
                                    >
                                      +{formatNumber(step)}
                                    </button>
                                  ))}
                                </div>
                              </PopoverContent>
                            </Popover>
                          )}
                          <div className="flex-1" />
                          <Sheet open={reflectionSheetOpen && selectedIndicator?.id === indicator.id} onOpenChange={(open) => {
                            if (open) {
                              openReflectionSheet(indicator);
                            } else {
                              setReflectionSheetOpen(false);
                            }
                          }}>
                            <SheetTrigger asChild>
                              <button
                                className="h-8 w-8 rounded-full bg-secondary/80 hover:bg-secondary flex items-center justify-center transition-all"
                                data-testid={`reflection-btn-${indicator.id}`}
                              >
                                <MessageSquare className="w-4 h-4" />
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
      </div>
    </div>
  );
}
