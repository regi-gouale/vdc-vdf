"use client";

import {sections,type Permission} from "@/lib/workspace-access";
import Link from "next/link";
import {
  IconBuildingCommunity, IconCalendarEvent, IconChevronUp, IconForms,
  IconHeartHandshake, IconHearts, IconLayoutDashboard, IconLogout, IconMessages,
  IconSettings, IconSpeakerphone, IconUsersGroup, IconX,
} from "@tabler/icons-react";
import {MemberAvatar} from "@/components/member-avatar";
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger} from "@/components/ui/dropdown-menu";

import {directoryPath} from "@/lib/couple-directory";
import type {TeamPerson} from "@/lib/types";
import {Button} from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";

const mainLinks = [
  {page:"home", href:"/", label:"Tableau de bord", icon:IconLayoutDashboard},
  {page:"couples", href:"/couples/", ...sections.couples, icon:IconHearts},
  {page:"repertoire-couples", href:directoryPath, ...sections["repertoire-couples"], icon:IconMessages},
  {page:"formulaires", href:"/admin-com/", ...sections.formulaires, icon:IconSpeakerphone},
  {page:"enfants", href:"/enfants/", ...sections.enfants, icon:IconCalendarEvent},
  {page:"equipe", href:"/departement/", ...sections.equipe, icon:IconBuildingCommunity},
] as const;
export const workspaceLabels: Record<string,string> = {
  ...Object.fromEntries(mainLinks.map(({page,label})=>[page,label])),
  parametres:"Paramètres", dossiers:"Dossier", "jour-j":"Liste du jour J",
};

function SidebarNavigation({links,page,label}:{
  links:ReadonlyArray<(typeof mainLinks)[number]>;page:string;label:string;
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

export function AppSidebar({page, person, logout, access}: {access:Permission[];page:string;person:TeamPerson;logout:()=>void}) {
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
        <SidebarGroupLabel>Espace de travail</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarNavigation links={mainLinks.filter(link=>access.includes(link.page))} page={page} label="Navigation principale"/>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter className="border-t border-sidebar-border px-2 pt-2 pb-3">

      <SidebarMenu><SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg"/>}>
            <MemberAvatar person={person} size="sm"/>
            <span className="truncate font-medium">{person.name}</span><IconChevronUp aria-hidden className="ml-auto"/>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-48 rounded-xl shadow-sm [&_[role=menuitem]]:min-h-11 md:[&_[role=menuitem]]:min-h-9">
            {access.includes("formsShortcut")&&<DropdownMenuItem render={<Link href="/formulaires/"/>} onClick={()=>setOpenMobile(false)}><IconForms/> Formulaires</DropdownMenuItem>}
            {access.includes("teamShortcut")&&<DropdownMenuItem render={<Link href="/equipe/"/>} onClick={()=>setOpenMobile(false)}><IconUsersGroup/> Équipe</DropdownMenuItem>}
            {(access.includes("settingsShortcut")||access.includes("photoShortcut"))&&<DropdownMenuItem render={<Link href="/parametres/"/>} onClick={()=>setOpenMobile(false)}><IconSettings/> Paramètres</DropdownMenuItem>}
            {access.some(permission=>permission.endsWith("Shortcut"))&&<DropdownMenuSeparator/>}
            <DropdownMenuItem onClick={logout}><IconLogout/> Se déconnecter</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem></SidebarMenu>
    </SidebarFooter>
  </Sidebar>;
}
