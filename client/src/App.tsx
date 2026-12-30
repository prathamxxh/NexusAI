import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AppLayout } from "./components/layout/AppLayout";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Tickets } from "./pages/Tickets";
import { TicketDetail } from "./pages/TicketDetail";
import { ForgotPassword, ResetPassword } from "./pages/PasswordReset";
import { Settings } from "./pages/Settings";
import { Team } from "./pages/Team";
import { KnowledgeBase } from "./pages/KnowledgeBase";
export default function App(){return <BrowserRouter><AuthProvider><Routes><Route path="/login" element={<Login/>}/><Route path="/forgot-password" element={<ForgotPassword/>}/><Route path="/reset-password" element={<ResetPassword/>}/><Route element={<ProtectedRoute/>}><Route element={<AppLayout/>}><Route index element={<Dashboard/>}/><Route path="tickets" element={<Tickets/>}/><Route path="tickets/:id" element={<TicketDetail/>}/><Route path="knowledge" element={<KnowledgeBase/>}/><Route path="team" element={<Team/>}/><Route path="settings" element={<Settings/>}/></Route></Route><Route path="*" element={<Navigate to="/" replace/>}/></Routes></AuthProvider></BrowserRouter>}
