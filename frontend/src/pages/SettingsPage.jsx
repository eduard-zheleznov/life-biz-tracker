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
import { Switch } from "../components/ui/switch";
import { Checkbox } from "../components/ui/checkbox";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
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
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

const UNIT_OPTIONS = ["Часы", "Минуты", "Штуки", "Дни", "Деньги"];
const PERIOD_OPTIONS = [
  { value: "year", label: "До конца года" },
  { value: "quarter", label: "До конца квартала" },
  { value: "month", label: "До конца месяца" },
  { value: "week", label: "До конца недели" },
  { value: "custom", label: "Вписать своё (дни)" },
];
const NOTIFICATION_TIMES = ["06:00", "09:00", "12:00", "14:00", "18:00", "20:00", "22:00"];

// Sortable Sphere Item for Life Tracker
function SortableLifeSphereItem({ sphere, indicators, onEdit, onDelete, editingSphereId, editingSphereValue, setEditingSphereValue, saveSphereName }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: sphere.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-2 p-2 bg-slate-100 rounded-lg"
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing touch-none"
      >
        <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
      </button>
      {editingSphereId === sphere.id ? (
        <Input
          value={editingSphereValue}
          onChange={(e) => setEditingSphereValue(e.target.value)}
          onBlur={() => saveSphereName(sphere.id)}
          onKeyDown={(e) => e.key === "Enter" && saveSphereName(sphere.id)}
          autoFocus
          className="flex-1 h-8"
          style={{ fontSize: '16px' }}
        />
      ) : (
        <span
          className="flex-1 text-sm cursor-pointer"
          onClick={() => onEdit(sphere)}
        >
          {sphere.name}
        </span>
      )}
      <span className="text-xs text-muted-foreground">
        {indicators.filter((i) => i.sphere_id === sphere.id).length}
      </span>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive">
            <Trash2 className="w-4 h-4" />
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
            <AlertDialogAction onClick={() => onDelete(sphere.id)}>
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// Sortable Indicator Item for Life Tracker
function SortableLifeIndicatorItem({ indicator, onDelete, onUpdate, allIndicators }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: indicator.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-2 p-2.5 bg-slate-100 rounded-lg"
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing touch-none"
      >
        <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
      </button>
      
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium truncate block">{indicator.name}</span>
        <span className="text-xs text-muted-foreground">
          Цель: {indicator.yearly_goal} {indicator.unit}
        </span>
      </div>
      
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <Edit2 className="w-3.5 h-3.5" />
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Редактировать</DialogTitle>
            <DialogDescription>{indicator.name}</DialogDescription>
          </DialogHeader>
          <EditLifeIndicatorForm
            indicator={indicator}
            onSave={(data) => onUpdate(indicator.id, data)}
          />
        </DialogContent>
      </Dialog>
      
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive">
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
            <AlertDialogAction onClick={() => onDelete(indicator.id)}>
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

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
    unit: "Штуки",
    customUnit: "",
    yearly_goal: 100,
    goal_period: "year",
    goal_period_days: null,
    quick_steps: "0.1 0.5 1 5 10",
  });
  const [telegramChatId, setTelegramChatId] = useState("");
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [notificationSettings, setNotificationSettings] = useState({
    enabled: true,
    times: ["09:00"],
    statuses: ["red"],
  });

  const fetchData = useCallback(async () => {
    try {
      const [spheresRes, indicatorsRes, notifRes] = await Promise.all([
        axios.get(`${API}/spheres`),
        axios.get(`${API}/indicators`),
        axios.get(`${API}/notification-settings`),
      ]);
      setSpheres(spheresRes.data);
      setIndicators(indicatorsRes.data);
      setNotificationSettings(notifRes.data);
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

  const normalizeQuickStepsInput = (value) => {
    return value.replace(/,/g, '.');
  };

  const parseQuickSteps = (str) => {
    const normalized = normalizeQuickStepsInput(str);
    return normalized
      .split(/\s+/)
      .map((v) => parseFloat(v.trim()))
      .filter((v) => !isNaN(v) && v > 0);
  };

  const handleQuickStepsChange = (value, setter, field = 'quick_steps') => {
    const normalized = normalizeQuickStepsInput(value);
    if (typeof setter === 'function') {
      setter((prev) => ({ ...prev, [field]: normalized }));
    }
  };

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Handle sphere drag end
  const handleSphereDragEnd = async (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = spheres.findIndex((s) => s.id === active.id);
    const newIndex = spheres.findIndex((s) => s.id === over.id);

    const newSpheres = arrayMove(spheres, oldIndex, newIndex);
    setSpheres(newSpheres);

    // Update order on server
    try {
      const items = newSpheres.map((s, i) => ({ id: s.id, order: i }));
      await axios.post(`${API}/spheres/reorder`, { items });
    } catch (error) {
      toast.error("Ошибка сохранения порядка");
      fetchData();
    }
  };

  // Handle indicator drag end
  const handleIndicatorDragEnd = async (event, sphereId) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const sphereIndicators = indicators.filter((i) => i.sphere_id === sphereId);
    const oldIndex = sphereIndicators.findIndex((i) => i.id === active.id);
    const newIndex = sphereIndicators.findIndex((i) => i.id === over.id);

    const newSphereIndicators = arrayMove(sphereIndicators, oldIndex, newIndex);
    
    // Update local state
    const otherIndicators = indicators.filter((i) => i.sphere_id !== sphereId);
    setIndicators([...otherIndicators, ...newSphereIndicators]);

    // Update order on server
    try {
      const items = newSphereIndicators.map((ind, i) => ({ id: ind.id, order: i }));
      await axios.post(`${API}/indicators/reorder`, { items });
    } catch (error) {
      toast.error("Ошибка сохранения порядка");
      fetchData();
    }
  };

  // Notification settings
  const updateNotificationSettings = async (newSettings) => {
    try {
      await axios.put(`${API}/notification-settings`, newSettings);
      setNotificationSettings(newSettings);
    } catch (error) {
      toast.error("Ошибка сохранения");
    }
  };

  const toggleNotificationTime = (time) => {
    const times = notificationSettings.times.includes(time)
      ? notificationSettings.times.filter(t => t !== time)
      : [...notificationSettings.times, time];
    updateNotificationSettings({ ...notificationSettings, times });
  };

  const toggleNotificationStatus = (status) => {
    const statuses = notificationSettings.statuses.includes(status)
      ? notificationSettings.statuses.filter(s => s !== status)
      : [...notificationSettings.statuses, status];
    updateNotificationSettings({ ...notificationSettings, statuses });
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
      toast.error("Добавьте хотя бы один вариант быстрого ввода");
      return;
    }
    
    const unit = newIndicator.unit === "custom" ? newIndicator.customUnit : newIndicator.unit;
    
    try {
      const res = await axios.post(`${API}/indicators`, {
        name: newIndicator.name,
        sphere_id: newIndicator.sphere_id,
        note: newIndicator.note,
        unit: unit,
        yearly_goal: newIndicator.yearly_goal,
        goal_period: newIndicator.goal_period,
        goal_period_days: newIndicator.goal_period === "custom" ? newIndicator.goal_period_days : null,
        quick_steps: quickStepsArray,
        order: indicators.filter((i) => i.sphere_id === newIndicator.sphere_id).length,
      });
      setIndicators([...indicators, res.data]);
      setNewIndicator({
        name: "",
        sphere_id: "",
        note: "",
        unit: "Штуки",
        customUnit: "",
        yearly_goal: 100,
        goal_period: "year",
        goal_period_days: null,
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
              Уведомления в Telegram
            </CardTitle>
            <CardDescription className="text-xs">
              Получайте уведомления о показателях
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Telegram connection */}
            <div className="space-y-2">
              <div className="flex flex-col gap-2">
                <div className="flex gap-2 flex-wrap">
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
                    placeholder="Chat ID"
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

            {user?.telegram_chat_id && (
              <>
                <Separator />
                
                {/* Notification enabled toggle */}
                <div className="flex items-center justify-between">
                  <Label className="text-sm">Уведомления включены</Label>
                  <Switch
                    checked={notificationSettings.enabled}
                    onCheckedChange={(checked) => updateNotificationSettings({
                      ...notificationSettings,
                      enabled: checked
                    })}
                  />
                </div>

                {/* Notification times */}
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">Время уведомлений</Label>
                  <div className="flex flex-wrap gap-1">
                    {NOTIFICATION_TIMES.map((time) => (
                      <button
                        key={time}
                        onClick={() => toggleNotificationTime(time)}
                        className={`px-2 py-1 text-xs rounded-full transition-colors ${
                          notificationSettings.times.includes(time)
                            ? "bg-primary text-primary-foreground"
                            : "bg-slate-100 hover:bg-slate-200"
                        }`}
                      >
                        {time}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Notification statuses */}
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">О каких статусах уведомлять</Label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => toggleNotificationStatus("red")}
                      className={`px-3 py-1.5 text-xs rounded-full flex items-center gap-1 transition-colors ${
                        notificationSettings.statuses.includes("red")
                          ? "bg-rose-500 text-white"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      🔴 Критично
                    </button>
                    <button
                      onClick={() => toggleNotificationStatus("yellow")}
                      className={`px-3 py-1.5 text-xs rounded-full flex items-center gap-1 transition-colors ${
                        notificationSettings.statuses.includes("yellow")
                          ? "bg-amber-500 text-white"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      🟡 Внимание
                    </button>
                    <button
                      onClick={() => toggleNotificationStatus("blue")}
                      className={`px-3 py-1.5 text-xs rounded-full flex items-center gap-1 transition-colors ${
                        notificationSettings.statuses.includes("blue")
                          ? "bg-blue-500 text-white"
                          : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      🔵 Выше нормы
                    </button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Spheres Management */}
        <Card data-testid="spheres-settings">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Сферы жизни</CardTitle>
            <CardDescription className="text-xs">Группировка показателей</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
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
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                  
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive">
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
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Сфера</Label>
                    <Select
                      value={newIndicator.sphere_id}
                      onValueChange={(v) => setNewIndicator({ ...newIndicator, sphere_id: v })}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Выберите сферу" />
                      </SelectTrigger>
                      <SelectContent>
                        {spheres.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Примечание</Label>
                    <Input
                      placeholder="Например напоминание себе о том, как считать показатель."
                      value={newIndicator.note}
                      onChange={(e) => setNewIndicator({ ...newIndicator, note: e.target.value })}
                      className="h-9"
                      style={{ fontSize: '16px' }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Единица измерения</Label>
                      <Select
                        value={newIndicator.unit}
                        onValueChange={(v) => setNewIndicator({ ...newIndicator, unit: v })}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {UNIT_OPTIONS.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {unit}
                            </SelectItem>
                          ))}
                          <SelectItem value="custom">Вписать своё</SelectItem>
                        </SelectContent>
                      </Select>
                      {newIndicator.unit === "custom" && (
                        <Input
                          placeholder="Своя единица"
                          value={newIndicator.customUnit}
                          onChange={(e) => setNewIndicator({ ...newIndicator, customUnit: e.target.value })}
                          className="h-9 mt-1"
                          style={{ fontSize: '16px' }}
                        />
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Цель (число)</Label>
                      <Input
                        type="number"
                        value={newIndicator.yearly_goal}
                        onChange={(e) => setNewIndicator({ ...newIndicator, yearly_goal: parseFloat(e.target.value) || 0 })}
                        className="h-9"
                        style={{ fontSize: '16px' }}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Период цели</Label>
                    <Select
                      value={newIndicator.goal_period}
                      onValueChange={(v) => setNewIndicator({ ...newIndicator, goal_period: v })}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PERIOD_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {newIndicator.goal_period === "custom" && (
                      <Input
                        type="number"
                        placeholder="Количество дней"
                        value={newIndicator.goal_period_days || ""}
                        onChange={(e) => setNewIndicator({ ...newIndicator, goal_period_days: parseInt(e.target.value) || null })}
                        className="h-9 mt-1"
                        style={{ fontSize: '16px' }}
                      />
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Варианты для быстрого ввода чисел (через пробел)</Label>
                    <Input
                      placeholder="0.1 0.5 1 5 10"
                      value={newIndicator.quick_steps}
                      onChange={(e) => handleQuickStepsChange(e.target.value, setNewIndicator)}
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
                    <Button onClick={createIndicator} size="sm">
                      Создать
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Separator />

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
                    >
                      <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
                      
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{indicator.name}</div>
                        <div className="text-xs text-muted-foreground">
                          Цель: {indicator.yearly_goal} {indicator.unit}
                        </div>
                      </div>
                      
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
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
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive">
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

function EditIndicatorForm({ indicator, onSave, normalizeQuickStepsInput, parseQuickSteps }) {
  const isCustomUnit = !["Часы", "Минуты", "Штуки", "Дни", "Деньги"].includes(indicator.unit);
  
  const [formData, setFormData] = useState({
    name: indicator.name,
    note: indicator.note || "",
    unit: isCustomUnit ? "custom" : indicator.unit,
    customUnit: isCustomUnit ? indicator.unit : "",
    yearly_goal: indicator.yearly_goal,
    goal_period: indicator.goal_period || "year",
    goal_period_days: indicator.goal_period_days,
    quick_steps: indicator.quick_steps.join(" "),
  });

  const handleQuickStepsChange = (value) => {
    const normalized = normalizeQuickStepsInput(value);
    setFormData((prev) => ({ ...prev, quick_steps: normalized }));
  };

  const handleSave = () => {
    const quickStepsArray = parseQuickSteps(formData.quick_steps);
    if (quickStepsArray.length === 0) {
      toast.error("Добавьте хотя бы один вариант");
      return;
    }
    
    const unit = formData.unit === "custom" ? formData.customUnit : formData.unit;
    
    onSave({
      name: formData.name,
      note: formData.note,
      unit: unit,
      yearly_goal: formData.yearly_goal,
      goal_period: formData.goal_period,
      goal_period_days: formData.goal_period === "custom" ? formData.goal_period_days : null,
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
          <Input
            value={formData.note}
            onChange={(e) => setFormData({ ...formData, note: e.target.value })}
            className="h-9"
            style={{ fontSize: '16px' }}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Единица измерения</Label>
            <Select
              value={formData.unit}
              onValueChange={(v) => setFormData({ ...formData, unit: v })}
            >
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["Часы", "Минуты", "Штуки", "Дни", "Деньги"].map((unit) => (
                  <SelectItem key={unit} value={unit}>
                    {unit}
                  </SelectItem>
                ))}
                <SelectItem value="custom">Вписать своё</SelectItem>
              </SelectContent>
            </Select>
            {formData.unit === "custom" && (
              <Input
                placeholder="Своя единица"
                value={formData.customUnit}
                onChange={(e) => setFormData({ ...formData, customUnit: e.target.value })}
                className="h-9 mt-1"
                style={{ fontSize: '16px' }}
              />
            )}
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Цель (число)</Label>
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
          <Label className="text-xs">Период цели</Label>
          <Select
            value={formData.goal_period}
            onValueChange={(v) => setFormData({ ...formData, goal_period: v })}
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[
                { value: "year", label: "До конца года" },
                { value: "quarter", label: "До конца квартала" },
                { value: "month", label: "До конца месяца" },
                { value: "week", label: "До конца недели" },
                { value: "custom", label: "Вписать своё (дни)" },
              ].map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {formData.goal_period === "custom" && (
            <Input
              type="number"
              placeholder="Количество дней"
              value={formData.goal_period_days || ""}
              onChange={(e) => setFormData({ ...formData, goal_period_days: parseInt(e.target.value) || null })}
              className="h-9 mt-1"
              style={{ fontSize: '16px' }}
            />
          )}
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Варианты для быстрого ввода чисел</Label>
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
