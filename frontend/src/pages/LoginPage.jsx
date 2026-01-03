import { useState } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { useAuth } from "../App";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [loginData, setLoginData] = useState({ username: "", password: "" });
  const [registerData, setRegisterData] = useState({ username: "", password: "", confirmPassword: "" });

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
    setLoading(true);
    const result = await register(registerData.username, registerData.password);
    setLoading(false);
    if (result.success) {
      toast.success("Аккаунт создан!");
      navigate("/");
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background decoration */}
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
          <CardTitle className="text-xl font-bold">Трекер сфер жизни</CardTitle>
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
