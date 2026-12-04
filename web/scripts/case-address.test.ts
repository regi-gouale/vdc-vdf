import assert from "node:assert/strict";
import test from "node:test";
import {casePath} from "../lib/case-address.ts";
import {returnPath} from "../lib/return-path.ts";

test("Le lien du couple utilise son nom d’origine et distingue les homonymes",()=>{
  const row={id:"identifiant-interne",original_title:"Léa Démô & Cœur",address_number:42};
  assert.equal(casePath(row),"/dossiers/lea-demo-coeur-42/");
  assert.notEqual(casePath(row),casePath({...row,address_number:43}));
  assert.equal(returnPath(casePath(row)+"?ouvrir=note"),casePath(row)+"?ouvrir=note");
  assert.equal(casePath({id:"enfant"}),"/dossiers/?id=enfant");
});
