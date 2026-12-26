import { useState, useEffect } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { useAuth } from "../App";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "../components/ui/dialog";
import { Checkbox } from "../components/ui/checkbox";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import axios from "axios";
import { API } from "../App";

const ANIMATED_TITLE_WORDS = ["сфер жизни", "бизнеса"];

// Animated title component - cursor moves with text
function AnimatedTitle() {
  const [text, setText] = useState("сфер жизни");
  const [isDeleting, setIsDeleting] = useState(false);
  const [loopNum, setLoopNum] = useState(0);
  const [typingSpeed, setTypingSpeed] = useState(100);
  const [showCursor, setShowCursor] = useState(true);

  // Cursor blink effect
  useEffect(() => {
    const cursorInterval = setInterval(() => {
      setShowCursor(prev => !prev);
    }, 530);
    return () => clearInterval(cursorInterval);
  }, []);

  useEffect(() => {
    const handleTyping = () => {
      const i = loopNum % ANIMATED_TITLE_WORDS.length;
      const fullText = ANIMATED_TITLE_WORDS[i];

      setText(
        isDeleting
          ? fullText.substring(0, text.length - 1)
          : fullText.substring(0, text.length + 1)
      );

      setTypingSpeed(isDeleting ? 50 : 100);

      if (!isDeleting && text === fullText) {
        setTimeout(() => setIsDeleting(true), 2000);
      } else if (isDeleting && text === "") {
        setIsDeleting(false);
        setLoopNum(loopNum + 1);
      }
    };

    const timer = setTimeout(handleTyping, typingSpeed);
    return () => clearTimeout(timer);
  }, [text, isDeleting, loopNum, typingSpeed]);

  return (
    <span className="inline-flex items-baseline justify-center whitespace-pre">
      <span>Трекер </span>
      <span className="text-primary">{text}</span>
      <span 
        className={`text-primary transition-opacity duration-100 ${showCursor ? 'opacity-100' : 'opacity-0'}`}
      >|</span>
    </span>
  );
}

export default function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [loginData, setLoginData] = useState({ username: "", password: "" });
  const [registerData, setRegisterData] = useState({ 
    username: "", 
    password: "", 
    confirmPassword: "", 
    passwordHint: "",
    workspaces: ["life"]
  });
  const [resetData, setResetData] = useState({ 
    username: "", 
    hint: "", 
    oldPassword: "",
    newPassword: "", 
    confirmNewPassword: "",
    newPasswordHint: "" 
  });
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [resetStep, setResetStep] = useState(1); // 1: username, 2: verify old password, 3: set new password

  if (user) {
    return <Navigate to="/" />;
  }

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!loginData.username || !loginData.password) {
      toast.error("Заполните все поля");
      return;
    }
    setLoading(true);
    const result = await login(loginData.username, loginData.password);
    setLoading(false);
    if (result.success) {
      toast.success("Добро пожаловать!");
      navigate("/");
    } else {
      toast.error(result.error);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!registerData.username || !registerData.password) {
      toast.error("Заполните все поля");
      return;
    }
    if (registerData.password !== registerData.confirmPassword) {
      toast.error("Пароли не совпадают");
      return;
    }
    if (registerData.password.length < 4) {
      toast.error("Пароль должен быть не менее 4 символов");
      return;
    }
    if (registerData.workspaces.length === 0) {
      toast.error("Выберите хотя бы один кабинет");
      return;
    }
    setLoading(true);
    const result = await register(
      registerData.username, 
      registerData.password, 
      registerData.passwordHint,
      registerData.workspaces
    );
    setLoading(false);
    if (result.success) {
      toast.success("Аккаунт создан!");
      navigate("/");
    } else {
      toast.error(result.error);
    }
  };

  const toggleWorkspace = (workspace) => {
    const current = registerData.workspaces;
    if (current.includes(workspace)) {
      if (current.length > 1) {
        setRegisterData({ ...registerData, workspaces: current.filter(w => w !== workspace) });
      }
    } else {
      setRegisterData({ ...registerData, workspaces: [...current, workspace] });
    }
  };

  const loadPasswordHint = async () => {
    if (!resetData.username) {
      toast.error("Введите логин");
      return;
    }
    try {
      const res = await axios.get(`${API}/auth/password-hint/${resetData.username}`);
      setResetData({ ...resetData, hint: res.data.hint || "Подсказка не задана" });
      setResetStep(2); // Move to verify old password step
    } catch (error) {
      toast.error("Пользователь не найден");
    }
  };

  const verifyOldPassword = async () => {
    if (!resetData.oldPassword) {
      toast.error("Введите текущий пароль");
      return;
    }
    try {
      // Try to login with old password to verify
      await axios.post(`${API}/auth/login`, {
        username: resetData.username,
        password: resetData.oldPassword
      });
      setResetStep(3); // Move to set new password step
    } catch (error) {
      toast.error("Неверный пароль");
    }
  };

  const handleResetPassword = async () => {
    if (!resetData.newPassword) {
      toast.error("Введите новый пароль");
      return;
    }
    if (resetData.newPassword.length < 4) {
      toast.error("Пароль должен быть не менее 4 символов");
      return;
    }
    if (resetData.newPassword !== resetData.confirmNewPassword) {
      toast.error("Пароли не совпадают");
      return;
    }
    try {
      await axios.post(`${API}/auth/reset-password`, {
        username: resetData.username,
        new_password: resetData.newPassword,
        password_hint: resetData.newPasswordHint || resetData.hint
      });
      toast.success("Пароль изменён!");
      setShowResetDialog(false);
      setResetData({ username: "", hint: "", oldPassword: "", newPassword: "", confirmNewPassword: "", newPasswordHint: "" });
      setResetStep(1);
    } catch (error) {
      toast.error(error.response?.data?.detail || "Ошибка");
    }
  };

  const closeResetDialog = () => {
    setShowResetDialog(false);
    setResetData({ username: "", hint: "", oldPassword: "", newPassword: "", confirmNewPassword: "", newPasswordHint: "" });
    setResetStep(1);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <div className="absolute top-0 left-1/4 w-72 h-72 bg-gradient-to-br from-blue-100 to-green-100 rounded-full blur-3xl opacity-50" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 bg-gradient-to-br from-amber-100 to-rose-100 rounded-full blur-3xl opacity-50" />
      </div>

      <Card className="w-full max-w-sm shadow-lg border-border/50" data-testid="login-card">
        <CardHeader className="text-center pb-2">
          <div className="flex items-center justify-center gap-1 mb-2">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <div className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <div className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />
          </div>
          <CardTitle className="text-xl font-bold">
            <AnimatedTitle />
          </CardTitle>
          <CardDescription className="text-xs">Отслеживайте прогресс по показателям</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="login" className="w-full">
            <TabsList className="grid w-full grid-cols-2 mb-3">
              <TabsTrigger value="login" className="text-sm" data-testid="login-tab">Вход</TabsTrigger>
              <TabsTrigger value="register" className="text-sm" data-testid="register-tab">Регистрация</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="login-username" className="text-xs">Логин</Label>
                  <Input
                    id="login-username"
                    data-testid="login-username-input"
                    type="text"
                    placeholder="Введите логин"
                    value={loginData.username}
                    onChange={(e) => setLoginData({ ...loginData, username: e.target.value })}
                    className="h-9"
                    style={{ fontSize: '16px' }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="login-password" className="text-xs">Пароль</Label>
                  <Input
                    id="login-password"
                    data-testid="login-password-input"
                    type="password"
                    placeholder="Введите пароль"
                    value={loginData.password}
                    onChange={(e) => setLoginData({ ...loginData, password: e.target.value })}
                    className="h-9"
                    style={{ fontSize: '16px' }}
                  />
                </div>
                <Button 
                  type="submit" 
                  className="w-full rounded-full h-9" 
                  disabled={loading}
                  data-testid="login-submit-btn"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  Войти
                </Button>
                <Dialog open={showResetDialog} onOpenChange={closeResetDialog}>
                  <DialogTrigger asChild>
                    <button type="button" className="w-full text-xs text-muted-foreground hover:text-foreground text-center">
                      Забыли пароль?
                    </button>
                  </DialogTrigger>
                  <DialogContent className="max-w-sm">
                    <DialogHeader>
                      <DialogTitle>Восстановление пароля</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3">
                      {/* Step 1: Enter username */}
                      {resetStep === 1 && (
                        <>
                          <div className="space-y-1">
                            <Label className="text-xs">Логин</Label>
                            <Input
                              value={resetData.username}
                              onChange={(e) => setResetData({ ...resetData, username: e.target.value })}
                              className="h-9"
                              style={{ fontSize: '16px' }}
                              placeholder="Введите ваш логин"
                            />
                          </div>
                          <Button onClick={loadPasswordHint} className="w-full rounded-full h-9">
                            Показать подсказку
                          </Button>
                        </>
                      )}
                      
                      {/* Step 2: Verify old password */}
                      {resetStep === 2 && (
                        <>
                          <div className="p-3 bg-slate-100 rounded-lg">
                            <p className="text-xs text-muted-foreground">Ваша подсказка:</p>
                            <p className="text-sm font-medium">{resetData.hint}</p>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Введите текущий пароль</Label>
                            <Input
                              type="password"
                              value={resetData.oldPassword}
                              onChange={(e) => setResetData({ ...resetData, oldPassword: e.target.value })}
                              className="h-9"
                              style={{ fontSize: '16px' }}
                              placeholder="Текущий пароль"
                            />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Используя подсказку, вспомните и введите текущий пароль
                          </p>
                          <Button onClick={verifyOldPassword} className="w-full rounded-full h-9">
                            Подтвердить
                          </Button>
                        </>
                      )}
                      
                      {/* Step 3: Set new password */}
                      {resetStep === 3 && (
                        <>
                          <div className="p-3 bg-green-50 rounded-lg">
                            <p className="text-xs text-green-700">✓ Пароль подтверждён</p>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Новый пароль</Label>
                            <Input
                              type="password"
                              value={resetData.newPassword}
                              onChange={(e) => setResetData({ ...resetData, newPassword: e.target.value })}
                              className="h-9"
                              style={{ fontSize: '16px' }}
                              placeholder="Введите новый пароль"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Подтвердите новый пароль</Label>
                            <Input
                              type="password"
                              value={resetData.confirmNewPassword}
                              onChange={(e) => setResetData({ ...resetData, confirmNewPassword: e.target.value })}
                              className="h-9"
                              style={{ fontSize: '16px' }}
                              placeholder="Повторите новый пароль"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Новая подсказка (необязательно)</Label>
                            <Input
                              value={resetData.newPasswordHint}
                              onChange={(e) => setResetData({ ...resetData, newPasswordHint: e.target.value })}
                              className="h-9"
                              style={{ fontSize: '16px' }}
                              placeholder="Подсказка для себя"
                            />
                          </div>
                          <Button onClick={handleResetPassword} className="w-full rounded-full h-9">
                            Сменить пароль
                          </Button>
                        </>
                      )}
                    </div>
                  </DialogContent>
                </Dialog>
              </form>
            </TabsContent>

            <TabsContent value="register">
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="register-username" className="text-xs">Логин</Label>
                  <Input
                    id="register-username"
                    data-testid="register-username-input"
                    type="text"
                    placeholder="Придумайте логин"
                    value={registerData.username}
                    onChange={(e) => setRegisterData({ ...registerData, username: e.target.value })}
                    className="h-9"
                    style={{ fontSize: '16px' }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="register-password" className="text-xs">Пароль</Label>
                  <Input
                    id="register-password"
                    data-testid="register-password-input"
                    type="password"
                    placeholder="Придумайте пароль"
                    value={registerData.password}
                    onChange={(e) => setRegisterData({ ...registerData, password: e.target.value })}
                    className="h-9"
                    style={{ fontSize: '16px' }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="register-confirm" className="text-xs">Подтверждение</Label>
                  <Input
                    id="register-confirm"
                    data-testid="register-confirm-input"
                    type="password"
                    placeholder="Повторите пароль"
                    value={registerData.confirmPassword}
                    onChange={(e) => setRegisterData({ ...registerData, confirmPassword: e.target.value })}
                    className="h-9"
                    style={{ fontSize: '16px' }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="register-hint" className="text-xs">Подсказка для пароля</Label>
                  <Input
                    id="register-hint"
                    type="text"
                    placeholder="На случай если забудете"
                    value={registerData.passwordHint}
                    onChange={(e) => setRegisterData({ ...registerData, passwordHint: e.target.value })}
                    className="h-9"
                    style={{ fontSize: '16px' }}
                  />
                </div>
                
                {/* Workspace selection */}
                <div className="space-y-2">
                  <Label className="text-xs">Выберите кабинеты</Label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => toggleWorkspace("life")}
                      className={`flex-1 p-3 rounded-lg border-2 text-center transition-all ${
                        registerData.workspaces.includes("life")
                          ? "border-emerald-500 bg-emerald-50"
                          : "border-border hover:border-emerald-300"
                      }`}
                    >
                      <div className="text-lg mb-1">🌱</div>
                      <div className="text-xs font-medium">Сферы жизни</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWorkspace("business")}
                      className={`flex-1 p-3 rounded-lg border-2 text-center transition-all ${
                        registerData.workspaces.includes("business")
                          ? "border-blue-500 bg-blue-50"
                          : "border-border hover:border-blue-300"
                      }`}
                    >
                      <div className="text-lg mb-1">💼</div>
                      <div className="text-xs font-medium">Бизнес</div>
                    </button>
                  </div>
                </div>
                
                <Button 
                  type="submit" 
                  className="w-full rounded-full h-9" 
                  disabled={loading}
                  data-testid="register-submit-btn"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  Создать аккаунт
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
