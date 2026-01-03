import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API, useAuth } from "../App";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Progress } from "../components/ui/progress";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "../components/ui/sheet";
import { Textarea } from "../components/ui/textarea";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible";
import {
  ChevronDown,
  ChevronRight,
  Settings,
  MessageSquare,
  Info,
  Plus,
  Minus,
  Calendar,
  TrendingUp,
  Target,
  LogOut,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../components/ui/tooltip";

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [spheres, setSpheres] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedIndicator, setSelectedIndicator] = useState(null);
  const [reflections, setReflections] = useState([]);
  const [newReflection, setNewReflection] = useState("");
  const [reflectionSheetOpen, setReflectionSheetOpen] = useState(false);
  const [editingValue, setEditingValue] = useState(null);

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
      // Refresh stats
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
      // Refresh stats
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
      case "green":
        return "bg-[hsl(160,84%,39%)]";
      case "yellow":
        return "bg-[hsl(38,92%,50%)]";
      case "red":
        return "bg-[hsl(350,89%,60%)]";
      case "blue":
        return "bg-[hsl(217,91%,60%)]";
      default:
        return "bg-gray-400";
    }
  };

  const getProgressColor = (status) => {
    switch (status) {
      case "green":
        return "bg-[hsl(160,84%,39%)]";
      case "yellow":
        return "bg-[hsl(38,92%,50%)]";
      case "red":
        return "bg-[hsl(350,89%,60%)]";
      case "blue":
        return "bg-[hsl(217,91%,60%)]";
      default:
        return "bg-gray-400";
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="min-h-screen pb-20" data-testid="dashboard-page">
        {/* Header */}
        <header className="sticky top-0 z-40 bg-background/80 backdrop-blur-lg border-b border-border/50">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-bold">Life Sphere Tracker</h1>
              <p className="text-xs text-muted-foreground">
                <Calendar className="w-3 h-3 inline mr-1" />
                День {stats?.days_passed} из {stats?.days_in_year}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full"
                onClick={() => navigate("/settings")}
                data-testid="settings-btn"
              >
                <Settings className="w-5 h-5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full"
                onClick={logout}
                data-testid="logout-btn"
              >
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </header>

        {/* Stats Summary */}
        {stats && (
          <div className="max-w-4xl mx-auto px-4 py-4">
            <div className="grid grid-cols-4 gap-2">
              <div className="bg-[hsl(152,81%,96%)] rounded-xl p-3 text-center">
                <div className="text-2xl font-bold text-[hsl(160,84%,39%)]">{stats.green}</div>
                <div className="text-xs text-[hsl(160,84%,30%)]">В норме</div>
              </div>
              <div className="bg-[hsl(48,96%,95%)] rounded-xl p-3 text-center">
                <div className="text-2xl font-bold text-[hsl(38,92%,40%)]">{stats.yellow}</div>
                <div className="text-xs text-[hsl(38,92%,30%)]">Внимание</div>
              </div>
              <div className="bg-[hsl(350,100%,97%)] rounded-xl p-3 text-center">
                <div className="text-2xl font-bold text-[hsl(350,89%,50%)]">{stats.red}</div>
                <div className="text-xs text-[hsl(350,89%,40%)]">Критично</div>
              </div>
              <div className="bg-[hsl(214,95%,97%)] rounded-xl p-3 text-center">
                <div className="text-2xl font-bold text-[hsl(217,91%,50%)]">{stats.blue}</div>
                <div className="text-xs text-[hsl(217,91%,40%)]">Опережение</div>
              </div>
            </div>
          </div>
        )}

        {/* Spheres List */}
        <div className="max-w-4xl mx-auto px-4 space-y-3 pb-4">
          {spheres.map((sphere) => {
            const sphereIndicators = indicators.filter((i) => i.sphere_id === sphere.id);
            const sphereStatus = getSphereOverallStatus(sphere.id);

            return (
              <Collapsible
                key={sphere.id}
                open={!sphere.is_collapsed}
                onOpenChange={() => toggleSphereCollapse(sphere.id, sphere.is_collapsed)}
              >
                <Card className="sphere-card" data-testid={`sphere-${sphere.id}`}>
                  <CollapsibleTrigger className="w-full">
                    <CardHeader className="py-3 px-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className={`status-indicator ${getStatusColor(sphereStatus)}`} />
                          <CardTitle className="text-base font-semibold">{sphere.name}</CardTitle>
                          <span className="text-xs text-muted-foreground">
                            ({sphereIndicators.length})
                          </span>
                        </div>
                        {sphere.is_collapsed ? (
                          <ChevronRight className="w-5 h-5 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="w-5 h-5 text-muted-foreground" />
                        )}
                      </div>
                    </CardHeader>
                  </CollapsibleTrigger>

                  <CollapsibleContent>
                    <CardContent className="pt-0 px-4 pb-4 space-y-3">
                      {sphereIndicators.map((indicator) => (
                        <div
                          key={indicator.id}
                          className="bg-secondary/30 rounded-lg p-3"
                          data-testid={`indicator-${indicator.id}`}
                        >
                          {/* Indicator Header */}
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <div className={`status-indicator shrink-0 ${getStatusColor(indicator.status)}`} />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  <span className="font-medium text-sm truncate">{indicator.name}</span>
                                  {indicator.note && (
                                    <Tooltip>
                                      <TooltipTrigger>
                                        <Info className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p className="max-w-xs">{indicator.note}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {indicator.progress_text} • {indicator.daily_rate > 0 ? `+${indicator.daily_rate}/день` : ""}
                                </div>
                              </div>
                            </div>

                            {/* Value Display/Edit */}
                            <div className="flex items-center gap-2">
                              {editingValue === indicator.id ? (
                                <Input
                                  type="number"
                                  step="0.1"
                                  className="w-20 h-8 text-sm"
                                  defaultValue={indicator.accumulated_value}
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
                                  className="font-bold text-lg tabular-nums hover:bg-secondary/80 px-2 py-0.5 rounded transition-colors"
                                  data-testid={`indicator-value-${indicator.id}`}
                                >
                                  {indicator.accumulated_value}
                                </button>
                              )}
                              <span className="text-xs text-muted-foreground">/ {indicator.yearly_goal}</span>
                            </div>
                          </div>

                          {/* Progress Bar */}
                          <div className="progress-bar mb-3">
                            <div
                              className={`progress-fill ${getProgressColor(indicator.status)}`}
                              style={{
                                width: `${Math.min((indicator.accumulated_value / indicator.yearly_goal) * 100, 100)}%`,
                              }}
                            />
                          </div>

                          {/* Quick Add Buttons */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {indicator.quick_steps.map((step) => (
                              <button
                                key={step}
                                onClick={() => handleQuickAdd(indicator.id, step)}
                                className="quick-add-btn"
                                data-testid={`quick-add-${indicator.id}-${step}`}
                              >
                                +{step}
                              </button>
                            ))}
                            <button
                              onClick={() => handleQuickAdd(indicator.id, -indicator.quick_steps[0])}
                              className="quick-add-btn !bg-red-50 hover:!bg-red-100 !text-red-600"
                              data-testid={`quick-subtract-${indicator.id}`}
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <Sheet open={reflectionSheetOpen && selectedIndicator?.id === indicator.id} onOpenChange={(open) => {
                              if (open) {
                                openReflectionSheet(indicator);
                              } else {
                                setReflectionSheetOpen(false);
                              }
                            }}>
                              <SheetTrigger asChild>
                                <button
                                  className="quick-add-btn ml-auto"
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
                                  {/* Add new reflection */}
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

                                  {/* Reflections list */}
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

                      {sphereIndicators.length === 0 && (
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
    </TooltipProvider>
  );
}
