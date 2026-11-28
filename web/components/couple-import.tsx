"use client";

import {useId,useState} from "react";
import {IconDownload} from "@tabler/icons-react";
import {api} from "@/lib/api";
import {directoryApi,maxImportRows,type ImportResult} from "@/lib/couple-directory";
import type {WorkbookPreview} from "@/lib/couple-workbook";
import {ErrorNotice,Field} from "./forms";
import {Button} from "./ui/button";
import {Input} from "./ui/input";

export function CoupleImport({imported}:{imported:()=>void}){
  const [source,setSource]=useState<WorkbookPreview>();
  const [result,setResult]=useState<ImportResult>();
  const [pending,setPending]=useState<"lecture"|"import">();
  const [error,setError]=useState("");
  const hint=useId();
  const importCount=source?.rows.length??0;

  async function selectFile(file?:File){
    setSource(undefined);
    setResult(undefined);
    setError("");
    if(!file)return;
    setPending("lecture");
    try{
      const {readCoupleWorkbook,maxWorkbookBytes}=await import("@/lib/couple-workbook");
      if(file.size>maxWorkbookBytes)throw Error("Choisissez un fichier Excel de 5 Mo maximum.");
      setSource(readCoupleWorkbook(await file.arrayBuffer()));
    }catch(error){
      setError(error instanceof Error?error.message:"Le fichier n’a pas pu être lu.");
    }finally{setPending(undefined);}
  }

  async function confirm(){
    if(!source?.rows.length||pending||result)return;
    setPending("import");
    setError("");
    try{
      const outcome=await api<ImportResult>(`${directoryApi}/import`,{rows:source.rows});
      setResult(outcome);
      imported();
    }catch(error){setError(error instanceof Error?error.message:"L’import n’a pas abouti.");}
    finally{setPending(undefined);}
  }

  async function download(){
    setError("");
    try{const {downloadCoupleTemplate}=await import("@/lib/couple-workbook");downloadCoupleTemplate();}
    catch{setError("Le modèle n’a pas pu être téléchargé.");}
  }

  return <div className="stack">
    <div className="grid gap-2">
      <Field label="Fichier Excel"><Input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="h-auto py-2" aria-describedby={hint} disabled={!!pending} onChange={event=>void selectFile(event.currentTarget.files?.[0])}/></Field>
      <p className="footnote" id={hint}>Première feuille d’un fichier .xlsx, jusqu’à {maxImportRows.toLocaleString("fr-FR")} lignes et 5 Mo. Séparez les prénoms des enfants par des points-virgules.</p>
    </div>
    <ErrorNotice error={error}/>
    {pending==="lecture"&&<p role="status">Lecture du fichier…</p>}
    {result?<div className="stack" role="status">
      <p className="notice">{result.inserted} {result.inserted===1?"couple ajouté":"couples ajoutés"}.
        {" "}{result.duplicateRows.length} {result.duplicateRows.length===1?"doublon ignoré":"doublons ignorés"}.</p>
      {!!result.duplicateRows.length&&<details className="details-panel"><summary>Lignes ignorées pour doublon</summary>
        <p className="footnote wrap-anywhere">{result.duplicateRows.join(", ")}</p></details>}
    </div>:source&&<>
      <p role="status">{source.rows.length} {source.rows.length===1?"ligne prête":"lignes prêtes"} à importer.
        {!!source.errors.length&&` ${source.errors.length} ${source.errors.length===1?"ligne à corriger":"lignes à corriger"}.`}</p>
      {source.rows.length>0&&<ul className="plain rounded-xl border p-3 text-sm">
        {source.rows.slice(0,5).map(({line,couple})=><li key={line}><strong>{couple.familyName}</strong> · {couple.husband} et {couple.wife}</li>)}
        {source.rows.length>5&&<li className="text-muted-foreground">Et {source.rows.length-5} autres.</li>}
      </ul>}
      {source.rows.length===0&&source.errors.length===0&&<p className="notice">Le fichier contient les en-têtes, mais aucune ligne de couple.</p>}
      {!!source.errors.length&&<details className="details-panel" open>
        <summary>Lignes à corriger</summary>
        <ul className="plain max-h-56 overflow-y-auto text-sm">{source.errors.map(({line,message})=><li key={line}><strong>Ligne {line}</strong> · {message}</li>)}</ul>
      </details>}
    </>}
    <div className="actions">
      {importCount>0&&!result&&<Button disabled={!!pending} onClick={()=>void confirm()}
        aria-label={pending==="import"?undefined:`Importer ${importCount} ${importCount===1?"couple":"couples"}`}>
        {pending==="import"?"Import…":"Importer"}
      </Button>}
      <Button variant="outline" aria-label="Télécharger le modèle Excel" onClick={()=>void download()}><IconDownload aria-hidden/> Modèle Excel</Button>
    </div>
  </div>;
}
