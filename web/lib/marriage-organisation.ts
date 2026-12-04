import {z} from "zod";
export const organisationFields={
  formation:"Assiduité, implication et compréhension des enseignements",
  coaching:"Retour du couple coach, évolution et points d’attention",
  entretiens:"Entretiens individuels et suites à donner",
  invites:"Horaires, nombre d’invités et informations pratiques",
  coordination:"Coordonnées du référent Coordi des mariés et des intervenants",
  cortege:"Familles, témoins, cortège, ordre d’entrée et placements",
  musique:"Chants, liens et ordre de passage · chantres, chorale et musiciens",
  images:"Photographe, vidéaste, témoignages et espace photo",
  deroule:"Déroulé et intervenant à chaque séquence",
  logistique:"Réservations, matériel, documents et contacts des départements",
  cloture:"Remise en état, incidents, bilan et améliorations",
};
export const organisationSchema=z.partialRecord(z.enum(Object.keys(organisationFields) as [keyof typeof organisationFields,...(keyof typeof organisationFields)[]]),z.string().trim().max(4000));
