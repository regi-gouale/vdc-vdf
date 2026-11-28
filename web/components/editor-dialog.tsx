"use client";

import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {cn} from "@/lib/utils";

export function EditorDialog({title,description,close,children,scrollContent=true}: {
  title:string;description:string;close:()=>void;children:React.ReactNode;scrollContent?:boolean;
}) {
  return <Dialog open onOpenChange={open=>{if(!open)close();}}>
    <DialogContent className={cn(
      "flex max-h-[calc(100dvh-2rem-var(--safe-top)-var(--safe-bottom))] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg max-[359px]:max-w-[calc(100%-1rem)]",
      !scrollContent&&"h-[42rem]",
    )}>
      <DialogHeader className="shrink-0 gap-1 border-b px-4 py-4 pr-16 sm:px-6 sm:pr-16">
        <DialogTitle className="leading-snug wrap-anywhere">{title}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{description}</DialogDescription>
      </DialogHeader>
      <div data-slot="dialog-body" className={cn("min-h-0 min-w-0 px-4 py-5 sm:px-6 max-[359px]:px-3",
        scrollContent?"overflow-y-auto overscroll-contain":"flex flex-1 flex-col max-[480px]:py-3")}>{children}</div>
    </DialogContent>
  </Dialog>;
}
