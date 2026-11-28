import type {D1Database,D1PreparedStatement,D1Result} from "@cloudflare/workers-types";

export type Database=Pick<D1Database,"prepare"|"batch">;
type Value=string|number|null;
type Query={sql:string;params:Value[]};
type RawRows={columns?:string[];rows?:unknown[][]};
type QueryEnvelope<T>={success?:boolean;result?:T[]};
type RawResult={success?:boolean;results?:RawRows};

class RestStatement implements D1PreparedStatement {
  readonly database:RestD1;
  readonly query:Query;
  constructor(database:RestD1,query:Query){
    this.database=database;
    this.query=query;
  }
  bind(...values:unknown[]){
    const params=values.map(value=>{
      if(value===null||typeof value==="string"||typeof value==="number"&&Number.isFinite(value))return value;
      if(typeof value==="boolean")return Number(value);
      throw new TypeError("Paramètre SQLite incompatible.");
    });
    return new RestStatement(this.database,{sql:this.query.sql,params});
  }
  async all<T=Record<string,unknown>>(){
    const [result]=await this.database.request<D1Result<T>>("query",this.query);
    return result;
  }
  run<T=Record<string,unknown>>(){return this.all<T>();}
  async first<T=Record<string,unknown>>(colName?:string):Promise<T|null>{
    if(colName===undefined)return (await this.all<T>()).results[0]??null;
    const row=(await this.all<Record<string,T>>()).results[0];
    return row?.[colName]??null;
  }
  raw<T=unknown[]>(options:{columnNames:true}):Promise<[string[],...T[]]>;
  raw<T=unknown[]>(options?:{columnNames?:false}):Promise<T[]>;
  async raw<T=unknown[]>(options?:{columnNames?:boolean}){
    const [result]=await this.database.request<RawResult>("raw",this.query);
    const rows=(result.results?.rows??[]) as T[];
    return options?.columnNames?[result.results?.columns??[],...rows]:rows;
  }
}

export class RestD1 implements Database {
  private readonly endpoint:string;
  private readonly secret:string;
  constructor(account:string,database:string,token:string){
    this.endpoint=`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/d1/database/${encodeURIComponent(database)}`;
    this.secret=token;
  }
  prepare(sql:string){return new RestStatement(this,{sql,params:[]});}
  batch<T=unknown>(statements:D1PreparedStatement[]){
    if(statements.length===0)return Promise.resolve([]);
    const batch=statements.map(statement=>{
      if(!(statement instanceof RestStatement)||statement.database!==this)throw new TypeError("Requête préparée pour une autre base.");
      return statement.query;
    });
    return this.request<D1Result<T>>("query",{batch});
  }
  async request<T extends {success?:boolean}>(method:"query"|"raw",body:Query|{batch:Query[]}):Promise<T[]>{
    const response=await fetch(`${this.endpoint}/${method}`,{
      method:"POST",
      headers:{Authorization:`Bearer ${this.secret}`,"Content-Type":"application/json"},
      body:JSON.stringify(body),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15_000),
    });
    if(!response.ok)throw Error("D1 a refusé la requête.");
    const data=await response.json() as QueryEnvelope<T>;
    const length="batch" in body?body.batch.length:1;
    if(data.success!==true||!Array.isArray(data.result)||data.result.length!==length||data.result.some(result=>result?.success!==true))
      throw Error("D1 n’a pas exécuté la requête.");
    return data.result;
  }
}
