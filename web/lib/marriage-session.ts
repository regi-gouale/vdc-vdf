export const sessionGroups=[
  {id:"preparer",title:"Préparer la session",owner:"Responsable ou adjoint · Référent mariage · Admin",items:[
    "Faire valider les dates de session par les pasteurs.",
    "Préparer les annonces d’ouverture pour le culte.",
    "Ouvrir les inscriptions au comptoir, par formulaire, QR code ou e-mail. L’admin transmet les demandes au référent.",
    "Vérifier le nombre de couples inscrits et confirmer le lancement."]},
  {id:"lancer",title:"Lancer la formation",owner:"Responsable ou adjoint · Référent mariage",items:[
    "Utiliser le groupe WhatsApp existant de la session sur la communauté VDC/VDF.",
    "Organiser la réunion Zoom avec le pasteur. Rappeler que la date du mariage attend la validation de la formation.",
    "Envoyer le formulaire de renseignements et demander les éléments de reconnaissance et d’accord des familles."]},
  {id:"budget",title:"Planning et budget",owner:"Équipe mariage · Responsable ou adjoint",items:[
    "Évaluer le budget et la contribution éventuelle des couples, puis les valider avec les pasteurs.",
    "Confirmer les dates définitives ou flexibles avec les pasteurs.",
    "Transmettre au référent le planning validé et diffuser les informations finales sur WhatsApp."]},
  {id:"presence",title:"J−2 à J−1 · Confirmer les présences",owner:"Équipe mariage · Référent mariage",daily:true,items:[
    "Rappeler dates, horaires, lieu, documents et échéances dans le groupe WhatsApp.",
    "Demander les confirmations un à deux jours avant la séance et relancer individuellement les couples sans réponse.",
    "Consolider le nombre de participants et ajuster la commande avec le traiteur.",
    "Répartir l’accueil et le suivi en salle entre au moins deux personnes, idéalement deux à trois."]},
  {id:"installer",title:"8 h – 8 h 30 · Préparer la salle",owner:"Équipe de coordination",daily:true,items:[
    "Vérifier la réservation et l’ouverture de la salle avant la séance.",
    "Arriver en avance, prier et photographier la salle avant utilisation.",
    "Installer tables, chaises et feuille de présence au comptoir.",
    "Tester ordinateur, câbles, connexion et projection. Préparer manuels, consentements et documents imprimés.",
    "Préparer boissons et viennoiseries. Coordonner l’arrivée et le repas du pasteur avec son protocole."]},
  {id:"accueil",title:"9 h – 9 h 30 · Accueillir les couples",owner:"Équipe d’accueil",daily:true,items:[
    "Accueillir les couples et faire signer la feuille de présence.",
    "Favoriser les premiers échanges et signaler les retards ou absences."]},
  {id:"matin",title:"9 h 30 · Ouvrir la séance",owner:"Pasteur · Équipe mariage · Couples coachs",daily:true,items:[
    "Installer les couples avant l’arrivée du pasteur, prier 10 à 15 minutes et faire les présentations.",
    "Rappeler le cadre et la règle de validation avant toute date de mariage.",
    "Lancer l’enseignement, organiser les pauses et assurer la disponibilité des coachs.",
    "Prévoir la livraison du repas vers 11 h 30."]},
  {id:"repas",title:"12 h 30 · Pause repas",owner:"Équipe mariage",daily:true,items:[
    "Servir chacun et favoriser les échanges.",
    "Vérifier les contraintes de transport et les départs prévus."]},
  {id:"reprise",title:"14 h · Reprendre la formation",owner:"Pasteur · Équipe mariage",daily:true,items:[
    "Lancer la deuxième partie et tenir compte des trains et horaires de départ."]},
  {id:"fin",title:"16 h 30 – 17 h · Terminer la journée",owner:"Équipe de coordination",daily:true,items:[
    "Viser une fin à 16 h 30, annoncer la suite et recueillir les questions.",
    "Ranger la salle, vérifier les documents et le matériel.",
    "Faire le point en équipe et envoyer la photo de la salle rangée au groupe de gestion des salles."]},
];

export type SessionLogistics={confirmed:number;budget:string;caterer:string;team:string;venue:string;revision:number};
export type SessionView={tasks:string[];logistics:SessionLogistics|null};

export type PlannedSession={notes:string;id:string;formation:string;title:string;day:string};
export type SessionPlanning={sessions:PlannedSession[];formations:string[]};

export type PreparationStep={task:string;section:string;label:string};
export type Training={name:string;opens:string|null;audience:"both"|"fiances"|"regularisation";sections:{id:string;title:string;owner:string}[];steps:PreparationStep[];tasks:string[]};
