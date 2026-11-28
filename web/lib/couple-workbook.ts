import {read,SSF,utils,writeFileXLSX,type WorkBook} from "xlsx";
import {coupleSchemaToday,foldName,maxImportRows,splitChildren,type CoupleInput,type ImportRow} from "./couple-directory.ts";

type Column=keyof CoupleInput;
const columns=[
  ["familyName","Nom de famille",["nom","famille","nom de famille du couple"]],
  ["husband","Prénom(s) de monsieur",["prénom monsieur","prénoms monsieur","prénom de monsieur","prénom du mari","monsieur"]],
  ["wife","Prénom(s) de madame",["prénom madame","prénoms madame","prénom de madame","prénom de l’épouse","madame"]],
  ["children","Enfants",["prénoms des enfants","prénoms enfants","noms des enfants"]],
  ["marriageDay","Date de mariage",["mariage","date mariage","date du mariage"]],
] as const;
const headers=new Map(columns.flatMap(([key,label,aliases])=>[label,...aliases].map(value=>[headerKey(value),key] as const)));

function headerKey(value:string){return foldName(value).replace(/[^a-z0-9]/g,"");}

function textCell(value:unknown){return typeof value==="string"?value.trim():value;}

function excelDay(value:unknown,date1904:boolean):string|null {
  if(value===""||value===undefined)return null;
  if(typeof value==="number"){
    const parsed=SSF.parse_date_code(value,{date1904}) as {y:number;m:number;d:number}|null;
    return parsed?formatDay(parsed.y,parsed.m,parsed.d):"";
  }
  if(typeof value!=="string")return "";
  const text=value.trim();
  if(!text)return null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(text))return text;
  const date=/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(text);
  return date?formatDay(Number(date[3]),Number(date[2]),Number(date[1])):"";
}

function formatDay(year:number,month:number,day:number){
  return [String(year).padStart(4,"0"),String(month).padStart(2,"0"),String(day).padStart(2,"0")].join("-");
}

export type WorkbookPreview={rows:ImportRow[];errors:{line:number;message:string}[]};
export const maxWorkbookBytes=5_000_000;

export function readCoupleWorkbook(buffer:ArrayBuffer):WorkbookPreview{
  if(buffer.byteLength>maxWorkbookBytes)throw Error("Choisissez un fichier Excel de 5 Mo maximum.");
  const bytes=new Uint8Array(buffer,0,Math.min(buffer.byteLength,4));
  if(bytes[0]!==0x50||bytes[1]!==0x4b||bytes[2]!==0x03||bytes[3]!==0x04)throw Error("Choisissez un classeur Excel au format .xlsx.");
  let book:WorkBook;
  try{book=read(buffer,{sheets:0,sheetRows:maxImportRows+2,cellHTML:false,cellFormula:false,cellText:false});}
  catch{throw Error("Ce classeur Excel n’a pas pu être lu. Vérifiez le fichier .xlsx.");}
  const sheet=book.Sheets[book.SheetNames[0]];
  if(!sheet?.["!ref"])throw Error("La première feuille du fichier est vide.");
  const range=utils.decode_range(sheet["!ref"]);
  const fullRange=utils.decode_range(sheet["!fullref"]??sheet["!ref"]);
  if(fullRange.e.r>maxImportRows)throw Error(`Le classeur dépasse ${maxImportRows} lignes de données. Répartissez-les dans plusieurs fichiers.`);

  const indexes=new Map<Column,number>();
  for(let col=range.s.c;col<=range.e.c;col++){
    const value=sheet[utils.encode_cell({r:0,c:col})]?.v;
    const key=typeof value==="string"?headers.get(headerKey(value)):undefined;
    if(!key)continue;
    if(indexes.has(key))throw Error("Une colonne du modèle est présente plusieurs fois.");
    indexes.set(key,col);
  }
  const missing=columns.slice(0,3).filter(([key])=>!indexes.has(key)).map(([,label])=>label);
  if(missing.length)throw Error(`Colonnes obligatoires manquantes dans la première ligne : ${missing.join(", ")}.`);

  const result:WorkbookPreview={rows:[],errors:[]};
  const schema=coupleSchemaToday();
  for(let row=1;row<=range.e.r;row++){
    const cell=(column:Column):unknown=>{
      const col=indexes.get(column);
      return col===undefined?undefined:textCell(sheet[utils.encode_cell({r:row,c:col})]?.v);
    };
    const familyName=cell("familyName"),husband=cell("husband"),wife=cell("wife");
    const children=cell("children"),day=cell("marriageDay");
    if([familyName,husband,wife,children,day].every(value=>value===undefined||value===""))continue;
    const data=schema.safeParse({familyName:familyName??"",husband:husband??"",wife:wife??"",
      children:typeof children==="string"?splitChildren(children):children??[],
      marriageDay:excelDay(day,!!book.Workbook?.WBProps?.date1904),
    });
    if(data.success)result.rows.push({line:row+1,couple:data.data});
    else{
      const issue=data.error.issues[0];
      const label=columns.find(([key])=>key===issue.path[0])?.[1];
      const description=issue.path[0]==="marriageDay"?"Saisissez une date valide au format JJ/MM/AAAA, passée ou égale à aujourd’hui."
        :issue.code==="invalid_type"?"Saisissez ce champ sous forme de texte.":issue.message;
      result.errors.push({line:row+1,message:label?`${label} — ${description}`:description});
    }
  }
  return result;
}

export function downloadCoupleTemplate(){
  const book=utils.book_new();
  const sheet=utils.aoa_to_sheet([columns.map(([,label])=>label)]);
  sheet["!cols"]=columns.map(()=>({wch:25}));
  utils.book_append_sheet(book,sheet,"Couples");
  writeFileXLSX(book,"modele-repertoire-couples.xlsx");
}
