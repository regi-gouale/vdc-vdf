import test from "node:test";
import assert from "node:assert/strict";
import {caseSection,memberSections,sections} from "../lib/workspace-access.ts";
import {poles} from "../lib/domain.ts";

test("Le responsable accède aux cinq pôles sans affectation",()=>{
  assert.deepEqual(memberSections(1,[]),Object.keys(sections));
});

test("Les affectations de l’organigramme ouvrent uniquement les menus correspondants",()=>{
  assert.deepEqual(memberSections(0,[]),[]);
  assert.deepEqual(memberSections(0,["Admin & communication","Événements"]),["formulaires","enfants"]);
  assert.deepEqual(memberSections(0,poles),Object.keys(sections));
  assert.equal(caseSection("enfants"),"enfants");
  assert.equal(caseSection("regularisation"),"couples");
});
