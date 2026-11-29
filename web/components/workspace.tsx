"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {parseAsStringEnum,useQueryState} from "nuqs";
import {IconArrowRight,IconCalendarEvent,IconCake,IconCheck,IconChevronDown,IconCopy,IconFolder,IconHeartHandshake,IconPlus} from "@tabler/icons-react";
import {api,ApiError} from "@/lib/api";
import {authClient} from "@/lib/auth-client";
import {dateFr,kindSchema,kinds,programs,stages,today,type Kind} from "@/lib/domain";
import {directoryPath} from "@/lib/couple-directory";
import {cn} from "@/lib/utils";
import {returnPath} from "@/lib/return-path";
import type {Birthday,Ceremony,DossierRow,Member,TeamPerson,Settings} from "@/lib/types";
import {Application,casePath,DataForm,ErrorNotice,Field,fieldPath,FormSelect,text} from "./forms";
import {CaseScreen} from "./case-screen";
import {Children} from "./children";
import {Team,TeamSettings} from "./team";
import {CoupleDirectory} from "./couple-directory";
import {Button,buttonVariants} from "./ui/button";
import {Badge} from "./ui/badge";
import {Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator} from "./ui/breadcrumb";
import {Card} from "./ui/card";
import {DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuTrigger} from "./ui/dropdown-menu";
import {Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle} from "./ui/empty";
import {Input} from "./ui/input";
import {Separator} from "./ui/separator";
import {SidebarInset, SidebarProvider, SidebarTrigger} from "./ui/sidebar";
import {Skeleton} from "./ui/skeleton";
import {Table as UiTable, TableBody, TableCell, TableHead, TableHeader, TableRow} from "./ui/table";
import {AppSidebar,workspaceLabels} from "./app-sidebar";

export type TeamData={people:TeamPerson[];assignments:{member_id:number;name:string;pole:string;role:string}[];
  birthdays:Birthday[];ceremonies:Ceremony[];manage:boolean;config:Settings|null};
type Space={member:Member;cases:DossierRow[];team:TeamData};
function Brand(){
  return <Link href="/inscriptions/" className="public-brand">
    <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><IconHeartHandshake size={20}/></span>
    <span><strong>VDC / VDF</strong><small className="block">ICC Lyon</small></span>
  </Link>;
}
function PublicShell({children,showHeader=true}:{children:React.ReactNode;showHeader?:boolean}){
  return <div className="public">
    {showHeader&&<header className="public-top"><Brand/><Link href="/">Espace équipe</Link></header>}
    <main>{children}</main>
  </div>;
}
function Login(){
  const router=useRouter();
  const [destination]=useQueryState("retour");
  return <PublicShell showHeader={false}><Card className="public-card narrow panel"><h1>Espace équipe</h1>
    <DataForm label="Se connecter" pendingLabel="Connexion…"
      secondaryAction={<Link className="back" href="/inscriptions/" aria-label="Formulaires d’inscription">Formulaires</Link>}
      onSubmit={async data=>{
      const {error}=await authClient.signIn.email({email:text(data,"email"),password:text(data,"password")});
      if(error)throw Error(error.status===401?"Adresse e-mail ou mot de passe incorrect. Vérifiez vos identifiants.":"La connexion a échoué. Réessayez dans un instant.");
      router.replace(returnPath(destination));
    }}>
      <Field label="Adresse e-mail"><Input type="email" name="email" autoComplete="username" required/></Field>
      <Field label="Mot de passe"><Input type="password" name="password" autoComplete="current-password" required/></Field>
    </DataForm></Card></PublicShell>;
}
function FormCatalog({internal=false}:{internal?:boolean}){
  const captions=["Pour les fiancés qui préparent leur mariage.","Pour les couples mariés civilement ou à la coutume, ou qui vivent ensemble, et souhaitent une bénédiction nuptiale.","Pour inscrire votre enfant à une présentation à l’église."];
  const actions=["S’inscrire en EP1MR","S’inscrire en EP1MT","Inscrire un enfant"];
  return <><h1>Formulaires</h1><div className={cn("application-grid",internal&&"[--application-card-min:17rem]")}>
    {kinds.map((kind,i)=>{
      const publicPath=`/inscriptions/${kind}/`;
      return <Card className="panel" key={kind}>
        <h2>{programs[kind]}</h2><p className="footnote">{captions[i]}</p>
        {internal?<PublicFormActions path={publicPath} program={programs[kind]}/>:
          <Link href={publicPath} className="back mt-auto">{actions[i]} <IconArrowRight className="size-4 shrink-0" aria-hidden/></Link>}
      </Card>;
    })}
  </div></>;
}
function PublicFormActions({path,program}:{path:string;program:string}){
  const [copyMessage,setCopyMessage]=useState("");
  const [manualUrl,setManualUrl]=useState("");
  const fallback=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(manualUrl){
      fallback.current?.focus();
      fallback.current?.select();
    }
  },[manualUrl]);

  async function copy(){
    const url=new URL(path,window.location.origin).href;
    setCopyMessage("");
    setManualUrl("");
    try{
      await navigator.clipboard.writeText(url);
      const local=["localhost","127.0.0.1","[::1]"].includes(window.location.hostname);
      setCopyMessage(local?"Lien local copié. Il fonctionne sur cet ordinateur.":"Lien copié. Collez-le dans WhatsApp.");
    }catch{
      setManualUrl(url);
    }
  }

  const Icon=copyMessage?IconCheck:IconCopy;
  return <div className="mt-auto grid w-full min-w-0 gap-2">
    <div className="actions">
      <Button type="button" variant="outline" aria-label={`Copier le lien public · ${program}`} onClick={()=>void copy()}>
        <Icon aria-hidden/> Copier le lien
      </Button>
      <Link href={path} className="back" aria-label={`Ouvrir le formulaire · ${program}`}>
        Ouvrir <IconArrowRight className="size-4 shrink-0" aria-hidden/>
      </Link>
    </div>
    <p role="status" className={copyMessage||manualUrl?"footnote":"sr-only"}>
      {copyMessage||(manualUrl?"Copie automatique indisponible. Copiez le lien ci-dessous.":"")}
    </p>
    {manualUrl&&<Field label="Lien public"><Input ref={fallback} value={manualUrl} readOnly onFocus={event=>event.currentTarget.select()}/></Field>}
  </div>;
}
export function Workspace({path}:{path:string[]}){
  const [first,second]=path;
  if(first==="connexion")return <Login/>;
  if(first==="inscriptions"){
    const parsed=kindSchema.safeParse(second);
    return <PublicShell>{parsed.success?<Application key={parsed.data} kind={parsed.data}/>:<FormCatalog/>}</PublicShell>;
  }
  return <Internal key={first||"home"} page={first||"home"}/>;
}
function Internal({page}:{page:string}){
  const router=useRouter();
  const [space,setSpace]=useState<Space>(), [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  const [registrationNotice,setRegistrationNotice]=useState("");
  const [currentCase]=useQueryState("id");
  const [ceremony,setCeremony]=useQueryState("ceremonie");
  const [application,setApplication]=useQueryState("inscrire",parseAsStringEnum<Kind>([...kinds]));
  const refresh=async()=>{setSpace(await api<Space>("/espace"));};
  useEffect(()=>{
    let live=true;
    api<Space>("/espace").then(value=>{if(live)setSpace(value);}).catch(error=>{
      if(!live)return;
      if(error instanceof ApiError&&error.status===401){
        const retour=returnPath(window.location.pathname+window.location.search);
        router.replace(retour==="/"?"/connexion/":`/connexion/?${new URLSearchParams({retour})}`);
      }
      else setError(error.message);
    });
    return()=>{live=false;};
  },[router,retry]);
  if(!space)return <PublicShell>{error?<div className="stack">
    <ErrorNotice error={error}/><Button className="justify-self-start" onClick={()=>{setError("");setRetry(attempt=>attempt+1);}}>Réessayer</Button>
  </div>:<div role="status" aria-label="Chargement de l’espace équipe" className="space-y-4 p-6"><Skeleton className="h-10 w-44"/><Skeleton className="h-48 w-full"/></div>}</PublicShell>;
  const {member,cases,team}=space;
  const active=page==="jour-j"||page==="dossiers"? cases.find(row=>row.id===currentCase)?.kind==="enfants"?"enfants":"couples":page;
  const logout=async()=>{await authClient.signOut();router.replace("/connexion/");};
  const register=(kind:Kind)=>{setRegistrationNotice("");void setApplication(kind);};
  return <SidebarProvider>
    <AppSidebar page={active} person={team.people.find(person=>person.id===member.id)??{...member,photo_version:null}} logout={()=>void logout()}/>
    <SidebarInset className="w-auto min-w-0 overflow-clip md:peer-data-[variant=inset]:rounded-2xl">
      <header className="workspace-bar">
        <SidebarTrigger aria-label="Basculer la navigation" className="min-h-11 min-w-11 rounded-xl focus-visible:outline-none md:min-h-8 md:min-w-8"/>
        <Separator orientation="vertical" className="mx-1 h-4 data-vertical:self-center"/>
        <Breadcrumb><BreadcrumbList>
          <BreadcrumbItem className="hidden sm:inline-flex">Espace équipe</BreadcrumbItem>
          <BreadcrumbSeparator className="hidden sm:block"/>
          <BreadcrumbItem><BreadcrumbPage>{workspaceLabels[page]||"VDC / VDF"}</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList></Breadcrumb>
      </header>
      <div className="workspace-content">
      {!application&&registrationNotice&&<p className="notice" role="status">{registrationNotice}</p>}
      {application?<Application key={application} kind={application} internal initialCeremony={ceremony}
        back={()=>void setApplication(null)}
        created={id=>{
          if(id){router.push(casePath(id));return;}
          setRegistrationNotice("Inscription enregistrée. Le dossier est disponible pour le référent.");
          void setApplication(null);
        }}/>:page==="home"?<Home cases={cases} team={team} allCases={!!member.director} register={register}/>:
      page==="couples"?<Formations cases={cases} allCases={!!member.director} register={register}/>:
      page==="repertoire-couples"?<CoupleDirectory/>:
      page==="enfants"?<Children cases={cases} team={team} member={member} refresh={refresh} register={id=>{void setCeremony(id);register("enfants");}}/>:
      page==="equipe"?<Team data={team} member={member} refresh={refresh}/>:
      page==="formulaires"?<FormCatalog internal/>:
      page==="parametres"?<TeamSettings data={team} member={member} refresh={refresh}/>:
      <CaseScreen key={currentCase} people={team.people} field={page==="jour-j"}/>}
    </div></SidebarInset>
  </SidebarProvider>;
}
export function Cell({label,children}:{label:string;children:React.ReactNode}){
  return <TableCell role="cell" className="row-detail whitespace-normal"><span className="cell-label" aria-hidden="true">{label}</span><div>{children}</div></TableCell>;
}
export function Table({cols,children}:{cols:string[];children:React.ReactNode}){
  return <UiTable className="responsive-table" role="table"><TableHeader role="rowgroup"><TableRow role="row">{cols.map(label=><TableHead role="columnheader" scope="col" key={label}>{label}</TableHead>)}</TableRow></TableHeader><TableBody role="rowgroup">{children}</TableBody></UiTable>;
}
export function NameCell({row,program=false}:{row:DossierRow;program?:boolean}){
  return <TableCell role="cell" className="whitespace-normal"><Link className="case-link" href={casePath(row.id)}>{row.title}</Link>{program&&<small>{programs[row.kind]}</small>}</TableCell>;
}
function CoupleIntakeMenu({register}:{register:(kind:Kind)=>void}){
  return <DropdownMenu>
    <DropdownMenuTrigger render={<Button/>}><IconPlus data-icon="inline-start" className="hidden min-[360px]:block" aria-hidden/> Inscrire un couple <IconChevronDown data-icon="inline-end" aria-hidden/></DropdownMenuTrigger>
    <DropdownMenuContent className="w-max max-w-[calc(100vw-2rem)]">
      <DropdownMenuItem className="px-3 whitespace-nowrap" onClick={()=>register("fiances")}>{programs.fiances}</DropdownMenuItem>
      <DropdownMenuItem className="px-3 whitespace-nowrap" onClick={()=>register("regularisation")}>{programs.regularisation}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
function Home({cases,team,allCases,register}:{cases:DossierRow[];team:TeamData;allCases:boolean;register:(kind:Kind)=>void}){
  const open=cases.filter(row=>row.stage<6
    &&(row.kind!=="enfants"||row.presence!=="present"||row.certificate!=="given")).slice(0,12);
  const day=today();
  const next=cases.filter(row=>row.blessing_day&&row.blessing_day>=day)
    .sort((first,second)=>first.blessing_day!.localeCompare(second.blessing_day!))[0];
  return <><header className="page-heading"><div><h1>Accueil</h1><p className="page-description">{dateFr(today())}</p></div>
    <CoupleIntakeMenu register={register}/></header>
    <Card className="panel dashboard-tasks">
      <h2>{allCases?"Prochaines actions de l’équipe":"Vos prochaines actions"}</h2>
      {open.length?<Table cols={["Dossier","Prochaine action","Référent","Échéance"]}>{open.map(row=><TableRow key={row.id} role="row"><NameCell row={row} program/><Cell label="Prochaine action">{row.action}</Cell><Cell label="Référent">{row.ref_name}</Cell><Cell label="Échéance">{row.due?dateFr(row.due):"—"}</Cell></TableRow>)}</Table>:
        <Empty><EmptyHeader><EmptyMedia variant="icon"><IconFolder/></EmptyMedia><EmptyTitle>Aucun dossier à suivre</EmptyTitle><EmptyDescription>{allCases?"Les dossiers en cours de l’équipe apparaîtront ici.":"Les dossiers qui vous sont affectés apparaîtront ici."}</EmptyDescription></EmptyHeader></Empty>}
    </Card>
    <div className="split-grid equal stretch">
      <Card className="panel"><h2 className="flex items-center gap-2"><IconCalendarEvent size={18} aria-hidden/> Prochaine bénédiction</h2>
        {next?<div className="grid gap-2">
          <p><strong>{dateFr(next.blessing_day)}</strong> <span className="footnote">· {next.title}</span></p>
          <Link className="back" href={fieldPath(next.id)}>Liste du jour J <IconArrowRight className="size-4" aria-hidden/></Link>
        </div>:<p className="footnote">{allCases?"Aucune date confirmée.":"Aucune date confirmée dans vos dossiers."}</p>}</Card>
      <Card className="panel"><h2 className="flex items-center gap-2"><IconCake size={18} aria-hidden/> Anniversaires de l’équipe</h2><BirthdayList birthdays={team.birthdays}/></Card>
    </div></>;
}
export function BirthdayList({birthdays,highlightToday=false}:{birthdays:Birthday[];highlightToday?:boolean}){
  const currentDay=highlightToday?today():null;
  return birthdays.length?<ul className="birthday-list">{birthdays.map(birthday=>
    <li className="birthday" key={birthday.name+birthday.date}>
      <span className="min-w-0 font-medium wrap-anywhere">{birthday.name}</span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <time className="footnote whitespace-nowrap" dateTime={birthday.date}>{dateFr(birthday.date,"d MMMM")}</time>
        {birthday.date===currentDay&&<Badge variant="secondary">Aujourd’hui</Badge>}
      </div>
    </li>)}</ul>:
    <p className="footnote">Aucun anniversaire dans les 30 prochains jours.</p>;
}
function Formations({cases,allCases,register}:{cases:DossierRow[];allCases:boolean;register:(kind:Kind)=>void}){
  const [filter,setFilter]=useQueryState("parcours",parseAsStringEnum(["fiances","regularisation"]));
  const rows=cases.filter(row=>row.kind!=="enfants"&&(!filter||row.kind===filter));
  return <><header className="page-heading"><div><h1>Formations</h1></div>
    <div className="actions shrink-0"><CoupleIntakeMenu register={register}/><Link href={directoryPath} className={cn(buttonVariants({variant:"outline"}),"min-h-11 md:min-h-8")}>Familles</Link></div></header>
    <Card className="panel"><div className="heading items-center"><h2>{allCases?"Tous les dossiers":"Dossiers suivis"}</h2><div className="w-full sm:w-36">
      <Field label="Parcours"><FormSelect value={filter??""}
        onValueChange={value=>void setFilter(value==="fiances"||value==="regularisation"?value:null)}
        options={[{value:"",label:"Tous"},{value:"fiances",label:"EP1MR"},{value:"regularisation",label:"EP1MT"}]}/></Field>
    </div></div>
    {rows.length?<Table cols={["Couple","Étape","Prochaine action","Référent"]}>{rows.map(row=><TableRow key={row.id} role="row"><NameCell row={row} program/><Cell label="Étape"><Badge variant="secondary">{row.kind!=="enfants"&&stages[row.kind][row.stage]}</Badge></Cell><Cell label="Prochaine action">{row.action}</Cell><Cell label="Référent">{row.ref_name}</Cell></TableRow>)}</Table>:
      <p className="footnote">{filter?"Aucun dossier pour ce parcours.":allCases?"Aucun dossier de couple.":"Aucun dossier de couple ne vous est affecté."}</p>}
    </Card></>;
}
