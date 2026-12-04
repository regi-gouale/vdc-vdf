"use client";

import {useEffect,useRef,useState,type FormEvent,type ComponentProps,type ReactNode,type ReactElement,cloneElement,useId} from "react";
import {useQueryState} from "nuqs";
import Link from "next/link";
import {IconArrowLeft,IconChevronDown,IconTrash} from "@tabler/icons-react";
import {api} from "@/lib/api";
import {ageAt,dateFr,durationUnits,fieldsFor,isYesNo,notice,programs,today,type Kind} from "@/lib/domain";
import type {Ceremony} from "@/lib/types";
import {Button} from "./ui/button";
import {Input} from "./ui/input";
import {Textarea} from "./ui/textarea";
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "./ui/select";
import {Field as UiField, FieldLabel,FieldLegend} from "./ui/field";
import {Alert, AlertDescription} from "./ui/alert";
import {Card} from "./ui/card";
import {Switch} from "./ui/switch";
import {DropdownMenu,DropdownMenuContent,DropdownMenuRadioGroup,DropdownMenuRadioItem,DropdownMenuTrigger} from "./ui/dropdown-menu";
import {InputGroup,InputGroupAddon,InputGroupButton,InputGroupInput} from "./ui/input-group";
import {DateField} from "./date-field";

export const pathFor=(path:string)=>path==="/" ? "/" : path.replace(/\/$/,"")+"/";
export {casePath,coupleSlug} from "@/lib/case-address";
export const fieldPath=(id:string)=>`/jour-j/?id=${encodeURIComponent(id)}`;
export function ErrorNotice({error}:{error:string}){return error?<Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>:null;}
export function submitData(event:FormEvent<HTMLFormElement>,action:(data:FormData)=>void){
  event.preventDefault(); action(new FormData(event.currentTarget));
}
export const text=(data:FormData,key:string)=>String(data.get(key)??"");
export function DataForm({children,onSubmit,label="Enregistrer",submitName,pendingLabel="Enregistrement…",secondaryAction,submitVariant}:{
  children:ReactNode;onSubmit:(data:FormData)=>Promise<void>;label?:string;submitName?:string;pendingLabel?:string;secondaryAction?:ReactNode;submitVariant?:ComponentProps<typeof Button>["variant"];
}){
  const [error,setError]=useState(""),[pending,setPending]=useState(false);
  const submit=<Button type="submit" variant={submitVariant} className={secondaryAction?undefined:"submit-action"} disabled={pending}
    aria-label={pending?undefined:submitName}>{pending?pendingLabel:label}</Button>;
  return <form className="stack" aria-busy={pending} onSubmit={event=>submitData(event,async form=>{
    if(pending)return;
    setPending(true);setError("");
    try{await onSubmit(form);}catch(error){setError(error instanceof Error?error.message:"L’action a échoué. Réessayez dans un instant.");}
    finally{setPending(false);}
  })}>{children}<ErrorNotice error={error}/>{secondaryAction?<div className="actions">{submit}{secondaryAction}</div>:submit}</form>;
}
export function Field({label,children}:{label:string;children:ReactElement<{id?:string}>}){
  const id=useId();
  return <UiField className="min-w-0 gap-2"><FieldLabel htmlFor={id} id={`${id}-label`}>{label.replace(/ \*$/,"\u00a0*")}</FieldLabel>{cloneElement(children,{id})}</UiField>;
}
type FormSelectProps={
  id?:string;
  name?:string;
  options:{value:string;label:string}[];
  value?:string|null;
  defaultValue?:string|null;
  onValueChange?:(value:string|null)=>void;
  placeholder?:string;
  required?:boolean;
  "aria-describedby"?:string;
};
export function FormSelect({id,options,placeholder="Choisir…","aria-describedby":description,...props}:FormSelectProps){
  const emptyLabel=options.find(option=>option.value==="")?.label;
  return <Select<string> items={options} {...props}>
    <SelectTrigger id={id} aria-describedby={description} className="w-full min-w-0">
      <SelectValue className="block! min-w-0 truncate" placeholder={emptyLabel??placeholder}/>
    </SelectTrigger>
    <SelectContent align="start" alignItemWithTrigger={false} listLabelledBy={id ? `${id}-label` : undefined}>
      {options.map(({value,label})=><SelectItem key={value} value={value}
        className="[&>span:first-child]:min-w-0 [&>span:first-child]:whitespace-normal [&>span:first-child]:break-words">
        {label}
      </SelectItem>)}
    </SelectContent>
  </Select>;
}
export const knownFamilyOptions=[
  {value:"unknown",label:"À préciser"},
  {value:"yes",label:"Oui"},
  {value:"no",label:"Non"},
];
const durationOptions=durationUnits.map(value=>({value,label:value[0].toUpperCase()+value.slice(1)}));

function DurationField({name,label,value=""}:{name:string;label:string;value?:string}){
  const parsed=/^(?:depuis\s+)?(\d+)\s+(jours?|mois|ans?|années?)$/i.exec(value.trim());
  const word=parsed?.[2].toLowerCase();
  const [amount,setAmount]=useState(parsed?.[1]??"");
  const [unit,setUnit]=useState(word?.startsWith("jour")?"jours":word==="mois"?"mois":"années");
  const [previous,setPrevious]=useState(parsed?"":value);
  const unitLabel=durationOptions.find(option=>option.value===unit)?.label;
  return <fieldset className="grid min-w-0 gap-2">
    <FieldLegend variant="label" className="mb-2">{label}</FieldLegend>
    <InputGroup className="min-h-12 md:min-h-10">
      <InputGroupInput name={`${name}-amount`} aria-label="Nombre" placeholder="Nombre" type="number" min={0} step={1}
        inputMode="numeric" value={amount} onChange={event=>setAmount(event.currentTarget.value)}/>
      <InputGroupAddon align="inline-end" className="py-0">
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`Unité · ${unitLabel}`}
            render={<InputGroupButton size="sm" variant="secondary" className="h-8 px-2"/>}>
            {unitLabel} <IconChevronDown aria-hidden/>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={unit} onValueChange={setUnit}>
              {durationOptions.map(option=><DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>{option.label}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </InputGroupAddon>
    </InputGroup>
    <input type="hidden" name={`${name}-unit`} value={unit}/>
    <input type="hidden" name={name} value={previous}/>
    {previous&&!amount&&<div className="grid gap-1">
      <p className="footnote">Réponse précédente « {previous} »</p>
      <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={()=>setPrevious("")}>Effacer la réponse</Button>
    </div>}
  </fieldset>;
}

function YesNoField({name,label,type,detailLabel,value=""}:{
  name:string;label:string;type:string;detailLabel?:string;value?:string;
}){
  const positive=/^oui(?:(?:\s*[·,:]\s*|\s+)(.+))?$/is.exec(value.trim());
  const [checked,setChecked]=useState(!!positive);
  const [changed,setChanged]=useState(false);
  const previous=changed||positive||/^non$/i.test(value.trim())?"":value;
  const id=useId();
  return <div className="grid min-w-0 gap-2">
    <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-3">
      <FieldLabel htmlFor={id} className="min-h-11 cursor-pointer py-1">{label.replace(/ ([?!])$/,"\u202f$1")}</FieldLabel>
      <Switch id={id} aria-label={label} aria-describedby={previous?`${id}-previous`:undefined} checked={checked}
        onCheckedChange={next=>{setChecked(next);setChanged(true);}}/>
    </div>
    <input type="hidden" name={name} value={previous||(checked?"Oui":"Non")}/>
    {previous&&<p id={`${id}-previous`} className="footnote">Réponse précédente « {previous} »</p>}
    {detailLabel&&<fieldset hidden={!checked} disabled={!checked}>
      {type==="yes-no-duration"?<DurationField name={`${name}-detail`} label={detailLabel} value={positive?.[1]}/>:
        <Field label={detailLabel}><Textarea name={`${name}-detail`} rows={2} maxLength={1200} defaultValue={positive?.[1]}/></Field>}
    </fieldset>}
  </div>;
}

export function AnswerFields({kind,values={},registration=false}:{kind:Kind;values?:Record<string,string>;registration?:boolean}){
  const auto:Record<string,string>={last:"family-name",first:"given-name",phone:"tel",email:"email",parent:"name",address:"street-address"};
  const fields=fieldsFor(kind,registration);
  const render=([key,label,type,required,,detailLabel]:(typeof fields)[number])=>{
    const value=values[key]??"";
    if(type==="duration")return <DurationField key={key} name={key} label={label} value={value}/>;
    if(isYesNo(type))return <YesNoField key={key} name={key} label={label} type={type} detailLabel={detailLabel} value={value}/>;
    return <Field key={key} label={label+(required?" *":"")}>
      {type==="textarea"?<Textarea name={key} rows={2} maxLength={1200} defaultValue={value} autoComplete={auto[key]} required={required}/>:
        <Input name={key} type={type} maxLength={254} autoComplete={auto[key]||"off"} defaultValue={value} required={required}/>}
    </Field>;
  };
  if(kind==="enfants")return fields.map(render);
  const names=<div className="grid gap-4 md:grid-cols-2">{fields.filter(([key])=>key==="last"||key==="first").map(render)}</div>;
  if(kind==="regularisation")return <>{names}{fields.filter(([key])=>key!=="last"&&key!=="first").map(render)}</>;
  const groups=[
    {title:"Vos informations",keys:["campus","since","baptism"]},
    {title:"Votre futur conjoint",keys:["partner","partner_campus","partner_since","partner_baptism"]},
    {title:"Votre couple",keys:["same_home","family_agreement","ministry"]},
    {title:"Vos coordonnées",keys:["address","phone","email"]},
  ];
  return <div className="grid gap-6">{groups.map(({title,keys},index)=><section className="form-section" key={title}>
    <h2>{title}</h2>{index===0&&names}{fields.filter(([key])=>keys.includes(key)).map(render)}
  </section>)}</div>;
}
function durationFrom(form:FormData,key:string){
  const amount=text(form,`${key}-amount`);
  if(!amount)return text(form,key);
  return {amount:Number(amount),unit:text(form,`${key}-unit`)||"années"};
}

export const answersFrom=(kind:Kind,form:FormData)=>Object.fromEntries(fieldsFor(kind).map(([key,,type,,,detailLabel])=>{
  if(type==="duration")return [key,durationFrom(form,key)];
  const answer=text(form,key);
  if(!isYesNo(type)||answer!=="Oui"||!detailLabel)return [key,answer];
  const detailKey=`${key}-detail`;
  const detail=type==="yes-no-duration"?durationFrom(form,detailKey):text(form,detailKey);
  return [key,{answer,detail}];
}));

export function Application({kind,internal=false,initialCeremony,back,created}:{
  kind:Kind;internal?:boolean;initialCeremony?:string|null;back?:()=>void;created?:(id?:string,path?:string)=>void;
}){
  const [data,setData]=useState<{active:boolean;ceremonies:Ceremony[];formations:string[]}>(),[error,setError]=useState(""),[sent,setSent]=useState(false);
  const [linked]=useQueryState("formation");
  const target=internal||kind==="enfants"?null:linked;
  const [formation,setFormation]=useState("");
  const [event,setEvent]=useState(""),[children,setChildren]=useState([{id:0,birth:""}]);const [counter,setCounter]=useState(1);
  const [retry,setRetry]=useState(0);
  const confirmation=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(sent)confirmation.current?.focus();},[sent]);
  useEffect(()=>{let live=true;api<{active:boolean;ceremonies:Ceremony[];formations:string[]}>(`/inscriptions/${kind}${target?"?formation="+encodeURIComponent(target):""}`).then(result=>{
    if(live){
      setData(result);
      setFormation(result.formations.length===1?result.formations[0]:"");
      const selected=result.ceremonies.find(c=>c.id===initialCeremony);
      setEvent(selected?.id??(result.ceremonies.length===1?result.ceremonies[0].id:""));
    }
  }).catch(error=>{if(live)setError(error.message);});return()=>{live=false;};},[kind,initialCeremony,retry,target]);
  if(sent)return <Card className="public-card narrow panel"><h1 ref={confirmation} tabIndex={-1}>Inscription reçue</h1><p className="footnote">Votre demande a été transmise à l’équipe VDC/VDF.</p>
    <Link className="back" href="/inscriptions/"><IconArrowLeft className="size-4" aria-hidden/> Retour aux formulaires</Link></Card>;
  const child=kind==="enfants",ceremony=data?.ceremonies.find(c=>c.id===event);
  const submitName=internal?"Enregistrer l’inscription":"Envoyer la demande";
  return <Card className="public-card form-card panel">
    <header className="grid gap-2">
      {internal?<Button variant="link" className="w-fit justify-start px-0" onClick={back}><IconArrowLeft aria-hidden/> Retour à la liste</Button>:
        <Link className="back" href="/inscriptions/"><IconArrowLeft className="size-4" aria-hidden/> Retour aux formulaires</Link>}
      <h1>{programs[kind]}</h1>{target&&<p>{target}</p>}
      {child&&data?.active&&<p className="footnote">L’âge est évalué le jour de la cérémonie. Dès 2 ans, l’équipe vérifie la demande.</p>}
      {data?.active&&<p className="footnote">Les champs marqués d’un astérisque sont obligatoires.</p>}
    </header>
    <ErrorNotice error={error}/>
    {!data&&error&&<Button variant="outline" className="self-start" onClick={()=>{setError("");setRetry(attempt=>attempt+1);}}>Réessayer</Button>}
    {!data&&!error?<p role="status">Chargement du formulaire…</p>:data?.active?
      <DataForm label={child?(internal?"Enregistrer":"Envoyer"):submitName} submitName={child?submitName:undefined}
        pendingLabel={internal?(child?"En cours…":"Enregistrement…"):"Envoi…"}
        secondaryAction={child&&<Button type="button" variant="outline" disabled={children.length>=8}
          onClick={()=>{setChildren([...children,{id:counter,birth:""}]);setCounter(counter+1);}}>
          Ajouter un enfant
        </Button>}
        onSubmit={async form=>{
        const result=await api<{id?:string;path?:string}>(`/${internal?"inscription-interne":"inscriptions"}/${kind}`,{
          answers:answersFrom(kind,form),website:text(form,"website"),event,formation:target??formation,
          known:text(form,"known")||"unknown",children:children.map(c=>({name:text(form,`child-${c.id}`),birth:text(form,`birth-${c.id}`)})),
        });
        if(internal)created?.(result.id,result.path);else setSent(true);
      }}>
        <div hidden><label>Laisser vide<Input name="website" tabIndex={-1} autoComplete="off"/></label></div>
        {!child&&!target&&<Field label="Formation *"><FormSelect required value={formation||null} placeholder="Choisir une formation" onValueChange={value=>setFormation(value??"")} options={data.formations.map(name=>({value:name,label:name}))}/></Field>}
        {child?<><Field label="Cérémonie *"><FormSelect name="ceremonie" value={event||null} onValueChange={value=>setEvent(value??"")} required
          placeholder="Choisir une cérémonie" options={data.ceremonies.map(c=>({value:c.id,label:`${dateFr(c.day)} · ${c.place}`}))}/></Field>
          <section className="form-section border-t pt-5">
            <h2>Famille</h2><AnswerFields kind={kind} registration/>
            {internal&&<Field label="Famille connue de l’équipe ?"><FormSelect name="known" defaultValue="unknown" options={knownFamilyOptions}/></Field>}
          </section>
          <section className="form-section">
          {children.map((item,index)=>{
            const age=ceremony&&item.birth&&item.birth<=ceremony.day?ageAt(item.birth,ceremony.day):null;
            return <fieldset className="child-entry" key={item.id}><legend className="text-base">{children.length===1?"Enfant":`Enfant ${index+1}`}</legend><div className="stack">
              <Field label="Prénom et nom *"><Input name={`child-${item.id}`} maxLength={160} required/></Field>
              <DateField label="Date de naissance *" name={`birth-${item.id}`} min="1900-01-01" max={today()} defaultValue={item.birth}
                onValueChange={birth=>setChildren(previous=>previous.map(c=>c.id===item.id?{...c,birth}:c))} required/>
              {age&&<output className={age.check?"age-preview attention":"age-preview"}>{age.label} le jour de la cérémonie{age.check?" · À vérifier":""}</output>}
              {index>0&&<Button variant="ghost" onClick={()=>setChildren(children.filter(c=>c.id!==item.id))}><IconTrash size={17}/> Retirer cet enfant</Button>}
            </div></fieldset>;
          })}
          </section>
        </>:<AnswerFields kind={kind} registration/>}
        <p className="privacy">{notice}</p>
      </DataForm>:data&&<div className="notice grid gap-2">
        <p>Les inscriptions sont fermées pour le moment.</p>
        <a className="back" href="mailto:mariage.icclyon@gmail.com">Contacter l’équipe VDC/VDF</a>
      </div>}
  </Card>;
}
