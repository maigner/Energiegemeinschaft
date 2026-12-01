from django.db import models

# Create your models here.

class TransformerStation(models.Model):
    """Ortsnetz-Trafostation (Netz OOe), z. B. "ASCHAU SUED 00270": die
    Kennung ist die fuehrende-Nullen-behaftete Nummer ("00270"), der Name
    der Ortsteil ("ASCHAU SUED"). Ein Mitglied haengt ueber
    Member.transformer_station an genau einer Station."""
    identifier = models.CharField(max_length=10, unique=True)
    name = models.CharField(max_length=100)

    class Meta:
        ordering = ["identifier"]

    def __str__(self):
        return f"{self.name} {self.identifier}"


class Member(models.Model):
    identifier = models.IntegerField(unique=True)
    email = models.EmailField(unique=False)
    name = models.CharField(max_length=200)
    first_name = models.CharField(max_length=200, null=True)
    last_name = models.CharField(max_length=200, null=True)
    board_member = models.BooleanField(default=False)
    street = models.CharField(max_length=200, null=True)
    hnr = models.CharField(max_length=20, null=True)
    zip = models.CharField(max_length=5, null=True)
    city = models.CharField(max_length=20, null=True)
    latitude = models.FloatField(null=True)
    longitude = models.FloatField(null=True)
    member_since = models.DateField(null=True)
    # Trafostation, an der der Netzanschluss haengt (null = unbekannt)
    transformer_station = models.ForeignKey(
        TransformerStation, on_delete=models.PROTECT, null=True, blank=True,
        related_name="members",
    )
    # Monatlicher Energiebericht per E-Mail (Website-Cron); False = abgemeldet.
    # db_default, weil die Website Mitglieder per SQL anlegt.
    energy_report = models.BooleanField(default=True, db_default=True)
    def __str__(self):
        return f"{self.identifier}: {self.email}"
    

class OpenhabStatus(models.Model):
    """Token and live status of an openHABian installation (IBM). The board
    creates the token for a member on /board/openhab; during setup it is
    stored on the pi (ibm.conf) and authenticates the status pushes of rule
    ibm_status_push.js to /api/ibm/status/v1. Deleting a row revokes the
    token. Provisionierte Anlagen (Tunnel-Peer oder Cloud-Konto) werden am
    Dashboard nur markiert (setup_phase = 'geloescht'); der s1-Timer
    ibm-provision-sync entfernt Peer und Cloud-Konto und loescht die Zeile
    danach selbst."""
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    token = models.CharField(max_length=200, unique=True)
    name = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(null=True, blank=True)
    data = models.JSONField(default=dict, blank=True)

    # --- Provisionierung (Zero-Touch-Einrichtung, seit 2026-08) ------------
    # Alles, was der Einrichtungsassistent frueher am Pi abgefragt hat,
    # entsteht beim "SD-Karte vorbereiten" auf /board/openhab und wird dem
    # Pi ueber POST /api/ibm/provision/v1 in einem Stueck geliefert. Felder
    # mit Geheimnissen (cloud_secret, cloud_password, linux_password,
    # inverter_password, wifi_password) speichert die Website verschluesselt
    # (AES-256-GCM, Schluessel IBM_SECRET_KEY in website/.env; Format
    # "enc1:<iv>:<ciphertext+tag>", Base64, GCM-Tag als letzte 16 Byte am
    # Ciphertext). Siehe
    # docs/ibm-setup-vereinfachung.md.
    provision_code = models.CharField(max_length=40, null=True, blank=True, unique=True)
    provision_expires = models.DateTimeField(null=True, blank=True)
    provisioned_at = models.DateTimeField(null=True, blank=True)
    # Zaehler der Einloesungen des aktuellen Codes (Neuer Code setzt zurueck);
    # >1 heisst Pi-Neustart waehrend der Einrichtung oder fremde SD-Karte
    provision_redemptions = models.IntegerField(default=0)
    # Wechselrichter-Profil (Verzeichnis unter inverters/); leer = der Pi
    # erkennt es selbst und meldet das Ergebnis zurueck.
    inverter_type = models.CharField(max_length=50, blank=True, default="")
    inverter_username = models.CharField(max_length=100, blank=True, default="")
    # Passwort am Wechselrichter (GEN24): vom Mitglied oder Vorstand
    # eingetragen, vom Pi einmal abgeholt und danach serverseitig geloescht.
    inverter_password = models.CharField(max_length=500, blank=True, default="")
    # WireGuard-Fernwartung: Tunnel-IP aus dem Pool (ab 10.88.0.11) und der
    # vom Pi gemeldete Public-Key; der Timer ibm-provision-sync auf s1
    # schreibt daraus die wg0.conf und stempelt wg_synced_at.
    wg_address = models.CharField(max_length=20, blank=True, default="")
    wg_public_key = models.CharField(max_length=100, blank=True, default="")
    wg_synced_at = models.DateTimeField(null=True, blank=True)
    # Letzter WireGuard-Handshake des Peers (wg show wg0 latest-handshakes),
    # jede Minute vom s1-Timer gestempelt; NULL = noch nie oder Timer ohne
    # diese Spalte. Grundlage der Tunnel-Spalte auf /board/openhab/health.
    wg_handshake_at = models.DateTimeField(null=True, blank=True)
    # openHAB-Cloud (hac.ischlstrom.org): Identitaet der Anlage (UUID/Secret,
    # serverseitig erzeugt, vom Pi in userdata geschrieben) und das Konto
    # des Mitglieds (Alias <nnn>@ischlstrom.org). cloud_account_state:
    # '' | pending | created | reset | error | delete; den Zustandswechsel
    # macht der s1-Timer (Konto per Skript im Cloud-Container anlegen,
    # bei delete: Benutzer, Konto und openHAB-Instanz entfernen).
    cloud_uuid = models.CharField(max_length=64, blank=True, default="")
    cloud_secret = models.CharField(max_length=200, blank=True, default="")
    cloud_username = models.CharField(max_length=200, blank=True, default="")
    cloud_password = models.CharField(max_length=200, blank=True, default="")
    cloud_account_state = models.CharField(max_length=20, blank=True, default="")
    cloud_account_error = models.TextField(blank=True, default="")
    # Mail-Alias <nnn>@ischlstrom.org -> info@ (mailcow-API):
    # '' | created | error: ... | skipped
    mail_alias_state = models.CharField(max_length=200, blank=True, default="")
    # Passwort des Linux-Benutzers openhabian und des openHAB-Admin-Kontos
    linux_password = models.CharField(max_length=200, blank=True, default="")
    # Optionales WLAN fuer die openhabian.conf der SD-Karte
    wifi_ssid = models.CharField(max_length=100, blank=True, default="")
    wifi_password = models.CharField(max_length=200, blank=True, default="")
    # Einrichtungsphase, vom Pi gemeldet (POST /api/ibm/provision/v1/result);
    # serverseitig zusaetzlich 'geloescht' (Anlage am Dashboard geloescht,
    # wartet auf den s1-Timer)
    setup_phase = models.CharField(max_length=50, blank=True, default="")
    setup_message = models.TextField(blank=True, default="")
    setup_phase_at = models.DateTimeField(null=True, blank=True)
    # Paket-Update vom Dashboard angefordert: die naechste Statusmeldung
    # des Pi bekommt update=true, danach wird die Spalte geleert
    update_requested_at = models.DateTimeField(null=True, blank=True)
    # Offline-Alarm (Website-Cron checkSilentPlants): Zeitpunkt, zu dem der
    # Vorstand ueber eine verstummte Anlage benachrichtigt wurde. Die
    # naechste Statusmeldung des Pi leert die Spalte und loest die
    # Entwarnung aus - so gibt es je Ausfall genau eine Meldung.
    offline_alerted_at = models.DateTimeField(null=True, blank=True)
    # Systemalarme (Website-Cron checkSystemAlerts, nur per Signal): je
    # Kennzahl aus data->'system' (disk, temp, mem, swap) der Zeitpunkt, seit
    # dem der Alarm steht, z. B. {"temp": "2026-09-21T13:05:00Z"}. Der Cron
    # meldet den Eintritt einmal und entfernt den Eintrag mit der Entwarnung,
    # sobald der Wert wieder unter der Schwelle (mit Hysterese) liegt.
    # NULL bedeutet: kein Alarm.
    system_alerts = models.JSONField(null=True, blank=True)

    class Meta:
        verbose_name_plural = "Openhab statuses"

    def __str__(self):
        return f"{self.member}: {self.name or 'ohne Namen'} (last seen {self.last_seen})"


class OpenhabStatusHistory(models.Model):
    """One row per status push of an installation, appended by the website
    (POST /api/ibm/status/v1). Feeds the charts on /board/openhab/<id>;
    rows older than 30 days are pruned by a website cron job."""
    status = models.ForeignKey(OpenhabStatus, on_delete=models.CASCADE)
    time = models.DateTimeField()
    data = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name_plural = "Openhab status histories"
        indexes = [
            models.Index(fields=["status", "time"]),
        ]

    def __str__(self):
        return f"{self.status_id} @ {self.time}"


class OpenhabCounterSnapshot(models.Model):
    """Tagesendstand des kumulierten Batterie-Einspeisezaehlers einer Anlage
    (batterie_netz_kwh aus den Status-Pushes, gezaehlt vom Pi in
    control/core.js). Die Website rollt die Werte taeglich per Cron aus
    members_openhabstatushistory hierher, BEVOR das Pruning den Verlauf
    nach 30 Tagen loescht - so bleiben Wochen-, Monats- und Gesamtsummen
    fuer /board/openhab dauerhaft berechenbar. battery_grid_delta_kwh ist
    die Tagesenergie: Summe der plausiblen Zuwaechse zwischen den
    Status-Pushes des Tages (Rueckgang = 0, Sprung ueber 10 kW mal Zeit = 0;
    so zaehlt ein aus dem zram wiederhergestellter Altstand nicht als
    Energie). Zeilen vor Migration 0040 haben kein Delta, dort rechnet die
    Website Tagesendstand minus Vortag. Geschrieben von der Website per SQL;
    Django verwaltet nur das Schema."""
    status = models.ForeignKey(OpenhabStatus, on_delete=models.CASCADE)
    day = models.DateField()
    battery_grid_kwh = models.FloatField()
    battery_grid_delta_kwh = models.FloatField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["status", "day"], name="unique_counter_snapshot"),
        ]

    def __str__(self):
        return f"{self.status_id} {self.day}: {self.battery_grid_kwh} kWh"


class BoardApproval(models.Model):
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    date_time = models.DateTimeField(auto_now_add=True)
    new_member_approved = models.CharField(max_length=200)
    new_member_email = models.EmailField(null=True)
    answer = models.CharField(max_length=200)
    def __str__(self):
        return f"{self.member} @ {self.date_time}: {self.new_member_approved}: {self.answer}"


class MemberApprovalTask(models.Model):
    date_time = models.DateTimeField()
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=200)
    address = models.CharField(max_length=200)
    def __str__(self):
        return f"{self.email}: {self.name}, {self.address}"


class MeasurementPoint(models.Model):
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    identifier = models.CharField(max_length=200, unique=True)
    type=models.CharField(max_length=20)
    status=models.CharField(max_length=20)
    welcome_message_sent_at = models.DateTimeField(null=True, default=None)
    activation_reminder_sent_at = models.DateTimeField(null=True, default=None)
    # Anschreiben "Zaehlpunkt abgelehnt" (Status INVALID), vom Vorstand je
    # Mitglied auf /board/members/invalid ausgeloest; NULL = nie verschickt
    invalid_notice_sent_at = models.DateTimeField(null=True, blank=True)
    # Vom Vorstand als "nicht mehr relevant" markiert (/board/members/invalid):
    # solange der Zaehlpunkt nicht aktiv ist, erscheint er in keiner
    # Wochenmeldung mehr und bekommt weder Erinnerung noch Anschreiben.
    # NULL = normal
    notifications_muted_at = models.DateTimeField(null=True, blank=True)
    # Aktivierungsfenster und Tarif laut EEG-Faktura-Masterdata-Sheet
    # (Spalten aktiviert, deaktiviert, Zp. Tarifname; Import der Website)
    activated_at = models.DateField(null=True, blank=True)
    deactivated_at = models.DateField(null=True, blank=True)
    subscription_name = models.CharField(max_length=200, null=True, blank=True)
    # Fenster laut Energystore-Metadaten (eegfaktura_import.py, taeglich)
    store_period_begin = models.DateField(null=True, blank=True)
    store_period_end = models.DateField(null=True, blank=True)
    def __str__(self):
        return f"{self.identifier}"


class PodlistImport(models.Model):
    """Eine von Netz OOe gelieferte Zaehlpunktliste (Podlist), wie EEG-Faktura
    sie nach einer Anforderung per Mail an info@ischlstrom.org schickt. Die
    Website holt sie alle 10 Minuten aus dem Postfach (IMAP) und liest das
    Blatt ZP-List ein (website: src/lib/server/podlist/). Jeder Import
    behaelt seine Zeilen (PodlistEntry); die Pruefungen vor der Abrechnung
    lesen den juengsten fehlerfreien Import. message_id verhindert, dass
    eine Mail zweimal verarbeitet wird (auch nach einem Fehler)."""
    received_at = models.DateTimeField(auto_now_add=True, db_index=True)
    # Zeitpunkt der Anforderung laut Betreff (RC101533 Zaehlpunktliste JJJJMMTT-HHMM)
    requested_at = models.DateTimeField(null=True, blank=True)
    source = models.CharField(max_length=20)  # "mail" | "file"
    file_name = models.CharField(max_length=200, blank=True, default="")
    message_id = models.CharField(max_length=500, null=True, blank=True, unique=True)
    row_count = models.IntegerField(default=0)
    # Zaehlpunkte der Liste, die members_measurementpoint nicht kennt
    unknown_count = models.IntegerField(default=0)
    status = models.CharField(max_length=20)  # "ok" | "error"
    error = models.TextField(blank=True, default="")
    nextcloud_path = models.CharField(max_length=500, blank=True, default="")

    class Meta:
        ordering = ["-received_at"]

    def __str__(self):
        return f"Podlist {self.received_at:%d.%m.%Y %H:%M} ({self.status}, {self.row_count} Zeilen)"


class PodlistEntry(models.Model):
    """Eine Zeile der Podlist: ein Aktivierungsfenster eines Zaehlpunkts.
    Ein Zaehlpunkt hat mehrere Zeilen, wenn sich der Teilnahmefaktor
    geaendert hat. active_until NULL = offen (9999-12-31 in der Datei)."""
    podlist_import = models.ForeignKey(PodlistImport, on_delete=models.CASCADE, related_name="entries")
    row_no = models.IntegerField()
    identifier = models.CharField(max_length=200, db_index=True)
    direction = models.CharField(max_length=20)  # CONSUMPTION | GENERATION
    participation_factor = models.SmallIntegerField()
    activated = models.DateField()
    active_since = models.DateField()
    active_until = models.DateField(null=True, blank=True)

    def __str__(self):
        return f"{self.identifier} {self.active_since} bis {self.active_until or 'offen'} ({self.participation_factor}%)"
    
    
class EventRegistration(models.Model):
    email = models.EmailField(unique=False)
    event_name = models.CharField(max_length=200)
    date_time = models.DateTimeField(auto_now_add=True)
    def __str__(self):
        return f"{self.email} {self.event_name}"


class MembershipApplication(models.Model):
    """Bewerbung aus dem Onboarding-Formular der Website
    (POST /api/user/onboarding). Die Website schreibt die Zeilen direkt per
    SQL; Django verwaltet nur das Schema. Die Checkbox-Werte samt created_at
    sind der Nachweis der abgegebenen Erklaerungen (Art. 7 Abs. 1 DSGVO).
    Aufbewahrung: bis zum Ende der Mitgliedschaft bzw. bei Ablehnung bis zum
    Abschluss des Verfahrens."""
    created_at = models.DateTimeField(auto_now_add=True)
    email = models.EmailField()
    applicant_type = models.CharField(max_length=20)  # "home" | "company"
    first_name = models.CharField(max_length=200, blank=True, default="")
    last_name = models.CharField(max_length=200, blank=True, default="")
    company_name = models.CharField(max_length=200, blank=True, default="")
    street = models.CharField(max_length=200)
    hnr = models.CharField(max_length=20)
    zip = models.CharField(max_length=10)
    city = models.CharField(max_length=100)
    iban = models.CharField(max_length=42)
    account_name = models.CharField(max_length=200)
    # Liste von {identifier, type}
    measurement_points = models.JSONField(default=list)
    accepted_terms = models.BooleanField(default=False)
    accepted_sepa = models.BooleanField(default=False)
    acknowledged_privacy_notice = models.BooleanField(default=False)

    def __str__(self):
        return f"{self.created_at:%Y-%m-%d} {self.email}"


class MemberTombstone(models.Model):
    """Verhindert, dass der Nextcloud-Import (Masterdata-Spreadsheet) ein
    nach Art. 17 DSGVO geloeschtes Mitglied wieder anlegt: Identifier hier
    eintragen, dann ueberspringt der Import die Zeile dauerhaft."""
    identifier = models.IntegerField(unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    note = models.CharField(max_length=200, blank=True, default="")

    def __str__(self):
        return f"{self.identifier} ({self.created_at:%Y-%m-%d})"


class Consent(models.Model):
    """Einwilligung eines Mitglieds (Art. 6 Abs. 1 lit. a DSGVO) samt
    Nachweis (Art. 7 Abs. 1). Die Website schreibt die Zeilen direkt per
    SQL (Mitgliederbereich, z. B. /user/<nr>/speichermanagement); Django
    verwaltet nur das Schema. Je Erteilung eine Zeile mit der Version des
    vorgelegten Texts (aendert sich der Text, wird neu zugestimmt); ein
    Widerruf setzt revoked_at. Zeilen werden als Nachweis nie geloescht,
    solange die Mitgliedschaft besteht. scope: bisher nur
    "speichermanagement"."""
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    scope = models.CharField(max_length=50)
    text_version = models.CharField(max_length=20)
    granted_at = models.DateTimeField(auto_now_add=True)
    # E-Mail-Adresse der Magic-Link-Sitzung, mit der zugestimmt wurde
    granted_email = models.EmailField()
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["member", "scope"]),
        ]

    def __str__(self):
        state = "widerrufen" if self.revoked_at else "aktiv"
        return f"{self.member} {self.scope} v{self.text_version} ({state})"


class MemberDataAccessLog(models.Model):
    """Protokolliert Zugriffe von Vorstandsmitgliedern auf Verbrauchsdaten
    fremder Mitglieder (Art. 32 DSGVO, Nachvollziehbarkeit). Geschrieben von
    der Website in canAccessMemberData; nach einem Jahr per Cron geloescht."""
    created_at = models.DateTimeField(auto_now_add=True)
    accessor_email = models.EmailField()
    member_identifier = models.IntegerField()
    endpoint = models.CharField(max_length=200)

    class Meta:
        indexes = [
            models.Index(fields=["created_at"]),
        ]

    def __str__(self):
        return f"{self.accessor_email} -> {self.member_identifier} @ {self.created_at}"


class EnergyReportLog(models.Model):
    """Versandprotokoll des monatlichen Energieberichts. Die Website schreibt
    je Mitglied und Berichtsmonat eine Zeile (lib/server/mail/reports/), damit
    ein Bericht nach Neustarts oder verspaeteten Datenlieferungen genau einmal
    hinausgeht. month ist der Monatserste. correction_sent_at: Zeitpunkt, zu
    dem das Mitglied fuer diesen Monat einen korrigierten Bericht bekommen hat
    (reportCorrections.js), sonst NULL."""
    member = models.ForeignKey(Member, on_delete=models.CASCADE)
    month = models.DateField()
    email = models.EmailField()
    sent_at = models.DateTimeField()
    correction_sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["member", "month"], name="unique_energy_report"),
        ]

    def __str__(self):
        return f"{self.member} {self.month:%Y-%m}"
