import { cn } from "../../lib/utils";
import type { ReactNode } from "react";
export function Badge({children, tone="gray"}:{children:ReactNode;tone?:"gray"|"green"|"amber"|"red"|"blue"}) {
 const tones={gray:"bg-slate-100 text-slate-700",green:"bg-emerald-50 text-emerald-700",amber:"bg-amber-50 text-amber-700",red:"bg-rose-50 text-rose-700",blue:"bg-blue-50 text-blue-700"};
 return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide",tones[tone])}>{children}</span>;
}
