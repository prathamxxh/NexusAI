import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
const titles:Record<string,string>={"/":"Overview","/tickets":"Ticket inbox","/knowledge":"Knowledge base","/team":"Team","/settings":"Settings"};
export function AppLayout(){const [open,setOpen]=useState(false);const {pathname}=useLocation();const title=pathname.startsWith("/tickets/")?"Ticket details":titles[pathname]||"NexusAI";
return <div className="min-h-screen lg:flex"><Sidebar open={open} onClose={()=>setOpen(false)}/><div className="min-w-0 flex-1"><Header title={title} onMenu={()=>setOpen(true)}/><main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-8 lg:px-10"><Outlet/></main></div></div>}
