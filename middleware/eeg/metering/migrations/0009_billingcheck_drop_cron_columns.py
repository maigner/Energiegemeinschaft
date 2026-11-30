# Die taegliche Abrechnungspruefung mit Signal-Meldung ist entfernt; ihre
# Spalten (letzter Lauf, Fingerabdruck, letzte Meldung) entfallen. Erst
# nach dem Website-Deploy anwenden: der alte Code liest die Spalten noch.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('metering', '0008_monthimport'),
    ]

    operations = [
        migrations.RemoveField(model_name='billingcheck', name='checked_at'),
        migrations.RemoveField(model_name='billingcheck', name='findings_hash'),
        migrations.RemoveField(model_name='billingcheck', name='notified_at'),
    ]
