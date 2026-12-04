import type {Database} from "./d1.ts";
import {z} from "zod";
import {profilePhotoBase64Limit,profilePhotoSide} from "../lib/profile-photo.ts";
import {execute,invalid,missing,select} from "./lib.ts";

const photoBody=z.strictObject({
  jpeg:z.base64().min(1).max(profilePhotoBase64Limit).nullable(),
});

function decode(jpeg:string) {
  return Uint8Array.from(atob(jpeg),character=>character.charCodeAt(0));
}

function isAvatar(jpeg:Uint8Array){
  if(jpeg[0]!==0xff||jpeg[1]!==0xd8||jpeg.at(-2)!==0xff||jpeg.at(-1)!==0xd9) return false;
  const bytes=new DataView(jpeg.buffer,jpeg.byteOffset,jpeg.byteLength);
  let offset=2;
  while(offset+4<=bytes.byteLength&&bytes.getUint8(offset)===0xff){
    const marker=bytes.getUint8(offset+1);
    const length=bytes.getUint16(offset+2);
    if(length<2||offset+2+length>bytes.byteLength) return false;
    if(marker===0xc0||marker===0xc2){
      return length>=8&&bytes.getUint8(offset+4)===8
        &&bytes.getUint16(offset+5)===profilePhotoSide&&bytes.getUint16(offset+7)===profilePhotoSide;
    }
    if(marker===0xda) return false;
    offset+=2+length;
  }
  return false;
}

export async function updateProfilePhoto(db:Database,memberId:number,input:unknown){
  const {jpeg}=photoBody.parse(input);
  if(jpeg===null){
    await execute(db,"DELETE FROM member_photo WHERE member_id=?",memberId).run();
    return;
  }
  if(!isAvatar(decode(jpeg))) throw invalid("La photo doit être une image JPEG carrée de 256 pixels.");
  await execute(db,`INSERT INTO member_photo(member_id,version,jpeg) VALUES(?,?,?)
    ON CONFLICT(member_id) DO UPDATE SET version=excluded.version,jpeg=excluded.jpeg`,memberId,crypto.randomUUID(),jpeg).run();
}

export async function readProfilePhoto(db:Database,memberId:string){
  const photo=await select<{jpeg:string}>(db,"SELECT p.jpeg FROM member_photo p JOIN member m ON m.id=p.member_id WHERE p.member_id=? AND m.removed_at IS NULL",Number(memberId));
  if(!photo) throw missing();
  return new Response(decode(photo.jpeg),{headers:{
    "Content-Type":"image/jpeg","Cache-Control":"private, no-store","Cross-Origin-Resource-Policy":"same-origin",
    "X-Content-Type-Options":"nosniff",
  }});
}
