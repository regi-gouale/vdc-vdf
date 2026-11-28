import hmac
import json
import os
import re
import secrets
import sqlite3
from datetime import date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import click
from flask import Flask, abort, flash, g, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from domain import CHILD_FIELDS, CHILD_PROGRESS, MARRIAGE_FIELDS, NOTICE, POLES, PROGRAMS, ROLES, STAGES, TASKS, age_at

app = Flask(__name__, instance_path=os.environ.get("VDC_INSTANCE") or str(Path(__file__).resolve().parent / "instance"))
Path(app.instance_path).mkdir(parents=True, exist_ok=True, mode=0o700)
key_path = Path(app.instance_path) / "secret"
if not os.getenv("VDC_SECRET") and not key_path.exists():
    try:
        with open(os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as key_file:
            key_file.write(secrets.token_hex(32))
    except FileExistsError:
        pass
app.config.update(
    SECRET_KEY=os.environ.get("VDC_SECRET") or key_path.read_text(),
    SESSION_COOKIE_SECURE=os.environ.get("VDC_HTTPS") == "1",
    SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
    MAX_CONTENT_LENGTH=64 * 1024,
    MAX_FORM_MEMORY_SIZE=64 * 1024,
)
PARIS = ZoneInfo("Europe/Paris")
ACCESS_SQL = "(d.ref = ? OR EXISTS (SELECT 1 FROM follower f WHERE f.dossier_id = d.id AND f.member_id = ?))"
DECISIONS = {"approved": "Parcours validé", "more": "Complément demandé", "waiting": "En attente de décision"}
CHILD_OPTIONS = {
    "participation": ("waiting", "confirmed"), "photo": ("none", "received", "sent"),
    "certificate": ("draft", "ready", "given"), "presence": ("unmarked", "present", "absent"),
}
DUMMY_HASH = generate_password_hash(secrets.token_hex(16))


def db():
    if "db" not in g:
        g.db = sqlite3.connect(Path(app.instance_path) / "vdc.sqlite3", timeout=8)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(_error):
    connection = g.pop("db", None)
    if connection:
        connection.close()


def today():
    return datetime.now(PARIS).date()


def csrf():
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


@app.before_request
def protect_request():
    if request.endpoint == "static":
        return
    if request.method == "POST":
        key = session.get("csrf")
        if not key or not hmac.compare_digest(request.form.get("csrf", "").encode(), key.encode()):
            abort(400, "Cette page a expiré. Rechargez-la avant de réessayer.")
        # Serialize mutations so each one checks the latest assignment and workflow state.
        db().execute("BEGIN IMMEDIATE")
        g.valid_post = True
    member_id = session.get("member")
    g.member = db().execute("SELECT * FROM member WHERE id = ?", (member_id,)).fetchone() if member_id else None


@app.after_request
def prevent_caching(response):
    if request.endpoint != "static":
        response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self'; img-src 'self'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
    return response


@app.context_processor
def template_globals():
    return dict(csrf=csrf, programs=PROGRAMS, progression=CHILD_PROGRESS, date_fr=date_fr,
                child_fields=CHILD_FIELDS, marriage_fields=MARRIAGE_FIELDS)


def date_fr(value):
    if not value:
        return "À confirmer"
    day = date.fromisoformat(value)
    months = ("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre")
    return f"{day.day} {months[day.month - 1]} {day.year}"


def member():
    if g.member is None:
        abort(401)
    return g.member["id"]


def field(name, label=None, required=False, maximum=500, choices=()):
    value = request.form.get(name, "").strip()
    if len(value) > maximum or (required and not value) or (value and choices and value not in choices):
        abort(400, f"Vérifiez le champ « {label or name} ».")
    return value


def day_value(name, label, required=False):
    value = field(name, label, required, 10)
    if value:
        try:
            parsed = date.fromisoformat(value)
            if parsed.isoformat() != value or parsed.year < 1900:
                raise ValueError
        except ValueError:
            abort(400, f"Vérifiez la date « {label} ».")
    return value or None


def fields_data(fields):
    data = {}
    for key, label, kind, required, choices in fields:
        value = field(key, label, required, 1200 if kind == "textarea" else 254, choices)
        if kind == "email" and value and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            abort(400, "Vérifiez votre adresse e-mail.")
        if value:
            data[key] = value
    return data


def settings():
    return db().execute("SELECT * FROM settings WHERE id = 1").fetchone()


def org_editor():
    return bool(g.member and (g.member["director"] or (g.member["deputy"] and settings()["delegate"])))


def find_dossier(identifier):
    uid = member()
    item = db().execute(
        f"""SELECT d.*, m.name AS ref_name, c.day AS event_day, c.place AS event_place
        FROM dossier d JOIN member m ON m.id = d.ref LEFT JOIN ceremony c ON c.id = d.event_id
        WHERE d.id = ? AND {ACCESS_SQL}""", (identifier, uid, uid),
    ).fetchone()
    if not item:
        abort(404)
    return item


def require_ref(item):
    if item["ref"] != member():
        abort(403)


def require_ruth(item):
    require_ref(item)
    if not g.member["pastoral"]:
        abort(403)


def log(identifier, label, actor=None):
    db().execute("INSERT INTO activity(dossier_id, actor, label) VALUES (?, ?, ?)", (identifier, actor, label))


def case_update(identifier, **values):
    # Only call with fixed application field names.
    fields = ", ".join(f"{key} = ?" for key in values)
    db().execute(f"UPDATE dossier SET {fields} WHERE id = ?", (*values.values(), identifier))


def finish(message, endpoint, **values):
    db().commit()
    flash(message)
    return redirect(url_for(endpoint, **values), code=303)


@app.get("/inscriptions")
def public_forms():
    return render_template("forms.html", page="forms", public=True)


@app.route("/inscriptions/<kind>", methods=["GET", "POST"])
def public_form(kind):
    if kind not in PROGRAMS:
        abort(404)
    return handle_application(kind, public=True)


@app.route("/interne/inscription/<kind>", methods=["GET", "POST"])
def team_application(kind):
    member()
    if kind not in PROGRAMS:
        abort(404)
    return handle_application(kind, public=False)


def handle_application(kind, public, error=None):
    child = kind == "enfants"
    recipient = settings()["child_intake" if child else "marriage_intake"]
    active_ceremonies = db().execute(
        "SELECT id, day, place FROM ceremony WHERE open = 1 AND day >= ? ORDER BY day", (today().isoformat(),)
    ).fetchall() if child else []
    fields = CHILD_FIELDS if child else MARRIAGE_FIELDS[kind]
    if request.method == "GET" or error:
        values = request.form if error else {}
        children = list(zip(request.form.getlist("child_name")[:8], request.form.getlist("birth")[:8])) if error and child else []
        return render_template(
            "application.html", public=public, page="forms", kind=kind, fields=fields,
            notice=NOTICE, ceremonies=active_ceremonies, active=bool(recipient and (not child or active_ceremonies)),
            values=values, children=children or [("", "")], form_error=error.description if error else None,
        ), error.code if error else 200
    if request.form.get("website"):
        return redirect(url_for("receipt"), code=303)
    if not recipient:
        abort(409, "Les inscriptions à ce parcours sont momentanément fermées.")
    response = fields_data(fields)
    if child:
        event_id = field("event", "Cérémonie", True, 64)
        event = next((event for event in active_ceremonies if event["id"] == event_id), None)
        if not event:
            abort(409, "Cette cérémonie n’accepte plus d’inscriptions.")
        names = request.form.getlist("child_name")
        births = request.form.getlist("birth")
        if not 1 <= len(names) <= 8 or len(names) != len(births):
            abort(400, "Renseignez les informations de chaque enfant.")
        known = field("known", "Famille connue", choices=("yes", "no")) if not public else ""
        family = secrets.token_hex(12)
        identifier = None
        for name, birth in zip(names, births):
            name = name.strip()
            if not name or len(name) > 160:
                abort(400, "Vérifiez le nom de l’enfant.")
            try:
                birth_date = date.fromisoformat(birth)
                if birth_date.year < 1900 or birth != birth_date.isoformat() or birth_date > today():
                    raise ValueError
                _, check = age_at(birth, event["day"])
            except ValueError:
                abort(400, "Vérifiez la date de naissance de l’enfant.")
            next_action = "Vérifier l’âge au jour de la cérémonie" if check else (
                "Programmer l’entretien d’accueil" if known == "no" else "Confirmer la participation avec la famille"
            )
            item_id = create_case(kind, name, recipient, response, next_action,
                                  event_id=event_id, family_id=family, birth=birth, known=known or "unknown")
            identifier = identifier or item_id
    else:
        title = f"{response['first']} {response['last']}"
        if response.get("partner"):
            title += " & " + response["partner"]
        identifier = create_case(kind, title, recipient, response, "Examiner la nouvelle inscription")
    if public:
        db().commit()
        return redirect(url_for("receipt"), code=303)
    if recipient == member():
        return finish("Inscription enregistrée.", "dossier", identifier=identifier)
    return finish("Inscription transmise au référent.", "home")


def create_case(kind, title, ref, answers, action, event_id=None, family_id=None, birth=None, known="unknown"):
    identifier = secrets.token_hex(12)
    db().execute("""INSERT INTO dossier(id,kind,title,ref,answers,action,event_id,family_id,birth,known)
                 VALUES(?,?,?,?,?,?,?,?,?,?)""",
                 (identifier, kind, title, ref, json.dumps(answers, ensure_ascii=False), action, event_id, family_id, birth, known))
    log(identifier, "Inscription enregistrée", g.member["id"] if g.get("member") else None)
    return identifier


@app.get("/inscription-recue")
def receipt():
    return render_template("receipt.html", public=True)


@app.route("/connexion", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        email = field("email", "Adresse e-mail", True, 254).lower()
        password = field("password", "Mot de passe", True, 256)
        user = db().execute("SELECT * FROM member WHERE email = ?", (email,)).fetchone()
        valid = check_password_hash(user["password"] if user else DUMMY_HASH, password)
        if user and valid:
            session.clear()
            session.permanent = True
            session["member"] = user["id"]
            return redirect(url_for("home"), code=303)
        flash("Adresse e-mail ou mot de passe incorrect.", "error")
        return render_template("login.html", public=True), 401
    return render_template("login.html", public=True)


@app.post("/deconnexion")
def logout():
    session.clear()
    return redirect(url_for("login"), code=303)


@app.errorhandler(401)
def not_logged_in(error):
    return redirect(url_for("login"))


@app.errorhandler(403)
@app.errorhandler(404)
@app.errorhandler(400)
@app.errorhandler(409)
def error_page(error):
    if (
        error.code in (400, 409) and g.get("valid_post")
        and request.endpoint in ("public_form", "team_application")
        and request.view_args.get("kind") in PROGRAMS
    ):
        db().rollback()
        return handle_application(request.view_args["kind"], public=request.endpoint == "public_form", error=error)
    default = {403: "Vous n’avez pas les droits pour effectuer cette action.", 404: "Cette page ou ce dossier est introuvable."}
    return render_template("error.html", message=default.get(error.code, error.description), public=not g.get("member")), error.code


def list_cases(kind=None, event_id=None):
    uid = member()
    parts = [ACCESS_SQL]
    params = [uid, uid]
    if kind == "enfants":
        parts.append("d.kind = 'enfants'")
    elif kind == "couples":
        parts.append("d.kind != 'enfants'")
    if event_id:
        parts.append("d.event_id = ?")
        params.append(event_id)
    return db().execute(
        f"""SELECT d.id,d.ref,d.title,d.kind,d.action,d.due,d.stage,d.birth,d.participation,d.photo,d.certificate,d.presence,
        d.blessing_day,m.name AS ref_name,c.day AS event_day
        FROM dossier d JOIN member m ON m.id = d.ref LEFT JOIN ceremony c ON c.id = d.event_id
        WHERE {" AND ".join(parts)} ORDER BY (d.due IS NULL), d.due, d.created_at DESC""", params
    ).fetchall()


def birthdays():
    current = today()
    items = []
    for person in db().execute("SELECT name,birth_day,birth_month FROM member WHERE show_birthday = 1"):
        year = current.year
        while True:
            try:
                anniversary = date(year, person["birth_month"], person["birth_day"])
            except ValueError:  # 29 February
                anniversary = date(year, 2, 28)
            if anniversary >= current:
                break
            year += 1
        items.append((anniversary, person["name"]))
    return sorted(items)[:8]


@app.get("/")
def home():
    if not g.member:
        return redirect(url_for("login"))
    upcoming = min((row["blessing_day"] for row in list_cases("couples")
                    if row["blessing_day"] and row["blessing_day"] >= today().isoformat()), default=None)
    return render_template("home.html", page="home", rows=[row for row in list_cases() if row["stage"] < 6][:12],
                           birthdays=birthdays()[:3], upcoming=upcoming, today=today().isoformat())


@app.get("/couples")
def couples():
    rows = list_cases("couples")
    return render_template("couples.html", page="couples", rows=rows, stages=STAGES)


@app.get("/enfants")
def children():
    member()
    # Event metadata may be seen by team members. Only assigned cases enter any list.
    ceremonies = db().execute("SELECT * FROM ceremony ORDER BY (day < ?), day", (today().isoformat(),)).fetchall()
    chosen = request.args.get("ceremonie") or (ceremonies[0]["id"] if ceremonies else None)
    event = next((item for item in ceremonies if item["id"] == chosen), None)
    if chosen and not event:
        abort(404)
    rows = sorted(list_cases("enfants", chosen), key=lambda row: row["title"].casefold()) if chosen else []
    check = {row["id"]: age_at(row["birth"], row["event_day"]) for row in rows}
    return render_template("children.html", page="children", ceremonies=ceremonies, event=event, rows=rows,
                           age=check, on_day=request.args.get("vue") == "jour-j", manage=org_editor())


@app.route("/enfants/ceremonies", methods=["GET", "POST"])
def manage_ceremonies():
    member()
    if not org_editor():
        abort(403)
    if request.method == "POST":
        ceremony_id = field("id", maximum=40) or secrets.token_hex(12)
        day = day_value("day", "Date de la cérémonie", True)
        place = field("place", "Lieu", True, 160)
        already = db().execute("SELECT id FROM ceremony WHERE id = ?", (ceremony_id,)).fetchone()
        if already:
            youngest = db().execute("SELECT MAX(birth) FROM dossier WHERE event_id = ?", (ceremony_id,)).fetchone()[0]
            if youngest and youngest > day:
                abort(400, "Cette date précède la naissance d’un enfant inscrit.")
            db().execute("UPDATE ceremony SET day=?,place=?,open=? WHERE id=?",
                         (day, place, bool(request.form.get("open")), ceremony_id))
        else:
            db().execute("INSERT INTO ceremony(id,day,place,open,created_by) VALUES(?,?,?,?,?)",
                         (ceremony_id, day, place, bool(request.form.get("open")), member()))
        return finish("Cérémonie enregistrée.", "manage_ceremonies")
    return render_template("ceremonies.html", page="children", events=db().execute("SELECT * FROM ceremony ORDER BY day").fetchall(),
                           event=db().execute("SELECT * FROM ceremony WHERE id = ?", (request.args.get("modifier"),)).fetchone())


@app.get("/dossiers/<identifier>")
def dossier(identifier):
    item = find_dossier(identifier)
    child = item["kind"] == "enfants"
    editable = item["ref"] == member()
    answers = json.loads(item["answers"])
    labels = {entry[0]: entry[1] for entry in (CHILD_FIELDS if child else MARRIAGE_FIELDS[item["kind"]])}
    history = db().execute("""SELECT a.label,a.created_at,m.name FROM activity a LEFT JOIN member m ON m.id = a.actor
                           WHERE dossier_id = ? ORDER BY a.id DESC""", (identifier,)).fetchall()
    checked = checked_items(identifier)
    speakers = db().execute("SELECT moderator,preacher FROM ceremony_team WHERE dossier_id=?", (identifier,)).fetchone()
    people = db().execute("SELECT id,name FROM member WHERE id != ? ORDER BY name", (item["ref"],)).fetchall() if editable else []
    followers = db().execute("""SELECT m.id, m.name FROM follower f JOIN member m ON m.id = f.member_id
                              WHERE f.dossier_id = ? ORDER BY m.name""", (identifier,)).fetchall()
    return render_template("dossier.html", page="children" if child else "couples",
                           item=item, child=child, answers=answers, labels=labels, editable=editable,
                           history=history, checked=checked, people=people, followers=followers, speakers=speakers,
                           stage_names=STAGES.get(item["kind"], ()), decisions=DECISIONS,
                           child_options=CHILD_OPTIONS, tasks=TASKS["prep"],
                           age=age_at(item["birth"], item["event_day"]) if child else None,
                           pastoral=editable and g.member["pastoral"], panel=request.args.get("ouvrir"),
                           can_close=bool(item["blessing_day"] and item["blessing_day"] <= today().isoformat()))


@app.post("/dossiers/<identifier>/<operation>")
def mutate_dossier(identifier, operation):
    item = find_dossier(identifier)
    require_ref(item)
    child = item["kind"] == "enfants"
    if operation == "decider" and not child:
        require_ruth(item)
        if item["stage"] != 4:
            abort(409, "Le dossier doit être à l’étape de validation pastorale.")
        decision = field("decision", "Décision", True, choices=DECISIONS)
        action = {
            "approved": "Informer le couple de la validation",
            "more": field("followup", "Suite à donner", decision == "more", 180),
            "waiting": "Relancer pour la décision pastorale",
        }[decision]
        decision_day = day_value("day", "Date de la décision", decision != "waiting")
        if decision_day and decision_day > today().isoformat():
            abort(400, "La date de la décision ne peut pas être future.")
        followup = field("decision_note", "Note de suivi", maximum=1200)
        case_update(identifier, decision=decision, decision_date=decision_day if decision != "waiting" else None,
                    stage=5 if decision == "approved" else 4, action=action, due=None,
                    note="\n\n".join(filter(None, (item["note"], followup))))
        log(identifier, DECISIONS[decision] + (f" · {date_fr(decision_day)}" if decision != "waiting" else ""), member())
    elif operation == "date" and not child:
        require_ruth(item)
        if item["stage"] != 5 or item["decision"] != "approved":
            abort(409, "Le parcours doit être validé avant de renseigner la date.")
        day = day_value("day", "Date de bénédiction", True)
        clock = field("time", "Heure", True, 5)
        if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", clock):
            abort(400, "Vérifiez l’heure de la bénédiction.")
        place = field("place", "Lieu", True, 180)
        action = "Faire valider le déroulé" if item["action"] == "Confirmer la date avec les pasteurs" else item["action"]
        case_update(identifier, blessing_day=day, blessing_time=clock, blessing_place=place,
                    date_confirmed_on=today().isoformat(), action=action)
        log(identifier, f"Date confirmée par les pasteurs · {date_fr(day)}", member())
    elif operation == "avancer" and not child:
        stage = item["stage"]
        if stage < 4:
            next_stage = stage + 1
            next_label = STAGES[item["kind"]][next_stage]
            case_update(identifier, stage=next_stage, action=next_label, due=None)
            log(identifier, f"Étape ouverte · {next_label}", member())
        elif stage == 5 and item["blessing_day"] and "civil" in checked_items(identifier) and item["blessing_day"] <= today().isoformat():
            case_update(identifier, stage=6, action="Dossier clôturé", due=None)
            log(identifier, "Dossier clôturé", member())
        else:
            abort(409, "Les étapes requises doivent être terminées.")
    elif operation == "intervenants" and not child:
        if item["stage"] != 5 or not item["blessing_day"]:
            abort(409, "Confirmez d’abord la date de la bénédiction.")
        moderator = field("moderator", "Modérateur", True, 120)
        preacher = field("preacher", "Prédicateur", True, 120)
        db().execute("""INSERT INTO ceremony_team(dossier_id,moderator,preacher) VALUES(?,?,?)
                      ON CONFLICT(dossier_id) DO UPDATE SET moderator=excluded.moderator,preacher=excluded.preacher""",
                     (identifier, moderator, preacher))
        db().execute("INSERT OR IGNORE INTO checklist(dossier_id,item,member_id) VALUES (?,'speakers',?)",
                     (identifier, member()))
        log(identifier, "Intervenants confirmés par les pasteurs consignés", member())
    elif operation == "informer" and not child:
        if item["stage"] != 5 or item["action"] != "Informer le couple de la validation":
            abort(409, "Cette action n’est plus en cours.")
        action = "Faire valider le déroulé" if item["blessing_day"] else "Confirmer la date avec les pasteurs"
        case_update(identifier, action=action, due=None)
        log(identifier, "Couple informé de la validation", member())
    elif operation == "suivi" and not child:
        if item["stage"] == 6:
            abort(409, "Le dossier est clôturé.")
        action = field("action", "Prochaine action", True, 180)
        case_update(identifier, title=field("title", "Nom du dossier", True, 320), action=action,
                    due=day_value("due", "Échéance"), coach=field("coach", "Couple coach", maximum=180))
        log(identifier, "Suivi du dossier mis à jour", member())
    elif operation == "note":
        case_update(identifier, note=field("note", "Notes d’entretien", maximum=12000))
        # The history is visible to followers; it never includes note contents.
        log(identifier, "Notes d’entretien mises à jour", member())
    elif operation == "equipe":
        update_followers(item)
    elif operation == "enfant" and child:
        update_child(item)
    elif operation == "contact":
        if not child:
            case_update(identifier, answers=json.dumps(fields_data(MARRIAGE_FIELDS[item["kind"]]), ensure_ascii=False))
        else:
            update_family_contact(item)
        log(identifier, "Coordonnées mises à jour", member())
    else:
        abort(404)
    return finish("Dossier mis à jour.", "dossier", identifier=identifier)


def update_family_contact(item):
    contact = json.dumps(fields_data(CHILD_FIELDS), ensure_ascii=False)
    # Siblings may have different referents later; never edit beyond this person's scope.
    db().execute("UPDATE dossier SET answers = ? WHERE family_id = ? AND ref = ?",
                 (contact, item["family_id"], member()))


def update_followers(item):
    selected = request.form.getlist("followers")
    people = {str(p[0]): p[0] for p in db().execute("SELECT id FROM member WHERE id != ?", (item["ref"],))}
    if any(value not in people for value in selected):
        abort(400, "Le membre sélectionné est introuvable.")
    db().execute("DELETE FROM follower WHERE dossier_id = ?", (item["id"],))
    db().executemany("INSERT INTO follower(dossier_id,member_id) VALUES(?,?)",
                     [(item["id"], people[value]) for value in set(selected)])
    log(item["id"], "Équipe de suivi mise à jour", member())


def update_child(item):
    status_fields = {key: field(key, key, True, choices=options) for key, options in CHILD_OPTIONS.items()}
    birth = day_value("birth", "Date de naissance", True)
    if birth > today().isoformat() or birth > item["event_day"]:
        abort(400, "Vérifiez la date de naissance.")
    _, check = age_at(birth, item["event_day"])
    if status_fields["certificate"] == "given" and status_fields["presence"] != "present":
        abort(400, "Pointez la présence avant d’indiquer que le certificat a été remis.")
    if status_fields["presence"] != "unmarked" and status_fields["participation"] != "confirmed":
        abort(400, "Confirmez d’abord la participation.")
    if check and status_fields["participation"] != "confirmed":
        action = "Vérifier l’âge au jour de la cérémonie"
    elif status_fields["participation"] == "waiting":
        action = "Confirmer la participation avec la famille"
    elif status_fields["presence"] == "absent":
        action = "Suivre l’absence et la remise du certificat"
    elif status_fields["certificate"] == "given":
        action = "Présentation terminée"
    elif status_fields["photo"] != "sent":
        action = "Suivre la transmission de la photo au multimédia"
    elif status_fields["certificate"] == "draft":
        action = "Préparer le certificat"
    else:
        action = "Vérifier la présence et la remise du certificat"
    override = field("action", "Prochaine action", maximum=180)
    case_update(item["id"], **status_fields, birth=birth, title=field("title", "Nom de l’enfant", True, 160),
                known=field("known", "Famille connue", True, choices=("yes", "no", "unknown")), action=override or action)
    log(item["id"], "Suivi de l’enfant mis à jour", member())


@app.post("/enfants/<identifier>/presence")
def child_attendance(identifier):
    item = find_dossier(identifier)
    require_ref(item)
    if item["kind"] != "enfants" or item["participation"] != "confirmed":
        abort(409, "Le dossier doit être confirmé.")
    presence = field("presence", "Présence", True, choices=CHILD_OPTIONS["presence"])
    delivered = request.form.get("given") == "on"
    if delivered and presence != "present":
        abort(400, "Pointez la présence avant d’indiquer que le certificat a été remis.")
    certificate = "given" if delivered else ("ready" if item["certificate"] == "given" else item["certificate"])
    action = "Présentation terminée" if delivered else ("Suivre l’absence" if presence == "absent" else "Suivre la remise du certificat")
    case_update(identifier, presence=presence, certificate=certificate, action=action)
    log(identifier, f"Pointage mis à jour · {CHILD_PROGRESS[presence]}", member())
    return finish("Pointage mis à jour.", "children", ceremonie=item["event_id"], vue="jour-j")


def checked_items(identifier):
    return {row["item"]: row for row in db().execute(
        """SELECT c.item,m.name,c.checked_at FROM checklist c JOIN member m ON m.id=c.member_id
        WHERE c.dossier_id = ?""", (identifier,))}


@app.get("/dossiers/<identifier>/jour-j")
def day_of(identifier):
    item = find_dossier(identifier)
    if item["kind"] == "enfants" or not item["blessing_day"]:
        abort(404)
    section = request.args.get("temps", "avant")
    if section not in ("avant", "pendant", "apres"):
        abort(404)
    arrival = datetime.combine(date.fromisoformat(item["blessing_day"]), time.fromisoformat(item["blessing_time"])) - timedelta(hours=2)
    return render_template("day.html", page="couples", item=item, section=section, entries=TASKS[section],
                           checked=checked_items(identifier), arrival=arrival.strftime("%H h %M").removesuffix(" 00"))


@app.post("/dossiers/<identifier>/liste/<section>/<task>")
def toggle_task(identifier, section, task):
    item = find_dossier(identifier)
    if item["kind"] == "enfants" or not item["blessing_day"] or item["stage"] != 5:
        abort(409, "La liste est disponible pendant la préparation d’une bénédiction confirmée.")
    if section not in TASKS or task not in {entry[0] for entry in TASKS[section]}:
        abort(404)
    if section == "prep":
        require_ref(item)
        if task == "speakers":
            abort(409, "Consignez les noms des intervenants dans la fiche.")
    selected = field("state", "État", True, choices=("0", "1")) == "1"
    statuses = checked_items(identifier)
    if task == "signal" and selected and "civil" not in statuses:
        abort(409, "L’attestation de mariage civil doit être vérifiée avant le signal.")
    if task == "civil" and not selected and "signal" in statuses:
        abort(409, "Retirez d’abord le pointage du signal si celui-ci a été saisi par erreur.")
    if selected:
        db().execute("INSERT OR IGNORE INTO checklist(dossier_id,item,member_id) VALUES (?,?,?)", (identifier, task, member()))
    else:
        db().execute("DELETE FROM checklist WHERE dossier_id=? AND item=?", (identifier, task))
    if selected != (task in statuses):
        label = next(entry[1] for entry in TASKS[section] if entry[0] == task)
        log(identifier, ("Vérifié · " if selected else "À revoir · ") + label, member())
        if task == "runbook" and selected and item["action"] == "Faire valider le déroulé":
            case_update(identifier, action="Faire le point sur la préparation du jour J")
    db().commit()
    if section == "prep":
        return redirect(url_for("dossier", identifier=identifier, _anchor="preparation"), code=303)
    return redirect(url_for("day_of", identifier=identifier, temps=section, _anchor=task), code=303)


@app.get("/equipe")
def team():
    member()
    people = db().execute("SELECT id,name,director,deputy,pastoral FROM member ORDER BY name").fetchall()
    rows = db().execute("""SELECT a.*,m.name FROM assignment a JOIN member m ON m.id=a.member_id ORDER BY m.name""").fetchall()
    selected = request.args.get("membre")
    person = next((p for p in people if str(p["id"]) == selected), None)
    if selected and not org_editor():
        abort(403)
    return render_template("team.html", page="team", people=people, poles=POLES, roles=ROLES, rows=rows,
                           birthdays=birthdays(), manage=org_editor(), person=person,
                           config=settings(), panel=request.args.get("ouvrir"))


@app.post("/equipe/organigramme")
def update_team():
    member()
    if not org_editor():
        abort(403)
    target = field("target", "Membre", True, 20)
    person = db().execute("SELECT id FROM member WHERE id=?", (target,)).fetchone()
    if not person:
        abort(404)
    db().execute("DELETE FROM assignment WHERE member_id=?", (target,))
    for index, pole in enumerate(POLES):
        role = field(f"pole{index}", pole, choices=ROLES)
        if role:
            db().execute("INSERT INTO assignment(member_id,pole,role) VALUES(?,?,?)", (target,pole,role))
    return finish("Organigramme mis à jour.", "team")


@app.post("/equipe/delegation")
def delegation():
    member()
    if not g.member["director"]:
        abort(403)
    target = field("deputy", "Adjoint", maximum=20)
    if target and not db().execute("SELECT id FROM member WHERE id = ? AND director = 0", (target,)).fetchone():
        abort(400, "Sélectionnez un membre de l’équipe comme adjoint.")
    db().execute("UPDATE member SET deputy = 0 WHERE deputy = 1")
    if target:
        db().execute("UPDATE member SET deputy=1 WHERE id=?", (target,))
    db().execute("UPDATE settings SET delegate=? WHERE id=1", (bool(target and request.form.get("delegate")),))
    return finish("Délégation enregistrée.", "team")


@app.post("/equipe/reception")
def intake_settings():
    member()
    if not g.member["director"]:
        abort(403)
    targets = []
    for name in ("marriage", "children"):
        value = field(name, "Référent de réception", maximum=20)
        if value and not db().execute("SELECT id FROM member WHERE id=?", (value,)).fetchone():
            abort(400, "Le membre choisi est introuvable.")
        targets.append(value or None)
    if targets[0] and not db().execute("SELECT id FROM member WHERE id=? AND pastoral=1", (targets[0],)).fetchone():
        abort(400, "Sélectionnez un référent autorisé à consigner les décisions pastorales.")
    db().execute("UPDATE settings SET marriage_intake=?,child_intake=? WHERE id=1", targets)
    return finish("Réception des inscriptions mise à jour.", "team")


@app.post("/equipe/anniversaire")
def birthday():
    uid = member()
    day = field("day", "Jour", maximum=2, choices=tuple(map(str, range(1, 32))))
    month = field("month", "Mois", maximum=2, choices=tuple(map(str, range(1, 13))))
    show = request.form.get("share") == "on"
    if day or month or show:
        try:
            date(2000, int(month), int(day))
        except ValueError:
            abort(400, "Choisissez un jour et un mois valides.")
    db().execute("UPDATE member SET birth_day=?,birth_month=?,show_birthday=? WHERE id=?",
                 (day or None, month or None, show, uid))
    return finish("Préférence enregistrée.", "team")


def initialize_db():
    db().executescript(Path(__file__).with_name("schema.sql").read_text())


@app.cli.command("init-db")
def init_db():
    initialize_db()
    click.echo("Base initialisée.")


@app.cli.command("creer-membre")
@click.option("--nom", prompt=True)
@click.option("--email", prompt=True)
@click.option("--mot-de-passe", prompt=True, hide_input=True, confirmation_prompt=True)
@click.option("--responsable", is_flag=True)
@click.option("--decisions-pastorales", is_flag=True)
def add_member(nom, email, mot_de_passe, responsable, decisions_pastorales):
    if len(mot_de_passe) < 12:
        raise click.ClickException("Le mot de passe doit contenir au moins 12 caractères.")
    try:
        db().execute("INSERT INTO member(name,email,password,director,pastoral) VALUES(?,?,?,?,?)",
                     (nom, email.strip().lower(), generate_password_hash(mot_de_passe), responsable, decisions_pastorales))
        db().commit()
    except sqlite3.IntegrityError:
        raise click.ClickException("Cette adresse existe déjà.") from None
    click.echo(f"Compte créé pour {nom}.")
