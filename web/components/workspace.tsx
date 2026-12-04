"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {parseAsStringEnum,useQueryState} from "nuqs";
import {IconArrowRight,IconCalendarEvent,IconCake,IconChevronDown,IconFolder,IconHeartHandshake,IconPlus} from "@tabler/icons-react";
import {sections,caseSection,type Permission,type Section} from "@/lib/workspace-access";
import {api,ApiError} from "@/lib/api";
import {authClient} from "@/lib/auth-client";
import {dateFr,kindSchema,kinds,programs,stages,today,type Kind} from "@/lib/domain";
import {directoryPath} from "@/lib/couple-directory";
import {cn} from "@/lib/utils";
import {returnPath} from "@/lib/return-path";
import type {Birthday,Ceremony,DossierRow,Member,TeamPerson,Settings} from "@/lib/types";
import {Application,casePath,DataForm,ErrorNotice,Field,fieldPath,FormSelect,text} from "./forms";
import {CaseScreen} from "./case-screen";
import {FormCatalog} from "./form-catalog";
import {Children} from "./children";
import {Team,TeamSettings} from "./team";
import {newPasswordInput} from "./account-settings";
import {CoupleDirectory} from "./couple-directory";
import {notifySuccess} from "./ui/toast";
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
import {ProfilePhotoEditor} from "./profile-photo-editor";
import {AppSidebar,workspaceLabels} from "./app-sidebar";

export type TeamData={people:TeamPerson[];assignments:{member_id:number;name:string;pole:string;role:string}[];
  birthdays:Birthday[];ceremonies:Ceremony[];intake:Record<Kind,boolean>;hasPublicCeremony:boolean;manage:boolean;config:Settings|null};
type Space={openFormCount?:number;permissions:Permission[];access:Section[];families?:number;member:Member;cases:DossierRow[];team:TeamData};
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
function Invitation(){
  const router=useRouter();
  const [token,setToken]=useState<string>();
  const [complete,setComplete]=useState(false);
  useEffect(()=>{
    setToken(window.location.hash.slice(1));
  },[]);
  return <PublicShell showHeader={false}><Card className="public-card narrow panel">
    <h1>Rejoindre l’équipe VDC/VDF</h1>
    {complete?<><p>Votre compte est prêt.</p><Link className="back" href="/connexion/">Se connecter</Link></>:
      token===undefined?<p role="status">Chargement…</p>:
      !token?<p>Ouvrez le lien reçu par e-mail pour choisir votre mot de passe.</p>:
      <DataForm label="Créer mon compte" onSubmit={async data=>{
        const password=text(data,"password");
        if(password!==text(data,"confirmation"))throw Error("Les mots de passe ne correspondent pas.");
        const {email}=await api<{email:string}>("/invitation",{token,password});
        window.history.replaceState(null,"",window.location.pathname+window.location.search);
        setComplete(true);
        const session=await authClient.signIn.email({email,password}).catch(()=>null);
        if(session&&!session.error)router.replace("/");
      }}>
        <Field label="Mot de passe"><Input name="password" {...newPasswordInput}/></Field>
        <Field label="Confirmer le mot de passe"><Input name="confirmation" {...newPasswordInput}/></Field>
        <p className="footnote">Au moins {newPasswordInput.minLength} caractères.</p>
      </DataForm>}
  </Card></PublicShell>;
}
export function Workspace({path}:{path:string[]}){
  const [first,second]=path;
  if(first==="connexion")return <Login/>;
  if(first==="invitation")return <Invitation/>;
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
  const {member,cases,team,access,permissions}=space;
  const pole=page==="admin-com"?"formulaires":page==="departement"?"equipe":undefined;
  const required:Permission|undefined=pole??({formulaires:"formsShortcut",equipe:"teamShortcut",parametres:"settingsShortcut","ma-photo":"photoShortcut",home:"home"} as Record<string,Permission>)[page]??(page in sections?page as Section:undefined);
  const active=pole??(page==="jour-j"||page==="dossiers"? cases.find(row=>row.id===currentCase)?.kind==="enfants"?"enfants":"couples":page);
  const logout=async()=>{await authClient.signOut();router.replace("/connexion/");};
  const register=(kind:Kind)=>void setApplication(kind);
  return <SidebarProvider>
    <AppSidebar access={permissions} page={active} person={team.people.find(person=>person.id===member.id)??{...member,photo_version:null}} logout={()=>void logout()}/>
    <SidebarInset className="w-auto min-w-0 overflow-clip md:peer-data-[variant=inset]:rounded-2xl">
      <header className="workspace-bar">
        <SidebarTrigger aria-label="Basculer la navigation" className="min-h-11 min-w-11 rounded-xl focus-visible:outline-none md:min-h-8 md:min-w-8"/>
        <Separator orientation="vertical" className="mx-1 h-4 data-vertical:self-center"/>
        <Breadcrumb><BreadcrumbList>
          <BreadcrumbItem className="hidden sm:inline-flex">Espace de travail</BreadcrumbItem>
          <BreadcrumbSeparator className="hidden sm:block"/>
          <BreadcrumbItem><BreadcrumbPage>{({formulaires:"Formulaires",equipe:"Équipe","ma-photo":"Ma photo"} as Record<string,string>)[page]||workspaceLabels[pole??page]||"VDC / VDF"}</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList></Breadcrumb>
      </header>
      <div className="workspace-content">
      {page==="home"&&!permissions.includes("home")?<Card className="panel"><h1>Espace de travail</h1><p>Retrouvez vos accès dans la navigation et dans le menu de votre compte.</p></Card>:(required&&!permissions.includes(required))||(application&&!access.includes(caseSection(application)))?<ErrorNotice error="Votre compte n’a pas accès à ce pôle."/>:application?<Application key={application} kind={application} internal initialCeremony={ceremony}
        back={()=>void setApplication(null)}
        created={id=>{
          notifySuccess(id?"Inscription enregistrée.":"Inscription enregistrée. Le dossier est disponible pour le référent.");
          if(id){router.push(casePath(id));return;}
          void setApplication(null);
        }}/>:page==="home"?<Home access={access} families={space.families??0} cases={cases} team={team} allCases={!!member.director} register={register}/>:
      page==="couples"?<Formations directory={access.includes("repertoire-couples")} cases={cases} allCases={!!member.director} register={register}/>:
      page==="repertoire-couples"?<CoupleDirectory/>:
      page==="enfants"?<Children cases={cases} team={team} member={member} refresh={refresh} register={id=>{void setCeremony(id);register("enfants");}}/>:
      page==="ma-photo"?<Card className="panel"><h1>Ma photo</h1><ProfilePhotoEditor person={team.people.find(person=>person.id===member.id)!} saved={async message=>{await refresh();notifySuccess(message);}}/></Card>:
      pole==="formulaires"&&!permissions.includes("formsShortcut")?<Card className="panel"><h1>Admin et Com</h1><p>Formulaires ouverts aux inscriptions · {space.openFormCount}</p></Card>:
      pole==="equipe"&&!permissions.includes("teamShortcut")?<Card className="panel"><h1>Vie du département</h1><h2>Anniversaires à venir</h2><BirthdayList birthdays={team.birthdays}/></Card>:
      page==="equipe"||pole==="equipe"?<Team data={team} member={member} refresh={refresh}/>:
      page==="formulaires"||pole==="formulaires"?<FormCatalog team={team} refresh={refresh}/>:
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
function Home({cases,team,allCases,register,access,families}:{access:Section[];families:number;cases:DossierRow[];team:TeamData;allCases:boolean;register:(kind:Kind)=>void}){
  const open=cases.filter(row=>row.stage<6
    &&(row.kind!=="enfants"||row.presence!=="present"||row.certificate!=="given")).slice(0,12);
  const day=today();
  const next=cases.filter(row=>row.blessing_day&&row.blessing_day>=day)
    .sort((first,second)=>first.blessing_day!.localeCompare(second.blessing_day!))[0];
  return <><header className="page-heading"><div><h1>Tableau de bord</h1><p className="page-description">{dateFr(today())}</p></div>
    {access.includes("couples")&&<CoupleIntakeMenu register={register}/>}</header>
    {allCases&&<Card className="panel"><h2>Synthèse du département</h2><ul className="grid gap-3 sm:grid-cols-2">{(Object.entries({
      couples:cases.filter(row=>row.kind!=="enfants").length+" dossiers de mariage",
      "repertoire-couples":families+" familles au répertoire",
      formulaires:Object.values(team.intake).filter(Boolean).length+" formulaires ouverts",
      enfants:team.ceremonies.filter(event=>event.day>=day).length+" cérémonies à venir",
      equipe:team.people.length+" membres",
    }) as [Section,string][]).map(([key,value])=><li key={key}><Link className="case-link" href={"/"+key+"/"}>{sections[key].label}</Link><small className="block">{value}</small></li>)}</ul></Card>}
    <Card className="panel dashboard-tasks">
      <h2>{allCases?"Prochaines actions de l’équipe":"Vos prochaines actions"}</h2>
      {open.length?<Table cols={["Dossier","Prochaine action","Référent","Échéance"]}>{open.map(row=><TableRow key={row.id} role="row"><NameCell row={row} program/><Cell label="Prochaine action">{row.action}</Cell><Cell label="Référent">{row.ref_name}</Cell><Cell label="Échéance">{row.due?dateFr(row.due):"—"}</Cell></TableRow>)}</Table>:
        <Empty><EmptyHeader><EmptyMedia variant="icon"><IconFolder/></EmptyMedia><EmptyTitle>Aucun dossier à suivre</EmptyTitle><EmptyDescription>{allCases?"Les dossiers en cours de l’équipe apparaîtront ici.":"Les dossiers qui vous sont affectés apparaîtront ici."}</EmptyDescription></EmptyHeader></Empty>}
    </Card>
    <div className="split-grid equal stretch">
      {access.includes("couples")&&<Card className="panel"><h2 className="flex items-center gap-2"><IconCalendarEvent size={18} aria-hidden/> Prochaine bénédiction</h2>
        {next?<div className="grid gap-2">
          <p><strong>{dateFr(next.blessing_day)}</strong> <span className="footnote">· {next.title}</span></p>
          <Link className="back" href={fieldPath(next.id)}>Liste du jour J <IconArrowRight className="size-4" aria-hidden/></Link>
        </div>:<p className="footnote">{allCases?"Aucune date confirmée.":"Aucune date confirmée dans vos dossiers."}</p>}</Card>}
      {access.includes("equipe")&&<Card className="panel"><h2 className="flex items-center gap-2"><IconCake size={18} aria-hidden/> Anniversaires de l’équipe</h2><BirthdayList birthdays={team.birthdays}/></Card>}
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
function Formations({cases,allCases,register,directory}:{directory:boolean;cases:DossierRow[];allCases:boolean;register:(kind:Kind)=>void}){
  const [filter,setFilter]=useQueryState("parcours",parseAsStringEnum(["fiances","regularisation"]));
  const rows=cases.filter(row=>row.kind!=="enfants"&&(!filter||row.kind===filter));
  return <><header className="page-heading"><div><h1>Formations</h1></div>
    <div className="actions shrink-0"><CoupleIntakeMenu register={register}/>{directory&&<Link href={directoryPath} className={cn(buttonVariants({variant:"outline"}),"min-h-11 md:min-h-8")}>Familles</Link>}</div></header>
    <Card className="panel"><div className="heading items-center"><h2>{allCases?"Tous les dossiers":"Dossiers suivis"}</h2><div className="w-full sm:w-36">
      <Field label="Parcours"><FormSelect value={filter??""}
        onValueChange={value=>void setFilter(value==="fiances"||value==="regularisation"?value:null)}
        options={[{value:"",label:"Tous"},{value:"fiances",label:"EP1MR"},{value:"regularisation",label:"EP1MT"}]}/></Field>
    </div></div>
    {rows.length?<Table cols={["Couple","Étape","Prochaine action","Référent"]}>{rows.map(row=><TableRow key={row.id} role="row"><NameCell row={row} program/><Cell label="Étape"><Badge variant="secondary">{row.kind!=="enfants"&&stages[row.kind][row.stage]}</Badge></Cell><Cell label="Prochaine action">{row.action}</Cell><Cell label="Référent">{row.ref_name}</Cell></TableRow>)}</Table>:
      <p className="footnote">{filter?"Aucun dossier pour ce parcours.":allCases?"Aucun dossier de couple.":"Aucun dossier de couple ne vous est affecté."}</p>}
    </Card></>;
}
