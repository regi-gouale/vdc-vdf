"use client";

import {api} from "@/lib/api";
import {authClient} from "@/lib/auth-client";
import {passwordMaxLength,passwordMinLength} from "@/lib/account-password";
import {DataForm,Field,text} from "./forms";
import {EditorSheet} from "./editor-sheet";
import {Input} from "./ui/input";

type AccountSheetProps={close:()=>void;saved:()=>Promise<void>};

const newPasswordInput={
  type:"password",
  autoComplete:"new-password",
  minLength:passwordMinLength,
  maxLength:passwordMaxLength,
  required:true,
};

export function PasswordChangeSheet({close,saved}:AccountSheetProps){
  return <EditorSheet title="Changer le mot de passe" description="Mon compte" close={close}>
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
  </EditorSheet>;
}

export function CollaboratorAccountSheet({close,saved}:AccountSheetProps){
  return <EditorSheet title="Créer un compte collaborateur" description="Comptes de l’équipe" close={close}>
    <DataForm label="Créer le compte" onSubmit={async form=>{
      await api("/equipe/compte",{name:text(form,"name"),email:text(form,"email"),password:text(form,"password")});
      await saved();
    }}>
      <Field label="Adresse e-mail"><Input name="email" type="email" autoComplete="off" maxLength={254} required/></Field>
      <Field label="Mot de passe initial"><Input name="password" {...newPasswordInput}/></Field>
      <Field label="Nom d’affichage (facultatif)"><Input name="name" autoComplete="off" maxLength={120}/></Field>
      <p className="footnote">Au moins {passwordMinLength} caractères. Le collaborateur pourra changer son mot de passe après connexion.</p>
    </DataForm>
  </EditorSheet>;
}
