"use client";

import {Button} from "@/components/ui/button";
import {Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle} from "@/components/ui/sheet";
import {IconX} from "@tabler/icons-react";
import {cn} from "@/lib/utils";
export function EditorSheet({title,description,close,children,scrollContent=true}: {
  title:string;description:string;close:()=>void;children:React.ReactNode;scrollContent?:boolean;
}) {
  return <Sheet open onOpenChange={open=>{if(!open)close();}}>
    <SheetContent showCloseButton={false} className={cn("gap-0 pt-(--safe-top) data-[side=right]:w-full data-[side=right]:sm:max-w-lg",
      scrollContent?"overflow-y-auto scroll-pt-24":"overflow-hidden")}>
      <SheetHeader className="sticky top-0 z-10 gap-1 border-b bg-popover px-5 py-5 pr-16 sm:px-6 sm:pr-16">
        <SheetTitle>{title}</SheetTitle>
        <SheetDescription>{description}</SheetDescription>
        <SheetClose render={<Button variant="ghost" size="icon" className="absolute top-3 right-3 min-h-11 min-w-11" aria-label="Fermer"/>}><IconX aria-hidden/></SheetClose>
      </SheetHeader>
      <div className={cn("px-5 pt-5 pb-[calc(1.5rem+var(--safe-bottom))] sm:px-6 sm:pt-6",
        !scrollContent&&"flex min-h-0 flex-1 flex-col max-[480px]:pt-3")}>{children}</div>
    </SheetContent>
  </Sheet>;
}
