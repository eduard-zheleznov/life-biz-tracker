import { useState, useEffect, useCallback, createContext, useContext } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import axios from "axios";
import { Toaster, toast } from "sonner";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import SettingsPage from "./pages/SettingsPage";
import BusinessDashboard from "./pages/BusinessDashboard";
import BusinessSettings from "./pages/BusinessSettings";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import "./App.css";

function normalizeBaseUrl(value) {
  if (!value) {
    return "";
  }

  return value.replace(/\/+$/, "");
}

function resolveBackendUrl() {
  if (typeof window === "undefined") {
    return normalizeBaseUrl(process.env.REACT_APP_BACKEND_URL);
  }

  return normalizeBaseUrl(process.env.REACT_APP_BACKEND_URL || window.location.origin);
}

const BACKEND_URL = resolveBackendUrl();
export const API = `${BACKEND_URL}/api`;

axios.defaults.timeout = 15000;

// Auth Context
const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

// Workspace Context
const WorkspaceContext = createContext(null);
export const useWorkspace = () => useContext(WorkspaceContext);

// Axios interceptor for auth
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("token");
      window.location.assign("/login");
    }
    return Promise.reject(error);
  }
);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      axios
        .get(`${API}/auth/me`)
        .then((res) => {
          setUser(res.data);
        })
        .catch(() => {
          localStorage.removeItem("token");
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (username, password) => {
    try {
      const res = await axios.post(`${API}/auth/login`, { username, password });
      localStorage.setItem("token", res.data.token);
      setUser(res.data.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || "Login failed" };
    }
  };

  const register = async (username, password, passwordHint = "", workspaces = ["life"]) => {
    try {
      const res = await axios.post(`${API}/auth/register`, { 
        username, 
        password, 
        password_hint: passwordHint,
        workspaces 
      });
      localStorage.setItem("token", res.data.token);
      setUser(res.data.user);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || "Registration failed" };
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("currentWorkspace");
    localStorage.removeItem("currentBusinessId");
    setUser(null);
  };

  const updateUser = (data) => {
    setUser((prev) => ({ ...prev, ...data }));
  };

  const addWorkspace = async (workspace) => {
    try {
      await axios.post(`${API}/auth/add-workspace?workspace=${workspace}`);
      const workspaces = [...(user.workspaces || ["life"]), workspace];
      setUser((prev) => ({ ...prev, workspaces }));
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || "Failed to add workspace" };
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, updateUser, addWorkspace }}>
      {children}
    </AuthContext.Provider>
  );
}

function WorkspaceProvider({ children }) {
  const [workspace, setWorkspace] = useState(localStorage.getItem("currentWorkspace") || "life");
  const [businessId, setBusinessId] = useState(localStorage.getItem("currentBusinessId") || null);
  const [businesses, setBusinesses] = useState([]);

  const switchWorkspace = useCallback((ws) => {
    setWorkspace(ws);
    localStorage.setItem("currentWorkspace", ws);
    if (ws === "life") {
      setBusinessId(null);
      localStorage.removeItem("currentBusinessId");
    }
  }, []);

  const switchBusiness = useCallback((id) => {
    setBusinessId(id);
    if (id) {
      localStorage.setItem("currentBusinessId", id);
    } else {
      localStorage.removeItem("currentBusinessId");
    }
  }, []);

  const loadBusinesses = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/businesses`);
      setBusinesses(res.data);
      // If no business selected but we have businesses, select first one
      if (!businessId && res.data.length > 0) {
        switchBusiness(res.data[0].id);
      }
      return res.data;
    } catch (e) {
      return [];
    }
  }, [businessId, switchBusiness]);

  return (
    <WorkspaceContext.Provider value={{ 
      workspace, 
      businessId, 
      businesses,
      switchWorkspace, 
      switchBusiness,
      loadBusinesses
    }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

function PrivateRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return user ? children : <Navigate to="/login" />;
}

function App() {
  useEffect(() => {
    const handleOnline = () => {
      toast.success("Соединение восстановлено");
    };

    const handleOffline = () => {
      toast.warning("Нет сети. Приложение покажет последний сохранённый снимок, если он доступен.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return (
    <BrowserRouter>
      <AuthProvider>
        <WorkspaceProvider>
          <div className="App min-h-screen bg-background noise-bg">
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/"
                element={
                  <PrivateRoute>
                    <DashboardPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <PrivateRoute>
                    <SettingsPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="/business"
                element={
                  <PrivateRoute>
                    <BusinessDashboard />
                  </PrivateRoute>
                }
              />
              <Route
                path="/business/settings"
                element={
                  <PrivateRoute>
                    <BusinessSettings />
                  </PrivateRoute>
                }
              />
            </Routes>
            <PWAInstallPrompt />
            <Toaster position="top-center" richColors closeButton />
          </div>
        </WorkspaceProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
