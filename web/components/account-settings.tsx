"use client";

import {useId,useState} from "react";
import {api} from "@/lib/api";
import {authClient} from "@/lib/auth-client";
import {passwordMaxLength,passwordMinLength} from "@/lib/account-password";
import type {TeamPerson} from "@/lib/types";
import {DataForm,Field,FormSelect,text} from "./forms";
import {EditorDialog} from "./editor-dialog";
import {FieldLabel} from "./ui/field";
import {Input} from "./ui/input";
import {Switch} from "./ui/switch";

type AccountDialogProps={close:()=>void;saved:()=>Promise<void>};
export const teamAccountLabel=({name,email}:TeamPerson)=>email?`${name} · ${email}`:name;

export const newPasswordInput={
  type:"password",
  autoComplete:"new-password",
  minLength:passwordMinLength,
  maxLength:passwordMaxLength,
  required:true,
};

export function ProfileNameDialog({name,close,saved}:AccountDialogProps&{name:string}){
  return <EditorDialog title="Modifier mon nom" description="Mon compte" close={close}>
    <DataForm label="Enregistrer mon nom" onSubmit={async form=>{
      await api("/equipe/nom",{name:text(form,"name").trim()});
      await saved();
    }}>
      <Field label="Nom d’affichage"><Input name="name" defaultValue={name} autoComplete="name" maxLength={120} required/></Field>
      <p className="footnote">Ce nom apparaît dans l’équipe et sur les dossiers que vous suivez.</p>
    </DataForm>
  </EditorDialog>;
}

export function PasswordChangeDialog({close,saved}:AccountDialogProps){
  return <EditorDialog title="Changer le mot de passe" description="Mon compte" close={close}>
    <DataForm label="Enregistrer le mot de passe" onSubmit={async form=>{
      const newPassword=text(form,"newPassword");
      if(newPassword!==text(form,"confirmation"))throw Error("Les nouveaux mots de passe ne correspondent pas.");
      const {error}=await authClient.changePassword({currentPassword:text(form,"currentPassword"),newPassword});
      if(error)throw Error(error.code==="INVALID_PASSWORD"
        ?"Le mot de passe actuel est incorrect."
        :"Le mot de passe n’a pas pu être modifié. Vérifiez votre session et réessayez.");
      await saved();
    }}>
      <Field label="Mot de passe actuel"><Input name="currentPassword" type="password" autoComplete="current-password" maxLength={passwordMaxLength} required/></Field>
      <Field label="Nouveau mot de passe"><Input name="newPassword" {...newPasswordInput}/></Field>
      <Field label="Confirmer le nouveau mot de passe"><Input name="confirmation" {...newPasswordInput}/></Field>
      <p className="footnote">Au moins {passwordMinLength} caractères. Les autres sessions seront fermées.</p>
    </DataForm>
  </EditorDialog>;
}

export function InviteMemberDialog({close,saved}:AccountDialogProps){
  return <EditorDialog title="Inviter un membre" description="Le membre recevra un lien pour choisir son mot de passe." close={close}>
    <DataForm label="Envoyer l’invitation" onSubmit={async form=>{
      await api("/equipe/inviter",{email:text(form,"email")});
      await saved();
    }}>
      <Field label="Adresse e-mail"><Input name="email" type="email" autoComplete="email" maxLength={254} required/></Field>
    </DataForm>
  </EditorDialog>;
}

export function CollaboratorAccountDialog({close,saved}:AccountDialogProps){
  return <EditorDialog title="Créer un compte collaborateur" description="Comptes de l’équipe" close={close}>
    <DataForm label="Créer le compte" onSubmit={async form=>{
      await api("/equipe/compte",{name:text(form,"name"),email:text(form,"email"),password:text(form,"password")});
      await saved();
    }}>
      <Field label="Adresse e-mail"><Input name="email" type="email" autoComplete="off" maxLength={254} required/></Field>
      <Field label="Mot de passe initial"><Input name="password" {...newPasswordInput}/></Field>
      <Field label="Nom d’affichage (facultatif)"><Input name="name" autoComplete="off" maxLength={120}/></Field>
      <p className="footnote">Au moins {passwordMinLength} caractères. Le collaborateur pourra changer son mot de passe après connexion.</p>
    </DataForm>
  </EditorDialog>;
}

export function TeamPermissionsDialog({people,close,saved}:AccountDialogProps&{people:TeamPerson[]}){
  const [selection,setSelection]=useState<{target:number;pastoral:boolean}|null>(null);
  const switchId=useId(),descriptionId=useId();
  const collaborators=people.filter(person=>!person.director);
  return <EditorDialog title="Droits des collaborateurs" description="Décisions pastorales" close={close}>
    <div className="stack">
      {collaborators.length?<Field label="Collaborateur">
        <FormSelect value={selection?String(selection.target):null}
          options={collaborators.map(person=>({value:String(person.id),label:teamAccountLabel(person)}))}
          onValueChange={value=>{
            const person=collaborators.find(item=>String(item.id)===value);
            setSelection(person?{target:person.id,pastoral:!!person.pastoral}:null);
          }}/>
      </Field>:<p className="footnote">Créez d’abord un compte pour le collaborateur à habiliter.</p>}
      {selection&&<DataForm label="Enregistrer l’habilitation" onSubmit={async()=>{
        await api("/equipe/habilitation",selection);
        await saved();
      }}>
        <div className="flex min-h-11 items-center justify-between gap-4">
          <FieldLabel htmlFor={switchId}>Consigner les décisions pastorales</FieldLabel>
          <Switch id={switchId} aria-describedby={descriptionId} checked={selection.pastoral}
            onCheckedChange={pastoral=>setSelection({...selection,pastoral})}/>
        </div>
        <p id={descriptionId} className="footnote">Cette habilitation permet de consigner les décisions des pasteurs et de confirmer les dates de bénédiction sur les dossiers que la personne peut modifier.</p>
      </DataForm>}
    </div>
  </EditorDialog>;
}
