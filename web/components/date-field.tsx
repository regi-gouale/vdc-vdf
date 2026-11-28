"use client";

import {useEffect,useId,useRef,useState} from "react";
import {IconCalendar} from "@tabler/icons-react";
import {format,parseISO} from "date-fns";
import {fr} from "react-day-picker/locale";
import {isoDay,today} from "@/lib/domain";
import {Button} from "./ui/button";
import {Calendar} from "./ui/calendar";
import {Field,FieldLabel} from "./ui/field";
import {Input} from "./ui/input";
import {Popover,PopoverContent,PopoverTrigger} from "./ui/popover";

function readDate(text:string){
  const draft=text.trim();
  const parts=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(draft)??/^(\d{2})(\d{2})(\d{4})$/.exec(draft);
  const iso=parts?`${parts[3]}-${parts[2].padStart(2,"0")}-${parts[1].padStart(2,"0")}`:draft;
  return iso>="0001-01-01"&&isoDay.safeParse(iso).success?iso:"";
}

const localDate=(iso:string)=>parseISO(iso+"T12:00:00");
const displayDate=(iso:string)=>format(localDate(iso),"dd/MM/yyyy");

export function DateField({label,name,defaultValue="",min,max,required,onValueChange}:{
  label:string;name:string;defaultValue?:string;min?:string;max?:string;required?:boolean;onValueChange?:(date:string)=>void;
}){
  const id=useId();
  const input=useRef<HTMLInputElement>(null);
  const [text,setText]=useState(()=>{
    const initial=readDate(defaultValue);
    return initial?displayDate(initial):defaultValue;
  });
  const [touched,setTouched]=useState(false);
  const [open,setOpen]=useState(false);
  const [month,setMonth]=useState<Date>();
  const iso=readDate(text);
  const error=text&&(!iso?"Saisissez une date au format JJ/MM/AAAA."
    :min&&iso<min?`Saisissez une date à partir du ${displayDate(min)}.`
    :max&&iso>max?`Saisissez une date jusqu’au ${displayDate(max)}.`:"");
  const value=error?"":iso;
  const selected=value?localDate(value):undefined;
  const now=today();
  const year=Number(now.slice(0,4));
  const selectedYear=selected?.getFullYear()??year;
  const initialMonth=selected??localDate(max&&now>max?max:min&&now<min?min:now);
  const fieldName=label.replace(/ \*$/,"");

  useEffect(()=>{input.current?.setCustomValidity(error);},[error]);
  function change(next:string){
    setText(next);
    const date=readDate(next);
    onValueChange?.(date&&!(min&&date<min||max&&date>max)?date:"");
  }

  return <Field className="gap-2">
    <FieldLabel htmlFor={id}>{label.replace(/ \*$/,"\u00a0*")}</FieldLabel>
    <div className="relative">
      <Input ref={input} id={id} inputMode="numeric" placeholder="JJ/MM/AAAA" required={required}
        aria-invalid={touched&&!!error||undefined} aria-describedby={touched&&error?`${id}-error`:undefined}
        className="pr-14" value={text} onChange={event=>change(event.currentTarget.value)}
        onBlur={()=>{setTouched(true);setText(value?displayDate(value):text.trim());}} onInvalid={()=>setTouched(true)}/>
      <Popover open={open} onOpenChange={next=>{if(next)setMonth(initialMonth);setOpen(next);}}>
        <PopoverTrigger aria-label={`Ouvrir le calendrier · ${fieldName}`}
          render={<Button type="button" variant="ghost" size="icon" className="absolute inset-y-0 right-0 h-full w-11"/>}>
          <IconCalendar aria-hidden/>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label={`Calendrier · ${fieldName}`}
          className="max-h-(--available-height) w-auto max-w-[calc(100vw-1.5rem)] overflow-y-auto p-0">
          <Calendar mode="single" required locale={fr} captionLayout="dropdown" showOutsideDays={false} autoFocus
            today={localDate(now)} selected={selected} month={month??initialMonth} onMonthChange={setMonth}
            startMonth={localDate(min??(selectedYear<1900?`${value.slice(0,4)}-01-01`:"1900-01-01"))}
            endMonth={max?localDate(max):new Date(Math.max(year+10,selectedYear),11,31)}
            disabled={[...(min?[{before:localDate(min)}]:[]),...(max?[{after:localDate(max)}]:[])]}
            className="p-2 [--cell-size:min(11.5vw,2.75rem)]"
            onSelect={date=>{if(date){change(format(date,"dd/MM/yyyy"));setOpen(false);}}}/>
        </PopoverContent>
      </Popover>
    </div>
    <input type="hidden" name={name} value={value}/>
    {touched&&error&&<p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
  </Field>;
}
