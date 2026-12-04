"use client";
import {useEffect,useRef,type PointerEvent} from "react";
import {IconGripVertical} from "@tabler/icons-react";

export type DropTarget={section:string;before:string|null};

function targetAt(x:number,y:number,item:string,kind:"step"|"section"):DropTarget|null{
  const group=document.elementFromPoint(x,y)?.closest<HTMLElement>("[data-drop-section]");
  if(!group)return null;
  if(kind==="section"){
    const sections=Array.from(group.parentElement!.querySelectorAll<HTMLElement>(":scope > [data-drop-section]"));
    const next=sections.find(section=>{
      const rect=section.getBoundingClientRect();
      return section.dataset.dropSection!==item&&y<rect.top+rect.height/2;
    });
    return {section:group.dataset.dropSection!,before:next?.dataset.dropSection??null};
  }
  const rows=Array.from(group.querySelectorAll<HTMLElement>("[data-drag-step]"));
  const next=rows.find(row=>{
    const rect=row.getBoundingClientRect();
    return row.dataset.dragStep!==item&&y<rect.top+rect.height/2;
  });
  return {section:group.dataset.dropSection!,before:next?.dataset.dragStep??null};
}

export function ChecklistDragHandle({item,kind,label,disabled,preview,drop}:{item:string;kind:"step"|"section";label:string;disabled:boolean;
  preview:(target:DropTarget|null)=>void;drop:(target:DropTarget)=>void}){
  const stop=useRef<(()=>void)|null>(null);
  useEffect(()=>()=>stop.current?.(),[]);
  function start(event:PointerEvent<HTMLSpanElement>){
    if(disabled||!event.isPrimary||event.button!==0)return;
    const handle=event.currentTarget,id=event.pointerId,startY=event.clientY,startX=event.clientX;
    let x=startX,y=startY,dragging=false,frame=0,last="";
    handle.setPointerCapture(id);
    function paint(){
      const target=targetAt(x,y,item,kind);
      const key=JSON.stringify(target);
      if(key!==last){preview(target);last=key;}
      const edge=52;
      if(y<edge||y>innerHeight-edge)window.scrollBy(0,y<edge?-12:12);
      frame=requestAnimationFrame(paint);
    }
    function move(e:globalThis.PointerEvent){
      if(e.pointerId!==id)return;
      x=e.clientX;y=e.clientY;
      if(!dragging&&Math.hypot(x-startX,y-startY)>4){dragging=true;paint();}
    }
    function finish(e:globalThis.PointerEvent){
      if(e.pointerId!==id)return;
      const target=dragging&&targetAt(e.clientX,e.clientY,item,kind);
      cancel();
      if(target)drop(target);
    }
    function escape(e:KeyboardEvent){if(e.key==="Escape")cancel();}
    function cancel(){
      cancelAnimationFrame(frame);
      handle.removeEventListener("pointermove",move);
      handle.removeEventListener("pointerup",finish);
      handle.removeEventListener("lostpointercapture",cancel);
      window.removeEventListener("keydown",escape);
      if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
      stop.current=null;
      preview(null);
    }
    handle.addEventListener("pointermove",move);
    handle.addEventListener("pointerup",finish);
    handle.addEventListener("lostpointercapture",cancel);
    window.addEventListener("keydown",escape);
    stop.current=cancel;
  }
  return <span aria-hidden="true" title={`Glisser pour déplacer ${kind==="section"?"la rubrique ":""}« ${label} »`} onPointerDown={start}
    className="flex h-10 w-7 shrink-0 touch-none cursor-grab select-none items-center justify-center rounded text-muted-foreground hover:bg-muted active:cursor-grabbing"><IconGripVertical size={18}/></span>;
}
