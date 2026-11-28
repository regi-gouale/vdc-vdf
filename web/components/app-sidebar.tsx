"use client";

import Link from "next/link";
import {IconAddressBook, IconCalendar, IconCamera, IconChevronUp, IconFileDescription, IconHeartHandshake, IconHome, IconLogout, IconSchool, IconSettings, IconUsers, IconX} from "@tabler/icons-react";
import {MemberAvatar} from "@/components/member-avatar";
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from "@/components/ui/dropdown-menu";
import {profilePhotoPath} from "@/lib/profile-photo";
import {directoryPath} from "@/lib/couple-directory";
import type {TeamPerson} from "@/lib/types";
import {Button} from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";

const mainLinks = [
  {page:"home", href:"/", label:"Accueil", icon:IconHome},
  {page:"couples", href:"/couples/", label:"Formations", icon:IconSchool},
  {page:"enfants", href:"/enfants/", label:"Présentation", icon:IconCalendar},
  {page:"repertoire-couples", href:directoryPath, label:"Familles", icon:IconAddressBook},
] as const;
const footerLinks = [
  {page:"formulaires", href:"/formulaires/", label:"Formulaires", icon:IconFileDescription},
  {page:"equipe", href:"/equipe/", label:"Équipe", icon:IconUsers},
  {page:"parametres", href:"/parametres/", label:"Paramètres", icon:IconSettings},
] as const;
export const workspaceLabels: Record<string,string> = {
  ...Object.fromEntries([...mainLinks,...footerLinks].map(({page,label})=>[page,label])),
  dossiers:"Dossier", "jour-j":"Liste du jour J",
};

function SidebarNavigation({links,page,label}:{
  links:typeof mainLinks|typeof footerLinks;page:string;label:string;
}){
  const {setOpenMobile}=useSidebar();
  return <nav aria-label={label}>
    <SidebarMenu className="gap-1">
      {links.map(({page:key,href,label,icon:Icon})=><SidebarMenuItem key={key}>
        <SidebarMenuButton className="min-h-11 md:min-h-9" isActive={page===key}
          tooltip={label} aria-current={page===key?"page":undefined}
          render={<Link href={href} onClick={()=>setOpenMobile(false)}/>}>
          <Icon aria-hidden/><span>{label}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>)}
    </SidebarMenu>
  </nav>;
}

export function AppSidebar({page, person, logout}: {page:string;person:TeamPerson;logout:()=>void}) {
  const {isMobile,setOpenMobile}=useSidebar();
  return <Sidebar variant="inset" collapsible="icon">
    <SidebarHeader className="relative px-2 py-3">
      <SidebarMenu><SidebarMenuItem>
        <SidebarMenuButton size="lg" className={isMobile?"pr-14":undefined} render={<Link href="/" onClick={()=>setOpenMobile(false)}/>}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground"><IconHeartHandshake size={18}/></span>
          <span className="grid min-w-0 text-left">
            <strong className="truncate text-sm font-semibold">VDC / VDF</strong>
            <span className="truncate text-xs text-muted-foreground">ICC Lyon</span>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem></SidebarMenu>
      {isMobile&&<Button variant="ghost" size="icon" className="absolute top-4 right-2 min-h-11 min-w-11"
        aria-label="Fermer la navigation" onClick={()=>setOpenMobile(false)}><IconX aria-hidden/></Button>}
    </SidebarHeader>
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupLabel>Espace équipe</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarNavigation links={mainLinks} page={page} label="Navigation principale"/>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter className="border-t border-sidebar-border px-2 pt-2 pb-3">
      <SidebarNavigation links={footerLinks} page={page} label="Navigation secondaire"/>
      <SidebarMenu><SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg"/>}>
            <MemberAvatar person={person} size="sm"/>
            <span className="truncate font-medium">{person.name}</span><IconChevronUp aria-hidden className="ml-auto"/>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-44">
            <DropdownMenuItem render={<Link href={profilePhotoPath}/>} onClick={()=>setOpenMobile(false)}><IconCamera/> Ma photo</DropdownMenuItem>
            <DropdownMenuItem onClick={logout}><IconLogout/> Se déconnecter</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem></SidebarMenu>
    </SidebarFooter>
  </Sidebar>;
}
