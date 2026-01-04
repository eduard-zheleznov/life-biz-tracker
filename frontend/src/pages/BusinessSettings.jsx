import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API, useAuth, useWorkspace } from "../App";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { Separator } from "../components/ui/separator";
import { Switch } from "../components/ui/switch";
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
  Users,
  Building2,
  Calculator,
  Info,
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

const UNIT_OPTIONS = ["Часы", "Минуты", "Штуки", "Дни", "Деньги", "Рубли", "%"];
const PERIOD_OPTIONS = [
  { value: "year", label: "До конца года" },
  { value: "quarter", label: "До конца квартала" },
  { value: "month", label: "До конца месяца" },
  { value: "week", label: "До конца недели" },
  { value: "custom", label: "Вписать своё (дни)" },
];

// Sortable Sphere Item Component
function SortableSphereItem({ sphere, indicators, onEdit, onDelete, editingSphereId, editingSphereValue, setEditingSphereValue, saveSphereName }) {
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

// Sortable Indicator Item Component
function SortableIndicatorItem({ indicator, onDelete }) {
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
      className="flex items-center gap-2 p-2 bg-white rounded-lg border border-border/50"
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing touch-none"
      >
        <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-medium truncate">{indicator.name}</span>
          {indicator.input_type === "formula" && (
            <Calculator className="w-3 h-3 text-blue-500 shrink-0" />
          )}
        </div>
        <div className="text-xs text-muted-foreground">
          {indicator.yearly_goal > 0 && `Цель: ${indicator.yearly_goal} ${indicator.unit}`}
          {indicator.reference_value && ` | Реф: ${indicator.reference_value}`}
        </div>
      </div>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive shrink-0">
            <Trash2 className="w-4 h-4" />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить показатель?</AlertDialogTitle>
            <AlertDialogDescription>
              Это действие нельзя отменить.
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

export default function BusinessSettings() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { businessId, businesses, loadBusinesses } = useWorkspace();
  
  const [spheres, setSpheres] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingSphereId, setEditingSphereId] = useState(null);
  const [editingSphereValue, setEditingSphereValue] = useState("");
  const [newSphere, setNewSphere] = useState({ name: "" });
  const [newMemberUsername, setNewMemberUsername] = useState("");
  
  const [newIndicator, setNewIndicator] = useState({
    name: "",
    sphere_id: "",
    note: "",
    unit: "Штуки",
    customUnit: "",
    yearly_goal: 0,
    goal_period: "year",
    goal_period_days: null,
    quick_steps: "1 5 10 50 100",
    input_type: "manual",
    formula: "",
    formula_indicators: [],
    reference_value: null,
    reference_type: null,
  });

  const currentBusiness = businesses.find(b => b.id === businessId);

  const fetchData = useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    
    try {
      const [spheresRes, indicatorsRes, membersRes] = await Promise.all([
        axios.get(`${API}/spheres?workspace=business&business_id=${businessId}`),
        axios.get(`${API}/indicators?workspace=business&business_id=${businessId}`),
        axios.get(`${API}/businesses/${businessId}/members`),
      ]);
      setSpheres(spheresRes.data);
      setIndicators(indicatorsRes.data);
      setMembers(membersRes.data);
    } catch (error) {
      toast.error("Ошибка загрузки данных");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadBusinesses().then(() => fetchData());
  }, []);

  useEffect(() => {
    if (businessId) {
      fetchData();
    }
  }, [businessId, fetchData]);

  const parseQuickSteps = (str) => {
    return str
      .replace(/,/g, '.')
      .split(/\s+/)
      .map((v) => parseFloat(v.trim()))
      .filter((v) => !isNaN(v) && v > 0);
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
        workspace: "business",
        business_id: businessId,
      });
      setSpheres([...spheres, res.data]);
      setNewSphere({ name: "" });
      toast.success("Сфера создана");
    } catch (error) {
      toast.error("Ошибка создания");
    }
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
    const unit = newIndicator.unit === "custom" ? newIndicator.customUnit : newIndicator.unit;
    
    try {
      const payload = {
        name: newIndicator.name,
        sphere_id: newIndicator.sphere_id,
        note: newIndicator.note,
        unit: unit,
        yearly_goal: newIndicator.yearly_goal || 0,
        goal_period: newIndicator.goal_period,
        goal_period_days: newIndicator.goal_period === "custom" ? newIndicator.goal_period_days : null,
        quick_steps: quickStepsArray.length > 0 ? quickStepsArray : [1, 5, 10],
        order: indicators.filter((i) => i.sphere_id === newIndicator.sphere_id).length,
        input_type: newIndicator.input_type,
        formula: newIndicator.input_type === "formula" ? newIndicator.formula : null,
        formula_indicators: newIndicator.input_type === "formula" ? newIndicator.formula_indicators : [],
        reference_value: newIndicator.reference_value,
        reference_type: newIndicator.reference_type,
      };
      
      const res = await axios.post(`${API}/indicators`, payload);
      setIndicators([...indicators, res.data]);
      setNewIndicator({
        name: "",
        sphere_id: "",
        note: "",
        unit: "Штуки",
        customUnit: "",
        yearly_goal: 0,
        goal_period: "year",
        goal_period_days: null,
        quick_steps: "1 5 10 50 100",
        input_type: "manual",
        formula: "",
        formula_indicators: [],
        reference_value: null,
        reference_type: null,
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

  // Members management
  const addMember = async () => {
    if (!newMemberUsername.trim()) {
      toast.error("Введите логин пользователя");
      return;
    }
    try {
      const res = await axios.post(`${API}/businesses/${businessId}/members`, {
        username: newMemberUsername,
        permissions: {},
      });
      setMembers([...members, res.data]);
      setNewMemberUsername("");
      toast.success("Участник добавлен");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Ошибка добавления");
    }
  };

  const removeMember = async (memberId) => {
    try {
      await axios.delete(`${API}/businesses/${businessId}/members/${memberId}`);
      setMembers(members.filter((m) => m.id !== memberId));
      toast.success("Участник удалён");
    } catch (error) {
      toast.error("Ошибка удаления");
    }
  };

  // Build formula with indicator selection
  const addIndicatorToFormula = (indId, indName) => {
    const placeholder = `{${indId}}`;
    const newFormula = newIndicator.formula + (newIndicator.formula ? " " : "") + placeholder;
    const newFormulaIndicators = [...newIndicator.formula_indicators];
    if (!newFormulaIndicators.includes(indId)) {
      newFormulaIndicators.push(indId);
    }
    setNewIndicator({
      ...newIndicator,
      formula: newFormula,
      formula_indicators: newFormulaIndicators,
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!businessId) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Выберите бизнес</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-8" data-testid="business-settings">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/80 backdrop-blur-lg border-b border-border/50">
        <div className="max-w-4xl mx-auto px-3 py-2.5 flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full h-9 w-9"
            onClick={() => navigate("/business")}
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-base font-bold">Настройки: {currentBusiness?.name}</h1>
            <p className="text-xs text-muted-foreground">Бизнес-трекер</p>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-3 py-4 space-y-4">
        
        {/* Team Members */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="w-4 h-4" />
              Участники команды
            </CardTitle>
            <CardDescription className="text-xs">
              Добавьте пользователей для совместной работы
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder="Логин пользователя"
                value={newMemberUsername}
                onChange={(e) => setNewMemberUsername(e.target.value)}
                className="flex-1"
                style={{ fontSize: '16px' }}
              />
              <Button onClick={addMember} size="sm">
                <Plus className="w-4 h-4 mr-1" />
                Добавить
              </Button>
            </div>
            
            <div className="space-y-2">
              {members.map((member) => (
                <div key={member.id} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                  <div>
                    <div className="text-sm font-medium">{member.username}</div>
                    <div className="text-xs text-muted-foreground">
                      {member.role === "owner" ? "Владелец" : "Участник"}
                    </div>
                  </div>
                  {member.role !== "owner" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => removeMember(member.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Spheres */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Сферы бизнеса</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder="Название сферы"
                value={newSphere.name}
                onChange={(e) => setNewSphere({ name: e.target.value })}
                className="flex-1"
                style={{ fontSize: '16px' }}
                onKeyDown={(e) => e.key === "Enter" && createSphere()}
              />
              <Button onClick={createSphere} size="sm">
                <Plus className="w-4 h-4" />
              </Button>
            </div>

            <div className="space-y-1.5">
              {spheres.map((sphere) => (
                <div
                  key={sphere.id}
                  className="flex items-center gap-2 p-2 bg-slate-100 rounded-lg"
                >
                  <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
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
                      onClick={() => {
                        setEditingSphereId(sphere.id);
                        setEditingSphereValue(sphere.name);
                      }}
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
                        <AlertDialogAction onClick={() => deleteSphere(sphere.id)}>
                          Удалить
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Indicators */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Показатели</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Dialog>
              <DialogTrigger asChild>
                <Button className="w-full" variant="outline">
                  <Plus className="w-4 h-4 mr-2" />
                  Добавить показатель
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Новый показатель</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Название</Label>
                    <Input
                      placeholder="Например: Количество лидов"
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
                    <Label className="text-xs">Тип ввода</Label>
                    <Select
                      value={newIndicator.input_type}
                      onValueChange={(v) => setNewIndicator({ ...newIndicator, input_type: v })}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="manual">Ручной ввод</SelectItem>
                        <SelectItem value="formula">Формула (расчёт из других показателей)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {newIndicator.input_type === "formula" && (
                    <div className="space-y-2 p-3 bg-blue-50 rounded-lg">
                      <Label className="text-xs flex items-center gap-1">
                        <Calculator className="w-3 h-3" />
                        Формула
                      </Label>
                      <Textarea
                        placeholder="Например: {id1} / {id2} * 100"
                        value={newIndicator.formula}
                        onChange={(e) => setNewIndicator({ ...newIndicator, formula: e.target.value })}
                        className="h-20"
                        style={{ fontSize: '14px' }}
                      />
                      <div className="text-xs text-muted-foreground">
                        Используйте + - * / и скобки. Нажмите на показатель ниже чтобы добавить его в формулу.
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {indicators.map((ind) => (
                          <button
                            key={ind.id}
                            onClick={() => addIndicatorToFormula(ind.id, ind.name)}
                            className="text-xs px-2 py-1 bg-white rounded border hover:bg-slate-50"
                          >
                            {ind.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {newIndicator.input_type === "manual" && (
                    <>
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
                          <Label className="text-xs">Цель</Label>
                          <Input
                            type="number"
                            placeholder="0"
                            value={newIndicator.yearly_goal || ""}
                            onChange={(e) => setNewIndicator({ ...newIndicator, yearly_goal: parseFloat(e.target.value) || 0 })}
                            className="h-9"
                            style={{ fontSize: '16px' }}
                          />
                        </div>
                      </div>

                      {/* Period selection - required */}
                      <div className="space-y-1">
                        <Label className="text-xs">Период цели <span className="text-red-500">*</span></Label>
                        <Select
                          value={newIndicator.goal_period}
                          onValueChange={(v) => setNewIndicator({ ...newIndicator, goal_period: v })}
                        >
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="Выберите период" />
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
                        <Label className="text-xs">Быстрый ввод (через пробел)</Label>
                        <Input
                          placeholder="1 5 10 50 100"
                          value={newIndicator.quick_steps}
                          onChange={(e) => setNewIndicator({ ...newIndicator, quick_steps: e.target.value })}
                          className="h-9"
                          style={{ fontSize: '16px' }}
                        />
                      </div>
                    </>
                  )}

                  {/* Reference value for comparison */}
                  <div className="space-y-2 p-3 bg-slate-50 rounded-lg">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Референсное значение (необязательно)</Label>
                      {(newIndicator.reference_value || newIndicator.reference_type) && (
                        <button
                          type="button"
                          onClick={() => setNewIndicator({ ...newIndicator, reference_value: null, reference_type: null })}
                          className="text-xs text-red-500 hover:text-red-700"
                        >
                          Очистить
                        </button>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground mb-2">
                      Для сравнения с эталоном вместо достижения цели
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="number"
                        placeholder="Значение"
                        value={newIndicator.reference_value || ""}
                        onChange={(e) => setNewIndicator({ 
                          ...newIndicator, 
                          reference_value: e.target.value ? parseFloat(e.target.value) : null 
                        })}
                        className="h-9"
                        style={{ fontSize: '16px' }}
                      />
                      <Select
                        value={newIndicator.reference_type || "none"}
                        onValueChange={(v) => setNewIndicator({ ...newIndicator, reference_type: v === "none" ? null : v })}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue placeholder="Тип" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Не выбрано</SelectItem>
                          <SelectItem value="higher_better">Чем больше, тем лучше</SelectItem>
                          <SelectItem value="lower_better">Чем меньше, тем лучше</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Примечание</Label>
                    <Textarea
                      placeholder="Например, вы можете написать примечание о том, как правильно считать этот показатель."
                      value={newIndicator.note}
                      onChange={(e) => setNewIndicator({ ...newIndicator, note: e.target.value })}
                      className="min-h-[80px]"
                      style={{ fontSize: '16px' }}
                    />
                  </div>
                </div>
                <DialogFooter className="gap-2">
                  <DialogClose asChild>
                    <Button variant="outline" size="sm">Отмена</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button onClick={createIndicator} size="sm">Создать</Button>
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
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-medium truncate">{indicator.name}</span>
                          {indicator.input_type === "formula" && (
                            <Calculator className="w-3 h-3 text-blue-500 shrink-0" />
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {indicator.input_type === "formula" 
                            ? "Формула" 
                            : `Цель: ${indicator.yearly_goal} ${indicator.unit}`
                          }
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
                            allIndicators={indicators}
                            onSave={(data) => updateIndicator(indicator.id, data)}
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

function EditIndicatorForm({ indicator, allIndicators, onSave }) {
  const [formData, setFormData] = useState({
    name: indicator.name,
    note: indicator.note || "",
    unit: indicator.unit,
    yearly_goal: indicator.yearly_goal,
    goal_period: indicator.goal_period || "year",
    goal_period_days: indicator.goal_period_days,
    quick_steps: indicator.quick_steps?.join(" ") || "1 5 10",
    input_type: indicator.input_type || "manual",
    formula: indicator.formula || "",
    formula_indicators: indicator.formula_indicators || [],
    reference_value: indicator.reference_value,
    reference_type: indicator.reference_type,
  });

  const parseQuickSteps = (str) => {
    return str
      .replace(/,/g, '.')
      .split(/\s+/)
      .map((v) => parseFloat(v.trim()))
      .filter((v) => !isNaN(v) && v > 0);
  };

  const addIndicatorToFormula = (indId) => {
    const placeholder = `{${indId}}`;
    const newFormula = formData.formula + (formData.formula ? " " : "") + placeholder;
    const newFormulaIndicators = [...formData.formula_indicators];
    if (!newFormulaIndicators.includes(indId)) {
      newFormulaIndicators.push(indId);
    }
    setFormData({
      ...formData,
      formula: newFormula,
      formula_indicators: newFormulaIndicators,
    });
  };

  const handleSave = () => {
    const quickStepsArray = parseQuickSteps(formData.quick_steps);
    
    onSave({
      name: formData.name,
      note: formData.note,
      unit: formData.unit,
      yearly_goal: formData.yearly_goal,
      goal_period: formData.goal_period,
      goal_period_days: formData.goal_period === "custom" ? formData.goal_period_days : null,
      quick_steps: quickStepsArray.length > 0 ? quickStepsArray : [1, 5, 10],
      input_type: formData.input_type,
      formula: formData.input_type === "formula" ? formData.formula : null,
      formula_indicators: formData.input_type === "formula" ? formData.formula_indicators : [],
      reference_value: formData.reference_value,
      reference_type: formData.reference_type,
    });
  };

  // Filter out current indicator from formula options
  const availableIndicators = allIndicators.filter(i => i.id !== indicator.id);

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
          <Label className="text-xs">Тип ввода</Label>
          <Select
            value={formData.input_type}
            onValueChange={(v) => setFormData({ ...formData, input_type: v })}
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="manual">Ручной ввод</SelectItem>
              <SelectItem value="formula">Формула</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {formData.input_type === "formula" && (
          <div className="space-y-2 p-3 bg-blue-50 rounded-lg">
            <Label className="text-xs flex items-center gap-1">
              <Calculator className="w-3 h-3" />
              Формула
            </Label>
            <Textarea
              value={formData.formula}
              onChange={(e) => setFormData({ ...formData, formula: e.target.value })}
              className="h-20"
              style={{ fontSize: '14px' }}
            />
            <div className="flex flex-wrap gap-1">
              {availableIndicators.map((ind) => (
                <button
                  key={ind.id}
                  onClick={() => addIndicatorToFormula(ind.id)}
                  className="text-xs px-2 py-1 bg-white rounded border hover:bg-slate-50"
                >
                  {ind.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {formData.input_type === "manual" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Единица</Label>
                <Input
                  value={formData.unit}
                  onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                  className="h-9"
                  style={{ fontSize: '16px' }}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Цель</Label>
                <Input
                  type="number"
                  placeholder="0"
                  value={formData.yearly_goal || ""}
                  onChange={(e) => setFormData({ ...formData, yearly_goal: parseFloat(e.target.value) || 0 })}
                  className="h-9"
                  style={{ fontSize: '16px' }}
                />
              </div>
            </div>

            {/* Period selection */}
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
                  <SelectItem value="year">До конца года</SelectItem>
                  <SelectItem value="quarter">До конца квартала</SelectItem>
                  <SelectItem value="month">До конца месяца</SelectItem>
                  <SelectItem value="week">До конца недели</SelectItem>
                  <SelectItem value="custom">Свой период (дни)</SelectItem>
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
              <Label className="text-xs">Быстрый ввод</Label>
              <Input
                value={formData.quick_steps}
                onChange={(e) => setFormData({ ...formData, quick_steps: e.target.value })}
                className="h-9"
                style={{ fontSize: '16px' }}
              />
            </div>
          </>
        )}

        <div className="space-y-2 p-3 bg-slate-50 rounded-lg">
          <div className="flex items-center justify-between">
            <Label className="text-xs">Референсное значение</Label>
            {(formData.reference_value || formData.reference_type) && (
              <button
                type="button"
                onClick={() => setFormData({ ...formData, reference_value: null, reference_type: null })}
                className="text-xs text-red-500 hover:text-red-700"
              >
                Очистить
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="number"
              placeholder="Значение"
              value={formData.reference_value || ""}
              onChange={(e) => setFormData({ 
                ...formData, 
                reference_value: e.target.value ? parseFloat(e.target.value) : null 
              })}
              className="h-9"
              style={{ fontSize: '16px' }}
            />
            <Select
              value={formData.reference_type || "none"}
              onValueChange={(v) => setFormData({ ...formData, reference_type: v === "none" ? null : v })}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Тип" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Не выбрано</SelectItem>
                <SelectItem value="higher_better">Больше = лучше</SelectItem>
                <SelectItem value="lower_better">Меньше = лучше</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs">Примечание</Label>
          <Textarea
            placeholder="Например, вы можете написать примечание о том, как правильно считать этот показатель."
            value={formData.note}
            onChange={(e) => setFormData({ ...formData, note: e.target.value })}
            className="min-h-[80px]"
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
