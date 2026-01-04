import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API, useAuth } from "../App";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { Separator } from "../components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogClose,
  DialogDescription,
} from "../components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../components/ui/alert-dialog";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Edit2,
  GripVertical,
  Send,
  Bell,
  Loader2,
  Check,
  X,
  ExternalLink,
} from "lucide-react";

export default function SettingsPage() {
  const navigate = useNavigate();
  const { user, updateUser } = useAuth();
  const [spheres, setSpheres] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingSphereId, setEditingSphereId] = useState(null);
  const [editingSphereValue, setEditingSphereValue] = useState("");
  const [newSphere, setNewSphere] = useState({ name: "" });
  const [newIndicator, setNewIndicator] = useState({
    name: "",
    sphere_id: "",
    note: "",
    unit: "шт",
    yearly_goal: 100,
    quick_steps: "0.1 0.5 1 5 10",
  });
  const [telegramChatId, setTelegramChatId] = useState("");
  const [testingTelegram, setTestingTelegram] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [spheresRes, indicatorsRes] = await Promise.all([
        axios.get(`${API}/spheres`),
        axios.get(`${API}/indicators`),
      ]);
      setSpheres(spheresRes.data);
      setIndicators(indicatorsRes.data);
    } catch (error) {
      toast.error("Ошибка загрузки данных");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    if (user?.telegram_chat_id) {
      setTelegramChatId(user.telegram_chat_id);
    }
  }, [fetchData, user]);

  // Normalize quick steps input: replace commas with dots, then parse
  const normalizeQuickStepsInput = (value) => {
    // Replace commas with dots for decimal numbers
    return value.replace(/,/g, '.');
  };

  // Parse quick steps string to array
  const parseQuickSteps = (str) => {
    const normalized = normalizeQuickStepsInput(str);
    return normalized
      .split(/\s+/)
      .map((v) => parseFloat(v.trim()))
      .filter((v) => !isNaN(v) && v > 0);
  };

  // Handle quick steps input change with auto-replace comma to dot
  const handleQuickStepsChange = (value, setter, field = 'quick_steps') => {
    const normalized = normalizeQuickStepsInput(value);
    if (typeof setter === 'function') {
      setter((prev) => ({ ...prev, [field]: normalized }));
    }
  };

  // Sphere CRUD
  const createSphere = async () => {
    if (!newSphere.name.trim()) {
      toast.error("Введите название сферы");
      return;
    }
    try {
      const res = await axios.post(`${API}/spheres`, {
        name: newSphere.name,
        order: spheres.length,
      });
      setSpheres([...spheres, res.data]);
      setNewSphere({ name: "" });
      toast.success("Сфера создана");
    } catch (error) {
      toast.error("Ошибка создания");
    }
  };

  const startEditingSphere = (sphere) => {
    setEditingSphereId(sphere.id);
    setEditingSphereValue(sphere.name);
  };

  const saveSphereName = async (sphereId) => {
    if (!editingSphereValue.trim()) {
      setEditingSphereId(null);
      return;
    }
    try {
      const res = await axios.put(`${API}/spheres/${sphereId}`, { name: editingSphereValue });
      setSpheres(spheres.map((s) => (s.id === sphereId ? res.data : s)));
      setEditingSphereId(null);
      toast.success("Сохранено");
    } catch (error) {
      toast.error("Ошибка");
    }
  };

  const deleteSphere = async (id) => {
    try {
      await axios.delete(`${API}/spheres/${id}`);
      setSpheres(spheres.filter((s) => s.id !== id));
      setIndicators(indicators.filter((i) => i.sphere_id !== id));
      toast.success("Сфера удалена");
    } catch (error) {
      toast.error("Ошибка удаления");
    }
  };

  // Indicator CRUD
  const createIndicator = async () => {
    if (!newIndicator.name.trim() || !newIndicator.sphere_id) {
      toast.error("Заполните название и выберите сферу");
      return;
    }
    const quickStepsArray = parseQuickSteps(newIndicator.quick_steps);
    if (quickStepsArray.length === 0) {
      toast.error("Добавьте хотя бы один шаг быстрого ввода");
      return;
    }
    try {
      const res = await axios.post(`${API}/indicators`, {
        name: newIndicator.name,
        sphere_id: newIndicator.sphere_id,
        note: newIndicator.note,
        unit: newIndicator.unit,
        yearly_goal: newIndicator.yearly_goal,
        quick_steps: quickStepsArray,
        order: indicators.filter((i) => i.sphere_id === newIndicator.sphere_id).length,
      });
      setIndicators([...indicators, res.data]);
      setNewIndicator({
        name: "",
        sphere_id: "",
        note: "",
        unit: "шт",
        yearly_goal: 100,
        quick_steps: "0.1 0.5 1 5 10",
      });
      toast.success("Показатель создан");
    } catch (error) {
      toast.error("Ошибка создания");
    }
  };

  const updateIndicator = async (id, data) => {
    try {
      const res = await axios.put(`${API}/indicators/${id}`, data);
      setIndicators(indicators.map((i) => (i.id === id ? res.data : i)));
      toast.success("Показатель обновлен");
    } catch (error) {
      toast.error("Ошибка обновления");
    }
  };

  const deleteIndicator = async (id) => {
    try {
      await axios.delete(`${API}/indicators/${id}`);
      setIndicators(indicators.filter((i) => i.id !== id));
      toast.success("Показатель удален");
    } catch (error) {
      toast.error("Ошибка удаления");
    }
  };

  // Telegram
  const connectTelegram = async () => {
    if (!telegramChatId.trim()) {
      toast.error("Введите Chat ID");
      return;
    }
    try {
      await axios.post(`${API}/telegram/connect`, { chat_id: telegramChatId });
      updateUser({ telegram_chat_id: telegramChatId });
      toast.success("Telegram подключен");
    } catch (error) {
      toast.error("Ошибка подключения");
    }
  };

  const disconnectTelegram = async () => {
    try {
      await axios.delete(`${API}/telegram/disconnect`);
      updateUser({ telegram_chat_id: null });
      setTelegramChatId("");
      toast.success("Telegram отключен");
    } catch (error) {
      toast.error("Ошибка отключения");
    }
  };

  const testTelegram = async () => {
    setTestingTelegram(true);
    try {
      await axios.post(`${API}/telegram/test`);
      toast.success("Тестовое сообщение отправлено");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Ошибка отправки");
    } finally {
      setTestingTelegram(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-8" data-testid="settings-page">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/80 backdrop-blur-lg border-b border-border/50">
        <div className="max-w-4xl mx-auto px-3 py-2.5 flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full h-9 w-9"
            onClick={() => navigate("/")}
            data-testid="back-btn"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <h1 className="text-base font-bold">Настройки</h1>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-3 py-4 space-y-4">
        {/* Telegram Notifications */}
        <Card data-testid="telegram-settings">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="w-4 h-4" />
              Telegram уведомления
            </CardTitle>
            <CardDescription className="text-xs">
              Получайте уведомления о красных показателях
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <a
                    href="https://t.me/Progress_Pro_bot"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 flex items-center gap-1 hover:underline"
                  >
                    1. Активировать бота
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://t.me/Getmyid_bot"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 flex items-center gap-1 hover:underline"
                  >
                    2. Узнать Chat ID
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Введите Chat ID"
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    className="flex-1 h-9 text-sm"
                    style={{ fontSize: '16px' }}
                    data-testid="telegram-chat-id-input"
                  />
                  {user?.telegram_chat_id ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={testTelegram}
                        disabled={testingTelegram}
                        className="h-9 px-3"
                        data-testid="test-telegram-btn"
                      >
                        {testingTelegram ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </Button>
                      <Button 
                        variant="destructive" 
                        size="sm"
                        onClick={disconnectTelegram} 
                        className="h-9 px-3"
                        data-testid="disconnect-telegram-btn"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </>
                  ) : (
                    <Button onClick={connectTelegram} size="sm" className="h-9" data-testid="connect-telegram-btn">
                      <Check className="w-4 h-4 mr-1" />
                      Связать
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Spheres Management */}
        <Card data-testid="spheres-settings">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Сферы жизни</CardTitle>
            <CardDescription className="text-xs">Группировка показателей</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Add new sphere */}
            <div className="flex gap-2">
              <Input
                placeholder="Новая сфера"
                value={newSphere.name}
                onChange={(e) => setNewSphere({ name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && createSphere()}
                className="flex-1 h-9 text-sm"
                style={{ fontSize: '16px' }}
                data-testid="new-sphere-input"
              />
              <Button onClick={createSphere} size="sm" className="h-9" data-testid="add-sphere-btn">
                <Plus className="w-4 h-4 mr-1" />
                Добавить
              </Button>
            </div>

            <Separator />

            {/* Spheres list */}
            <div className="space-y-1.5">
              {spheres.map((sphere) => (
                <div
                  key={sphere.id}
                  className="flex items-center gap-2 p-2.5 bg-slate-100 rounded-lg"
                  data-testid={`sphere-item-${sphere.id}`}
                >
                  <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
                  
                  {editingSphereId === sphere.id ? (
                    <Input
                      value={editingSphereValue}
                      onChange={(e) => setEditingSphereValue(e.target.value)}
                      onBlur={() => saveSphereName(sphere.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveSphereName(sphere.id);
                        if (e.key === "Escape") setEditingSphereId(null);
                      }}
                      autoFocus
                      className="flex-1 h-8 text-sm"
                      style={{ fontSize: '16px' }}
                    />
                  ) : (
                    <span className="flex-1 text-sm font-medium truncate">{sphere.name}</span>
                  )}
                  
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {indicators.filter((i) => i.sphere_id === sphere.id).length} шт
                  </span>
                  
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => startEditingSphere(sphere)}
                    data-testid={`edit-sphere-${sphere.id}`}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                  
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" data-testid={`delete-sphere-${sphere.id}`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Удалить сферу?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Все показатели в этой сфере будут удалены.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={() => deleteSphere(sphere.id)}>
                          Удалить
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ))}
              
              {spheres.length === 0 && (
                <p className="text-center text-muted-foreground text-sm py-4">Нет сфер</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Indicators Management */}
        <Card data-testid="indicators-settings">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Показатели</CardTitle>
            <CardDescription className="text-xs">Настройка показателей</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Add new indicator */}
            <Dialog>
              <DialogTrigger asChild>
                <Button className="w-full h-9" data-testid="add-indicator-trigger">
                  <Plus className="w-4 h-4 mr-1" />
                  Добавить показатель
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Новый показатель</DialogTitle>
                  <DialogDescription>Заполните данные показателя</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Название</Label>
                    <Input
                      placeholder="Например: Тренировки"
                      value={newIndicator.name}
                      onChange={(e) => setNewIndicator({ ...newIndicator, name: e.target.value })}
                      className="h-9"
                      style={{ fontSize: '16px' }}
                      data-testid="new-indicator-name"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Сфера</Label>
                    <select
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                      value={newIndicator.sphere_id}
                      onChange={(e) => setNewIndicator({ ...newIndicator, sphere_id: e.target.value })}
                      data-testid="new-indicator-sphere"
                    >
                      <option value="">Выберите сферу</option>
                      {spheres.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Примечание</Label>
                    <Textarea
                      placeholder="Как считать показатель"
                      value={newIndicator.note}
                      onChange={(e) => setNewIndicator({ ...newIndicator, note: e.target.value })}
                      className="min-h-[60px] text-sm"
                      data-testid="new-indicator-note"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Единицы</Label>
                      <Input
                        placeholder="шт, часы..."
                        value={newIndicator.unit}
                        onChange={(e) => setNewIndicator({ ...newIndicator, unit: e.target.value })}
                        className="h-9"
                        style={{ fontSize: '16px' }}
                        data-testid="new-indicator-unit"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Годовая цель</Label>
                      <Input
                        type="number"
                        value={newIndicator.yearly_goal}
                        onChange={(e) =>
                          setNewIndicator({ ...newIndicator, yearly_goal: parseFloat(e.target.value) || 0 })
                        }
                        className="h-9"
                        style={{ fontSize: '16px' }}
                        data-testid="new-indicator-goal"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Шаги ввода (через пробел, например: 0.1 0.5 1 5)</Label>
                    <Input
                      placeholder="0.1 0.5 1 5 10"
                      value={newIndicator.quick_steps}
                      onChange={(e) => handleQuickStepsChange(e.target.value, setNewIndicator)}
                      className="h-9"
                      style={{ fontSize: '16px' }}
                      data-testid="new-indicator-steps"
                    />
                  </div>
                </div>
                <DialogFooter className="gap-2">
                  <DialogClose asChild>
                    <Button variant="outline" size="sm">Отмена</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button onClick={createIndicator} size="sm" data-testid="create-indicator-btn">
                      Создать
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Separator />

            {/* Indicators list grouped by sphere */}
            {spheres.map((sphere) => {
              const sphereIndicators = indicators.filter((i) => i.sphere_id === sphere.id);
              if (sphereIndicators.length === 0) return null;

              return (
                <div key={sphere.id} className="space-y-1.5">
                  <h3 className="font-medium text-xs text-muted-foreground">{sphere.name}</h3>
                  {sphereIndicators.map((indicator) => (
                    <div
                      key={indicator.id}
                      className="flex items-center gap-2 p-2.5 bg-slate-100 rounded-lg"
                      data-testid={`indicator-item-${indicator.id}`}
                    >
                      <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
                      
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{indicator.name}</div>
                        <div className="text-xs text-muted-foreground">
                          Цель: {indicator.yearly_goal} {indicator.unit}
                        </div>
                      </div>
                      
                      {/* Edit indicator dialog */}
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8" data-testid={`edit-indicator-${indicator.id}`}>
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
                          <DialogHeader>
                            <DialogTitle>Редактировать</DialogTitle>
                            <DialogDescription>{indicator.name}</DialogDescription>
                          </DialogHeader>
                          <EditIndicatorForm
                            indicator={indicator}
                            onSave={(data) => updateIndicator(indicator.id, data)}
                            normalizeQuickStepsInput={normalizeQuickStepsInput}
                            parseQuickSteps={parseQuickSteps}
                          />
                        </DialogContent>
                      </Dialog>
                      
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" data-testid={`delete-indicator-${indicator.id}`}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Удалить показатель?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Данные будут удалены безвозвратно.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Отмена</AlertDialogCancel>
                            <AlertDialogAction onClick={() => deleteIndicator(indicator.id)}>
                              Удалить
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  ))}
                </div>
              );
            })}
            
            {indicators.length === 0 && (
              <p className="text-center text-muted-foreground text-sm py-4">Нет показателей</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// Edit indicator form component
function EditIndicatorForm({ indicator, onSave, normalizeQuickStepsInput, parseQuickSteps }) {
  const [formData, setFormData] = useState({
    name: indicator.name,
    note: indicator.note || "",
    unit: indicator.unit || "",
    yearly_goal: indicator.yearly_goal,
    quick_steps: indicator.quick_steps.join(" "),
  });

  const handleQuickStepsChange = (value) => {
    const normalized = normalizeQuickStepsInput(value);
    setFormData((prev) => ({ ...prev, quick_steps: normalized }));
  };

  const handleSave = () => {
    const quickStepsArray = parseQuickSteps(formData.quick_steps);
    if (quickStepsArray.length === 0) {
      toast.error("Добавьте хотя бы один шаг");
      return;
    }
    onSave({
      name: formData.name,
      note: formData.note,
      unit: formData.unit,
      yearly_goal: formData.yearly_goal,
      quick_steps: quickStepsArray,
    });
  };

  return (
    <>
      <div className="space-y-3">
        <div className="space-y-1">
          <Label className="text-xs">Название</Label>
          <Input
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="h-9"
            style={{ fontSize: '16px' }}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Примечание</Label>
          <Textarea
            value={formData.note}
            onChange={(e) => setFormData({ ...formData, note: e.target.value })}
            className="min-h-[60px] text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Единицы</Label>
            <Input
              value={formData.unit}
              onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
              className="h-9"
              style={{ fontSize: '16px' }}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Годовая цель</Label>
            <Input
              type="number"
              value={formData.yearly_goal}
              onChange={(e) => setFormData({ ...formData, yearly_goal: parseFloat(e.target.value) || 0 })}
              className="h-9"
              style={{ fontSize: '16px' }}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Шаги ввода (через пробел)</Label>
          <Input
            value={formData.quick_steps}
            onChange={(e) => handleQuickStepsChange(e.target.value)}
            className="h-9"
            style={{ fontSize: '16px' }}
          />
        </div>
      </div>
      <DialogFooter className="gap-2">
        <DialogClose asChild>
          <Button variant="outline" size="sm">Отмена</Button>
        </DialogClose>
        <DialogClose asChild>
          <Button onClick={handleSave} size="sm">Сохранить</Button>
        </DialogClose>
      </DialogFooter>
    </>
  );
}
