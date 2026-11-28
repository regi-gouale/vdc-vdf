"""Create an isolated demonstration with fictional cases."""
import os
from datetime import timedelta

import click
from werkzeug.security import generate_password_hash

from app import app, case_update, create_case, db, initialize_db, log, today


def load_demo():
    connection = db()
    if connection.execute("SELECT COUNT(*) FROM member").fetchone()[0]:
        raise click.ClickException("Utilisez une instance vide pour la démonstration.")
    password = os.getenv("VDC_DEMO_PASSWORD")
    if not password or len(password) < 12:
        raise click.ClickException("Définissez VDC_DEMO_PASSWORD pour les comptes de démonstration.")
    roles = (
        ("Leslie", "leslie", 1, 0, 0), ("Ruth Majoraine", "ruth", 0, 0, 1),
        ("Camille", "camille", 0, 1, 0), ("Équipe événements", "evenements", 0, 0, 0),
    )
    ids = {}
    for name, alias, director, deputy, pastoral in roles:
        cursor = connection.execute("INSERT INTO member(name,email,password,director,deputy,pastoral) VALUES(?,?,?,?,?,?)",
                                    (name, f"{alias}@vdc.test", generate_password_hash(password), director, deputy, pastoral))
        ids[alias] = cursor.lastrowid
    connection.execute("UPDATE settings SET delegate=1,marriage_intake=?,child_intake=? WHERE id=1",
                       (ids["ruth"], ids["evenements"]))
    connection.executemany("INSERT INTO assignment(member_id,pole,role) VALUES(?,?,?)", [
        (ids["ruth"], "Mariage", "Référent"), (ids["ruth"], "Admin & communication", "Membre"),
        (ids["leslie"], "Vie de couple", "Référent"), (ids["evenements"], "Événements", "Coordination"),
        (ids["camille"], "Vie du département", "Membre"),
    ])
    connection.execute("UPDATE member SET birth_day=9,birth_month=12,show_birthday=1 WHERE id=?", (ids["camille"],))
    event = today() + timedelta(days=15)
    connection.execute("INSERT INTO ceremony(id,day,place,open,created_by) VALUES('demo-presentation',?,?,1,?)",
                       (event.isoformat(), "Vaulx-en-Velin", ids["leslie"]))
    marriage = create_case("fiances", "Inès Martin & Noé Bernard", ids["ruth"],
                           {"first": "Inès", "last": "Martin", "partner": "Noé Bernard", "email": "ines@example.test"},
                           "Consigner la validation des pasteurs")
    case_update(marriage, stage=4, coach="Attribué", due=(today()+timedelta(days=6)).isoformat())
    connection.execute("INSERT INTO follower(dossier_id,member_id) VALUES (?,?)", (marriage, ids["camille"]))
    log(marriage, "Formation terminée", ids["ruth"])
    ceremony_day = (today() + timedelta(days=49)).isoformat()
    other = create_case("regularisation", "Ana & Samuel", ids["ruth"],
                        {"first": "Ana", "last": "Duval", "partner": "Samuel", "phone": "+33000000000", "campus": "Lyon"},
                        "Faire valider le déroulé")
    case_update(other, stage=5, decision="approved", decision_date=today().isoformat(),
                blessing_day=ceremony_day, blessing_time="14:00", blessing_place="Vaulx-en-Velin",
                date_confirmed_on=today().isoformat())
    connection.execute("INSERT INTO follower(dossier_id,member_id) VALUES (?,?)", (other, ids["camille"]))
    connection.executemany("INSERT INTO checklist(dossier_id,item,member_id) VALUES (?,?,?)",
                           [(other, task, ids["camille"]) for task in ("arrival", "sound")])
    for name, age_days, status in [("Louise Armand", 410, "confirmed"), ("Malo Dumas", 700, "confirmed"), ("Nina Vial", 745, "waiting")]:
        child = create_case("enfants", name, ids["evenements"],
                            {"parent": "Contact fictif", "email": "famille@example.test"}, "Vérifier la présence le jour J",
                            event_id="demo-presentation", family_id=name, birth=(event - timedelta(days=age_days)).isoformat(), known="yes")
        case_update(child, participation=status, photo="sent" if status == "confirmed" else "none",
                    certificate="ready" if status == "confirmed" else "draft")
    connection.commit()


if __name__ == "__main__":
    with app.app_context():
        initialize_db()
        load_demo()
    print("Comptes de démonstration : ruth@vdc.test, leslie@vdc.test, camille@vdc.test, evenements@vdc.test")
