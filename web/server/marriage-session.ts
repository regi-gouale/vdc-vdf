import {z} from "zod";
import {isoDay} from "../lib/domain.ts";
import {sessionGroups,type SessionLogistics,type PlannedSession} from "../lib/marriage-session.ts";
import {all,conflict,execute,invalid,select} from "./lib.ts";
import type {Database} from "./d1.ts";

async function copyTrainingChecklist(db:Database,name:string,opens:string,audience:string,source:string){
  try{
    await db.batch([
      // A missing source violates the audience constraint; an existing name violates the primary key.
      // Either failure rolls back the batch before an existing checklist can be touched.
      execute(db,`INSERT INTO marriage_training(name,opens,audience)
        VALUES(?,?,(SELECT ? FROM marriage_training WHERE name=?))`,name,opens,audience,source),
      // Removing the automatically seeded sections also removes their steps.
      execute(db,"DELETE FROM marriage_training_section WHERE formation=?",name),
      execute(db,`INSERT INTO marriage_training_section(formation,id,title,owner,position)
        SELECT ?,id,title,owner,position FROM marriage_training_section WHERE formation=?`,name,source),
      execute(db,`INSERT INTO marriage_training_step(formation,task,section,label,checked)
        SELECT ?,task,section,label,0 FROM marriage_training_step WHERE formation=? ORDER BY section,position,task`,name,source)
    ]);
  }catch(error){
    if(await select(db,"SELECT name FROM marriage_training WHERE name=?",name))throw conflict("Une formation porte déjà ce nom.");
    if(!await select(db,"SELECT name FROM marriage_training WHERE name=?",source))throw invalid("La formation à copier est introuvable.");
    throw error;
  }
}

export async function marriageSession(db:Database,actor:number,params:URLSearchParams,body:Record<string,unknown>|null){
  const sectionAction=z.enum(["add-section","rename-section","move-section","remove-section"]).safeParse(body?.action);
  if(sectionAction.success||params.has("trainings")||body?.action==="training"||body?.action==="training-task"||body?.action==="add-step"||body?.action==="remove-step"||body?.action==="rename-step"||body?.action==="move-step"||body?.action==="transfer-step"||body?.action==="drop-step"){
    if(body?.action==="training"){
      const {name,opens,audience,previous,source}=z.object({name:z.string().trim().min(1).max(80),opens:isoDay,audience:z.enum(["both","fiances","regularisation"]),source:z.string().min(1).max(80).optional(),previous:z.object({opens:z.string().nullable(),audience:z.string()}).optional()}).parse(body);
      if(source&&!previous){
        await copyTrainingChecklist(db,name,opens,audience,source);
      }else{
        const result=previous?await execute(db,"UPDATE marriage_training SET opens=?,audience=? WHERE name=? AND opens IS ? AND audience=?",opens,audience,name,previous.opens,previous.audience).run():
          await execute(db,"INSERT OR IGNORE INTO marriage_training VALUES(?,?,?)",name,opens,audience).run();
        if(!result.meta.changes)throw conflict("La formation existe déjà ou a été modifiée. Rechargez la liste.");
      }
    }else if(body&&sectionAction.success){
      const {name,id}=z.object({name:z.string(),id:z.string().min(1)}).parse(body);
      const title=z.string().trim().min(1).max(160);
      switch(sectionAction.data){
        case "add-section":
          await execute(db,`INSERT INTO marriage_training_section(formation,id,title,position)
            SELECT ?,?,?,coalesce(max(position),0)+1 FROM marriage_training_section WHERE formation=?
            ON CONFLICT(formation,id) DO NOTHING`,name,z.uuid().parse(id),title.parse(body.title),name).run();
          break;
        case "rename-section":{
          const next=title.parse(body.title);
          const result=await execute(db,"UPDATE marriage_training_section SET title=? WHERE formation=? AND id=? AND title IN (?,?)",next,name,id,title.parse(body.previous),next).run();
          if(!result.meta.changes)throw conflict("La rubrique a changé. Rechargez la checklist.");
          break;
        }
        case "remove-section":{
          const tasks=z.array(z.string()).parse(body.tasks).sort();
          const result=await execute(db,`DELETE FROM marriage_training_section WHERE formation=? AND id=? AND title=?
            AND (SELECT json_group_array(task ORDER BY task) FROM marriage_training_step WHERE formation=? AND section=?)=?`,
            name,id,title.parse(body.previous),name,id,JSON.stringify(tasks)).run();
          if(!result.meta.changes)throw conflict("La rubrique a changé. Rechargez la checklist.");
          break;
        }
        case "move-section":{
          const order=z.array(z.string()).parse(body.order);
          const from=order.indexOf(id);
          const to=body.toIndex!==undefined?z.number().int().parse(body.toIndex):from+(z.enum(["up","down"]).parse(body.direction)==="up"?-1:1);
          if(from<0||to<0||to>=order.length)throw invalid("Déplacement impossible.");
          const next=[...order];
          next.splice(from,1);
          next.splice(to,0,id);
          const result=await execute(db,`UPDATE marriage_training_section SET position=1+(SELECT key FROM json_each(?) WHERE value=marriage_training_section.id)
            WHERE formation=? AND (SELECT json_group_array(id ORDER BY position) FROM marriage_training_section WHERE formation=?)=?`,
            JSON.stringify(next),name,name,JSON.stringify(order)).run();
          if(!result.meta.changes)throw conflict("L’ordre des rubriques a changé. Rechargez la checklist.");
          break;
        }
      }
    }else if(body?.action==="add-step"){
      const {name,group,label,task}=z.object({name:z.string(),group:z.string(),label:z.string().trim().min(1).max(400),task:z.uuid()}).parse(body);
      const result=await execute(db,`INSERT INTO marriage_training_step(formation,task,section,label)
        SELECT formation,?,id,? FROM marriage_training_section WHERE formation=? AND id=?
        ON CONFLICT(formation,task) DO UPDATE SET task=excluded.task`,task,label,name,group).run();
      if(!result.meta.changes)throw conflict("La rubrique a été supprimée. Rechargez la checklist.");
    }else if(body?.action==="rename-step"){
      const {name,task,label,previous}=z.object({name:z.string(),task:z.string(),previous:z.string(),label:z.string().trim().min(1).max(400)}).parse(body);
      const result=await execute(db,"UPDATE marriage_training_step SET label=? WHERE formation=? AND task=? AND label IN (?,?)",label,name,task,previous,label).run();
      if(!result.meta.changes)throw conflict("Cette étape a changé. Rechargez la checklist.");
    }else if(body?.action==="drop-step"){
      const {name,task,group,destination,before}=z.object({
        name:z.string(),task:z.string(),group:z.string(),destination:z.string(),before:z.string().nullable()
      }).parse(body);
      const target=await all<{task:string}>(db,"SELECT task FROM marriage_training_step WHERE formation=? AND section=? ORDER BY position",name,destination);
      const previous=target.map(row=>row.task);
      const order=previous.filter(id=>id!==task);
      const index=before===null?order.length:order.indexOf(before);
      if(index<0)throw conflict("L’étape de destination a changé. Rechargez la checklist.");
      order.splice(index,0,task);
      const result=await execute(db,`UPDATE marriage_training_step SET section=?,position=1+(
        SELECT key FROM json_each(?) WHERE value=marriage_training_step.task
      ) WHERE formation=? AND (section=? OR (section=? AND task=?))
        AND EXISTS(SELECT 1 FROM marriage_training_section WHERE formation=? AND id=?)
        AND EXISTS(SELECT 1 FROM marriage_training_step WHERE formation=? AND section=? AND task=?)
        AND (SELECT json_group_array(task ORDER BY position) FROM marriage_training_step WHERE formation=? AND section=?)=?`,
        destination,JSON.stringify(order),name,destination,group,task,name,destination,name,group,task,name,destination,JSON.stringify(previous)).run();
      if(!result.meta.changes)throw conflict("La checklist a changé. Rechargez-la puis réessayez.");
    }else if(body?.action==="transfer-step"){
      const {name,task,group,destination}=z.object({
        name:z.string(),task:z.string(),group:z.string(),destination:z.string()
      }).parse(body);
      if(group===destination)throw invalid("Choisissez une autre rubrique.");
      const result=await execute(db,`UPDATE marriage_training_step SET section=?,position=(
          SELECT coalesce(max(position),0)+1 FROM marriage_training_step WHERE formation=? AND section=?
        ) WHERE formation=? AND task=? AND section=?
          AND EXISTS(SELECT 1 FROM marriage_training_section WHERE formation=? AND id=?)`,
        destination,name,destination,name,task,group,name,destination).run();
      if(!result.meta.changes)throw conflict("L’étape ou sa rubrique a changé. Rechargez la checklist.");
    }else if(body?.action==="move-step"){
      const {name,group,task,neighbor,direction}=z.object({name:z.string(),group:z.string(),task:z.string(),neighbor:z.string(),direction:z.enum(["up","down"])}).parse(body);
      const steps=await all<{task:string;position:number}>(db,"SELECT task,position FROM marriage_training_step WHERE formation=? AND section=? ORDER BY position",name,group);
      const index=steps.findIndex(step=>step.task===task);
      const adjacent=steps[index+(direction==="up"?-1:1)];
      if(index<0||adjacent?.task!==neighbor)throw conflict("L’ordre des étapes a changé. Rechargez la checklist.");
      const current=steps[index].position;
      const result=await execute(db,`UPDATE marriage_training_step SET position=CASE task WHEN ? THEN ? ELSE ? END
        WHERE formation=? AND section=? AND task IN (?,?) AND
        (SELECT json_group_array(task ORDER BY position) FROM marriage_training_step WHERE formation=? AND section=?)=?`,
        task,adjacent.position,current,name,group,task,neighbor,name,group,JSON.stringify(steps.map(step=>step.task))).run();
      if(result.meta.changes!==2)throw conflict("L’ordre des étapes a changé. Rechargez la checklist.");
    }else if(body?.action==="remove-step"){
      const {name,task}=z.object({name:z.string(),task:z.string()}).parse(body);
      await execute(db,"DELETE FROM marriage_training_step WHERE formation=? AND task=?",name,task).run();
    }else if(body){
      const {name,task,checked}=z.object({name:z.string(),task:z.string(),checked:z.boolean()}).parse({
        ...body,task:body.task??String(body.group)+"-"+String(body.index)
      });
      const result=await execute(db,"UPDATE marriage_training_step SET checked=? WHERE formation=? AND task=?",Number(checked),name,task).run();
      if(!result.meta.changes)throw conflict("Cette étape a été supprimée. Rechargez la checklist.");
    }
    const rows=await all<{name:string;opens:string|null;audience:string;sections:string;steps:string}>(db,`SELECT t.*,
      (SELECT json_group_array(json_object('id',id,'title',title,'owner',owner) ORDER BY position) FROM marriage_training_section WHERE formation=t.name) sections,
      (SELECT json_group_array(json_object('task',task,'section',section,'label',label,'checked',checked) ORDER BY position,task)
       FROM marriage_training_step WHERE formation=t.name) steps FROM marriage_training t ORDER BY t.name COLLATE NOCASE`);
    return rows.map(row=>{
      const steps=JSON.parse(row.steps) as {task:string;section:string;label:string;checked:number}[];
      return {...row,sections:JSON.parse(row.sections),steps,tasks:steps.filter(step=>step.checked).map(step=>step.task)};
    });
  }
  if(!body&&!params.has("session")){
    const formations=await all<{name:string;audience:string}>(db,"SELECT name,audience FROM marriage_training ORDER BY name COLLATE NOCASE");
    if(params.has("catalogue"))return formations;
    const names=formations.map(f=>f.name);
    if(params.has("names"))return names;
    const sessions=await all<PlannedSession>(db,"SELECT * FROM marriage_planned_session ORDER BY formation COLLATE NOCASE,day,title");
    return {sessions,formations:names};
  }
  if(body?.action==="notes"){
    const {id,previous,notes}=z.object({id:z.string(),previous:z.string(),notes:z.string().trim().max(2000)}).parse(body);
    const result=await execute(db,"UPDATE marriage_planned_session SET notes=? WHERE id=? AND notes=?",notes,id,previous).run();
    if(!result.meta.changes)throw conflict("La préparation a changé. Rechargez le planning.");
    return {notes};
  }
  if(body?.action==="plan"){
    const name=z.string().trim().min(1).max(80);
    const {formation,title,day,notes}=z.object({formation:name,title:name,day:isoDay,notes:z.string().trim().max(2000).default("")}).parse(body);
    const id=crypto.randomUUID();
    const [result]=await db.batch([
      execute(db,"INSERT OR IGNORE INTO marriage_planned_session SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM marriage_training WHERE name=?)",id,formation,title,day,notes,formation),
      execute(db,`INSERT OR IGNORE INTO marriage_session_check SELECT ?,?,task,member_id FROM marriage_session_check
        WHERE session=? AND day='' AND EXISTS(SELECT 1 FROM marriage_planned_session WHERE id=?)
        AND NOT EXISTS(SELECT 1 FROM marriage_planned_session WHERE formation=? AND id<>?)`,id,day,formation,id,formation,id)
    ]);
    if(!result.meta.changes)throw conflict("Une session portant ce nom est déjà planifiée à cette date.");
    return {id,formation,title,day,notes};
  }
  const {session,day}=z.object({session:z.string().trim().min(1).max(80),day:isoDay}).parse(body??Object.fromEntries(params));
  if(body&&"logistics" in body){
    const text=z.string().trim().max(800);
    const data=z.object({confirmed:z.number().int().min(0).max(10000),budget:text,caterer:text,team:text,venue:text,revision:z.number().int().min(0)}).parse(body.logistics);
    const values=[data.confirmed,data.budget,data.caterer,data.team,data.venue];
    const result=data.revision===0?await execute(db,"INSERT OR IGNORE INTO marriage_session_logistics VALUES(?,?,?,?,?,?,?,1)",session,day,...values).run():
      await execute(db,"UPDATE marriage_session_logistics SET confirmed=?,budget=?,caterer=?,team=?,venue=?,revision=revision+1 WHERE session=? AND day=? AND revision=?",...values,session,day,data.revision).run();
    if(!result.meta.changes)throw conflict("La logistique a changé. Affichez à nouveau la séance.");
  }else if(body){
    const {group,index,checked}=z.object({group:z.string(),index:z.number().int().nonnegative(),checked:z.boolean()}).parse(body);
    const section=sessionGroups.find(g=>g.id===group);
    if(!section?.items[index])throw invalid("Tâche inconnue.");
    const planned=await select(db,"SELECT id FROM marriage_planned_session WHERE id=? AND day=?",session,day);
    const key=group+"-"+index,scope=planned||section.daily?day:"";
    if(checked)await execute(db,"INSERT OR IGNORE INTO marriage_session_check VALUES(?,?,?,?)",session,scope,key,actor).run();
    else await execute(db,"DELETE FROM marriage_session_check WHERE session=? AND day=? AND task=?",session,scope,key).run();
  }
  const tasks=(await all<{task:string}>(db,"SELECT task FROM marriage_session_check WHERE session=? AND day IN ('',?)",session,day)).map(r=>r.task);
  const logistics=await select<SessionLogistics>(db,"SELECT confirmed,budget,caterer,team,venue,revision FROM marriage_session_logistics WHERE session=? AND day=?",session,day);
  return {tasks,logistics};
}
