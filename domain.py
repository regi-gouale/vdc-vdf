from calendar import monthrange
from datetime import date

PROGRAMS = {
    "fiances": "Formation des fiancés · EP1MR",
    "regularisation": "Régularisation · EP1MT",
    "enfants": "Présentation des enfants",
}
YES_NO = ("Oui", "Non")
# name, label, type, required, choices
MARRIAGE_FIELDS = {
    "fiances": [
        ("last", "Nom", "text", True, ()),
        ("first", "Prénom", "text", True, ()),
        ("campus", "Votre campus et le nom de votre pasteur référent", "textarea", True, ()),
        ("since", "Depuis combien de temps êtes-vous à ICC ?", "text", False, ()),
        ("baptism", "Êtes-vous baptisé par immersion ? Si oui, depuis quand ?", "text", True, ()),
        ("partner", "Nom et prénoms de votre futur conjoint", "text", True, ()),
        ("partner_campus", "Campus et pasteur référent de votre conjoint", "textarea", True, ()),
        ("partner_since", "Depuis combien de temps votre conjoint est-il à ICC ?", "text", False, ()),
        ("partner_baptism", "Votre conjoint est-il baptisé par immersion ? Si oui, depuis quand ?", "text", True, ()),
        ("same_home", "Vivez-vous sous le même toit ?", "select", False, YES_NO),
        ("family_agreement", "Vos parents sont-ils d’accord avec votre future union ?", "select", True, YES_NO),
        ("address", "Adresse", "textarea", True, ()),
        ("phone", "Numéro de téléphone", "tel", True, ()),
        ("email", "E-mail de contact", "email", True, ()),
        ("ministry", "Servez-vous dans un département ? Précisez pour chacun.", "textarea", True, ()),
    ],
    "regularisation": [
        ("last", "Nom", "text", True, ()),
        ("first", "Prénom", "text", True, ()),
        ("phone", "Numéro de téléphone joignable avec indicatif", "tel", True, ()),
        ("campus", "Êtes-vous membres d’ICC ? Si oui, dans quelle ville ?", "textarea", True, ()),
        ("partner", "Nom et prénom de votre conjoint", "text", False, ()),
    ],
}
CHILD_FIELDS = [
    ("parent", "Parent ou contact principal", "text", True, ()),
    ("email", "Adresse e-mail", "email", True, ()),
    ("phone", "Numéro de téléphone", "tel", False, ()),
]
POLES = (
    "Mariage", "Vie de couple", "Admin & communication", "Événements", "Vie du département",
)
ROLES = ("Référent", "Membre", "Coordination")
STAGES = {
    "fiances": ("Inscription & prérequis", "Accord initial & coach", "Présentation & intégration", "Formation", "Validation pastorale", "Préparation & bénédiction", "Dossier clôturé"),
    "regularisation": ("Inscription", "Formation", "Entretien avec l’équipe", "Entretien avec les pasteurs", "Validation pastorale", "Préparation & bénédiction", "Dossier clôturé"),
}
CHILD_PROGRESS = {
    "waiting": "À confirmer", "confirmed": "Confirmée",
    "none": "À recevoir", "received": "Reçue", "sent": "Transmise au multimédia",
    "draft": "À préparer", "ready": "Prêt", "given": "Remis",
    "unmarked": "À pointer", "present": "Présent", "absent": "Absent",
}
TASKS = {
    "prep": (
        ("runbook", "Faire valider le déroulé", "Ruth"),
        ("speakers", "Consigner les noms du modérateur et du prédicateur", "Ruth"),
        ("venue", "Confirmer le lieu, l’équipe de service et la technique", "Équipe mariage"),
        ("rehearsal", "Organiser la répétition", "Coordination des mariés"),
        ("civil", "Vérifier l’attestation de mariage civil", "Équipe mariage"),
    ),
    "avant": (
        ("arrival", "Prier et faire le tour du lieu", ""),
        ("sound", "Tester la sono et vérifier les chants", ""),
        ("basket", "Préparer le panier et les deux déroulés A5", ""),
        ("civil", "Vérifier l’attestation de mariage civil", "Avant le signal au modérateur"),
        ("brief", "Briefer l’accueil, les familles et le cortège", ""),
        ("signal", "Donner le signal au modérateur", ""),
    ),
    "pendant": (
        ("entrances", "Lancer les entrées et les chants", ""),
        ("aisles", "Garder les allées libres aux temps forts", ""),
        ("sign", "Présenter le livre d’or pour la signature", ""),
        ("exit", "Coordonner la sortie et les annonces", ""),
    ),
    "apres": (
        ("photos", "Confirmer que les photos sont terminées", ""),
        ("tidy", "Ranger le matériel et vérifier la salle", ""),
        ("photo-room", "Prendre la photo de remise en état", ""),
        ("debrief", "Classer l’attestation et faire le débrief", ""),
    ),
}


def age_in_months(birth, ceremony):
    if birth > ceremony:
        raise ValueError("La naissance doit précéder la cérémonie.")
    months = (ceremony.year - birth.year) * 12 + ceremony.month - birth.month
    # Use the last day of shorter months, including for 29 February births.
    anniversary = min(birth.day, monthrange(ceremony.year, ceremony.month)[1])
    return months - (ceremony.day < anniversary)


def age_at(birth, ceremony):
    months = age_in_months(date.fromisoformat(birth), date.fromisoformat(ceremony))
    return (f"{months} mois" if months < 24 else f"{months // 12} ans"), months >= 24


NOTICE = "Les informations sont utilisées par le département VDC/VDF pour traiter votre inscription et organiser votre accompagnement. Pour toute question, écrivez à mariage.icclyon@gmail.com."
