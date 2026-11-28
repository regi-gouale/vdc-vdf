import importlib
import os
import tempfile
import unittest
from datetime import timedelta

from werkzeug.security import generate_password_hash


class Workflows(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        # Start the server module against a temporary instance.
        cls.previous_instance = os.environ.get("VDC_INSTANCE")
        os.environ["VDC_INSTANCE"] = cls.temp.name
        cls.module = importlib.import_module("app")
        cls.app = cls.module.app
        cls.app.config.update(TESTING=True, SESSION_COOKIE_SECURE=False)
        cls.password = "only-for-automated-tests"
        with cls.app.app_context():
            cls.module.initialize_db()
            db = cls.module.db()
            for id_, name, director, pastoral in [(1, "Leslie", 1, 0), (2, "Ruth", 0, 1), (3, "Camille", 0, 0), (4, "Événements", 0, 0)]:
                db.execute("INSERT INTO member(id,name,email,password,director,pastoral) VALUES(?,?,?,?,?,?)",
                           (id_, name, f"{name.lower()}@example.test", generate_password_hash(cls.password), director, pastoral))
            db.execute("UPDATE settings SET marriage_intake=2,child_intake=4")
            cls.event_day = cls.module.today() + timedelta(days=25)
            db.execute("INSERT INTO ceremony(id,day,place,open,created_by) VALUES('test',?,?,1,1)",
                       (cls.event_day.isoformat(), "Lyon"))
            db.commit()

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()
        if cls.previous_instance is None:
            os.environ.pop("VDC_INSTANCE", None)
        else:
            os.environ["VDC_INSTANCE"] = cls.previous_instance

    def token(self, client):
        with client.session_transaction() as session:
            return session["csrf"]

    def logged(self, user):
        client = self.app.test_client()
        client.get("/connexion")
        result = self.post(client, "/connexion", {"email": f"{user}@example.test", "password": self.password})
        self.assertEqual(result.status_code, 303)
        # Load a page containing a fresh authenticated token.
        client.get("/equipe")
        return client

    def post(self, client, path, fields):
        return client.post(path, data={"csrf": self.token(client), **fields})

    def case_for(self, title):
        with self.app.app_context():
            row = self.module.db().execute("SELECT * FROM dossier WHERE title=?", (title,)).fetchone()
            self.assertIsNotNone(row)
            return row["id"]

    def test_public_adult_and_permissions(self):
        visitor = self.app.test_client()
        self.assertEqual(visitor.get("/inscriptions/regularisation").status_code, 200)
        registration = self.post(visitor, "/inscriptions/regularisation",
                                 {"first": "Test", "last": "Couple", "phone": "+33601234567", "campus": "Lyon"})
        self.assertEqual(registration.location, "/inscription-recue")
        identifier = self.case_for("Test Couple")
        path = f"/dossiers/{identifier}"
        ruth, camille, leslie = [self.logged(user) for user in ("ruth", "camille", "leslie")]
        self.assertEqual(visitor.get(path).status_code, 302)
        self.assertEqual(leslie.get(path).status_code, 404)
        self.assertEqual(camille.get(path).status_code, 404)
        self.assertEqual(ruth.get(path).status_code, 200)
        self.assertEqual(self.post(ruth, path+"/note", {"note": "Observation privée"}).status_code, 303)
        self.assertEqual(self.post(ruth, path+"/equipe", {"followers": "3"}).status_code, 303)
        self.assertEqual(camille.get(path).status_code, 200)
        self.assertEqual(ruth.get(path+"?ouvrir=contact").status_code, 200)
        self.assertIn("Observation privée", ruth.get(path+"?ouvrir=note").get_data(as_text=True))
        self.assertNotIn("Observation privée", camille.get(path+"?ouvrir=note").get_data(as_text=True))
        self.assertEqual(self.post(camille, path+"/note", {"note": "Non autorisé"}).status_code, 403)
        ceremony = {"day": self.event_day.isoformat(), "time": "14:00", "place": "Lyon"}
        self.assertEqual(self.post(ruth, path+"/date", ceremony).status_code, 409)
        for _ in range(4):
            self.assertEqual(self.post(ruth, path+"/avancer", {}).status_code, 303)
        day = self.module.today().isoformat()
        self.assertEqual(self.post(ruth, path+"/decider", {"decision": "more", "day": day, "followup": "Entretien à compléter"}).status_code, 303)
        self.assertEqual(self.post(ruth, path+"/date", ceremony).status_code, 409)
        self.assertEqual(self.post(ruth, path+"/decider", {"decision": "approved", "day": day}).status_code, 303)
        self.assertEqual(self.post(camille, path+"/date", ceremony).status_code, 403)
        self.assertEqual(self.post(ruth, path+"/date", ceremony).status_code, 303)
        self.assertIn("Date confirmée par les pasteurs", ruth.get(path).get_data(as_text=True))
        names = {"moderator": "Modération Exemple", "preacher": "Prédication Exemple"}
        self.assertEqual(self.post(camille, path+"/intervenants", names).status_code, 403)
        self.assertEqual(self.post(ruth, path+"/intervenants", names).status_code, 303)
        self.assertIn("Modération Exemple", ruth.get(path).get_data(as_text=True))
        self.assertEqual(self.post(camille, path+"/liste/avant/signal", {"state": "1"}).status_code, 409)
        self.assertEqual(self.post(camille, path+"/liste/prep/civil", {"state": "1"}).status_code, 403)
        self.assertEqual(self.post(camille, path+"/liste/avant/civil", {"state": "1"}).status_code, 303)
        self.assertIn("Vérifié par Camille", ruth.get(path).get_data(as_text=True))
        self.assertEqual(self.post(camille, path+"/liste/avant/signal", {"state": "1"}).status_code, 303)

    def test_fiances_registration_validation(self):
        visitor = self.app.test_client()
        self.assertEqual(visitor.get("/inscriptions/fiances").status_code, 200)
        inputs = {
            "first": "Alice", "last": "Test", "campus": "Lyon",
            "baptism": "Oui", "partner": "Jules Test", "partner_campus": "Lyon",
            "partner_baptism": "Oui", "family_agreement": "Oui", "address": "Adresse fictive",
            "phone": "+33601234567", "email": "test@example.test", "ministry": "Musique",
        }
        self.assertEqual(self.post(visitor, "/inscriptions/fiances", dict(inputs, family_agreement="Invalide")).status_code, 400)
        self.assertEqual(self.post(visitor, "/inscriptions/fiances", inputs).status_code, 303)
        path = f"/dossiers/{self.case_for('Alice Test & Jules Test')}"
        self.assertIn("EP1MR", self.logged("ruth").get(path).get_data(as_text=True))

    def test_children_exact_age_and_attendance(self):
        visitor = self.app.test_client()
        self.assertIn(b"Lyon", visitor.get("/inscriptions/enfants").data)
        birth = self.event_day.replace(year=self.event_day.year-2)
        young = birth + timedelta(days=1)
        self.assertEqual(self.post(visitor, "/inscriptions/enfants", {
            "email": "parent@example.test", "parent": "Parent Exemple", "event": "test",
            "child_name": ["Âge Limite", "Plus Jeune"], "birth": [birth.isoformat(), young.isoformat()],
        }).status_code, 303)
        older_case, younger_case = self.case_for("Âge Limite"), self.case_for("Plus Jeune")
        staff, other = self.logged("événements"), self.logged("ruth")
        self.assertIn("À vérifier", staff.get(f"/dossiers/{older_case}").get_data(as_text=True))
        self.assertNotIn("À vérifier", staff.get(f"/dossiers/{younger_case}").get_data(as_text=True))
        self.assertEqual(other.get(f"/dossiers/{older_case}").status_code, 404)
        self.assertNotIn("Âge Limite", other.get("/enfants?ceremonie=test").get_data(as_text=True))
        self.assertEqual(self.post(staff, f"/dossiers/{younger_case}/enfant", {
            "title": "Plus Jeune", "birth": young.isoformat(), "known": "yes",
            "photo": "sent", "participation": "confirmed", "certificate": "ready", "presence": "unmarked",
        }).status_code, 303)
        route = f"/enfants/{younger_case}/presence"
        self.assertEqual(self.post(staff, route, {"presence": "present", "given": "on"}).status_code, 303)
        self.assertIn("<li>Plus Jeune</li>", staff.get("/enfants?ceremonie=test&vue=jour-j").get_data(as_text=True))
        self.assertEqual(self.post(staff, route, {"presence": "absent"}).status_code, 303)
        self.assertNotIn("<li>Plus Jeune</li>", staff.get("/enfants?ceremonie=test&vue=jour-j").get_data(as_text=True))

    def test_invalid_child_registration_preserves_fields_and_rolls_back(self):
        visitor = self.app.test_client()
        self.assertEqual(visitor.get("/inscriptions/enfants").status_code, 200)
        birth = (self.module.today() - timedelta(days=60)).isoformat()
        future_birth = (self.module.today() + timedelta(days=1)).isoformat()
        result = self.post(visitor, "/inscriptions/enfants", {
            "event": "test", "parent": "Contact conservé", "email": "erreur@example.test",
            "child_name": ["Enfant à reprendre", "Second enfant"], "birth": [birth, future_birth],
        })
        self.assertEqual(result.status_code, 400)
        self.assertIn("Vérifiez la date de naissance", result.get_data(as_text=True))
        self.assertIn('value="Contact conservé"', result.get_data(as_text=True))
        self.assertIn('value="Enfant à reprendre"', result.get_data(as_text=True))
        self.assertIn('value="Second enfant"', result.get_data(as_text=True))
        with self.app.app_context():
            count = self.module.db().execute(
                "SELECT COUNT(*) FROM dossier WHERE title IN (?,?)", ("Enfant à reprendre", "Second enfant"),
            ).fetchone()[0]
        self.assertEqual(count, 0)

    def test_delegation_and_birthdays(self):
        leslie, camille = self.logged("leslie"), self.logged("camille")
        self.assertEqual(self.post(camille, "/equipe/organigramme", {"target": "2", "pole0": "Référent"}).status_code, 403)
        self.assertEqual(self.post(leslie, "/equipe/delegation", {"deputy": "3", "delegate": "on"}).status_code, 303)
        self.assertEqual(self.post(camille, "/equipe/organigramme", {"target": "2", "pole0": "Référent", "pole2": "Membre"}).status_code, 303)
        self.assertEqual(self.post(camille, "/equipe/delegation", {"deputy": "2"}).status_code, 403)
        self.assertEqual(self.post(leslie, "/equipe/delegation", {"deputy": "3"}).status_code, 303)
        self.assertEqual(self.post(camille, "/equipe/organigramme", {"target": "2", "pole0": "Référent"}).status_code, 403)
        self.assertEqual(self.post(camille, "/equipe/anniversaire", {"day": "9", "month": "12", "share": "on"}).status_code, 303)
        self.assertIn("9 décembre", leslie.get("/equipe").get_data(as_text=True))
        self.assertEqual(self.post(camille, "/equipe/anniversaire", {"day": "9", "month": "12"}).status_code, 303)
        self.assertNotIn("9 décembre", leslie.get("/equipe").get_data(as_text=True))
