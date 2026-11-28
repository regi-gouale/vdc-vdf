"use client";

import {useEffect,useId,useState} from "react";
import {IconTrash} from "@tabler/icons-react";
import {api} from "@/lib/api";
import {profilePhotoBase64Limit,profilePhotoSide} from "@/lib/profile-photo";
import type {TeamPerson} from "@/lib/types";
import {ErrorNotice,Field,submitData} from "./forms";
import {MemberAvatar} from "./member-avatar";
import {Button} from "./ui/button";
import {Input} from "./ui/input";

const formats=["image/jpeg","image/png","image/webp","image/avif","image/heic","image/heif"];
const maxFileSize=20*1024*1024;

async function preparePhoto(src:string){
  const image=new Image();
  image.src=src;
  try{await image.decode();}catch{throw Error("Cette image ne peut pas être ouverte. Essayez avec un fichier JPEG ou PNG.");}
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=profilePhotoSide;
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx) throw Error("Le navigateur n’a pas pu préparer la photo.");
  ctx.fillStyle="#fff";
  ctx.fillRect(0,0,profilePhotoSide,profilePhotoSide);
  const side=Math.min(image.naturalWidth,image.naturalHeight);
  ctx.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,profilePhotoSide,profilePhotoSide);
  for(const quality of [0.86,0.7,0.55,0.38]){
    const jpeg=canvas.toDataURL("image/jpeg",quality).slice("data:image/jpeg;base64,".length);
    if(jpeg.length<=profilePhotoBase64Limit) return jpeg;
  }
  throw Error("La photo reste trop volumineuse. Essayez avec une autre image.");
}

export function ProfilePhotoEditor({person,saved}:{person:TeamPerson;saved:(message:string)=>Promise<void>}){
  const [source,setSource]=useState<string>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const hint=useId();
  useEffect(()=>()=>{if(source)URL.revokeObjectURL(source);},[source]);

  async function update(remove=false){
    if(pending||(!remove&&!source))return;
    setPending(true);
    setError("");
    try{
      const jpeg=remove||!source?null:await preparePhoto(source);
      await api("/equipe/photo",{jpeg});
      await saved(remove?"Photo de profil retirée.":"Photo de profil enregistrée.");
    }catch(error){
      setError(error instanceof Error?error.message:"La photo n’a pas pu être enregistrée.");
    }finally{
      setPending(false);
    }
  }

  return <form className="stack" onSubmit={event=>submitData(event,()=>void update())} aria-busy={pending}>
    <div className="flex items-center gap-4">
      <MemberAvatar person={person} preview={source} className="size-20"/>
      <div className="min-w-0">
        <p className="footnote">Votre photo est visible par les membres de l’équipe.</p>
      </div>
    </div>
    <Field label="Choisir une photo"><Input type="file" name="photo" aria-describedby={hint} accept={formats.join(",")}
      className="h-auto py-2" disabled={pending} required onChange={event=>{
        const file=event.currentTarget.files?.[0];
        const error=file&&file.size>maxFileSize?"Choisissez une photo de 20 Mo maximum."
          :file?.type&&!formats.includes(file.type)?"Choisissez une image JPEG, PNG, WebP, AVIF ou HEIC.":"";
        if(error)event.currentTarget.value="";
        setSource(file&&!error?URL.createObjectURL(file):undefined);
        setError(error);
      }}/></Field>
    <p id={hint} className="footnote">20 Mo maximum. La photo est recadrée au carré autour du centre.</p>
    <ErrorNotice error={error}/>
    <div className="actions">
      <Button type="submit" className="min-h-11" aria-label={pending?undefined:"Enregistrer la photo"} disabled={pending||!source}>
        {pending?"Enregistrement…":"Enregistrer"}
      </Button>
      {person.photo_version&&<Button type="button" variant="outline" className="min-h-11" aria-label="Retirer la photo"
        disabled={pending} onClick={()=>void update(true)}>
        <IconTrash aria-hidden/> Retirer
      </Button>}
    </div>
  </form>;
}
