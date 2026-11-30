# Die Abrechnungspruefung der Website (/board/energy/pruefung) ist entfernt,
# die Tabelle mit ihren Vermerken entfaellt. Erst nach dem Website-Deploy
# anwenden: der alte Code liest die Tabelle noch.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('metering', '0009_billingcheck_drop_cron_columns'),
    ]

    operations = [
        migrations.DeleteModel(name='BillingCheck'),
    ]
