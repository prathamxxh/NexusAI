import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { LoadingState } from "./StatePanel";
export function ProtectedRoute(){const {user,loading}=useAuth();if(loading)return <LoadingState label="Opening your workspace…"/>;return user?<Outlet/>:<Navigate to="/login" replace/>;}
