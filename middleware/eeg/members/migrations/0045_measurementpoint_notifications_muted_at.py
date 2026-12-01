# Zaehlpunkt als "nicht mehr relevant" markieren: der Vorstand schaltet auf
# /board/members/invalid die Benachrichtigungen fuer einen nicht aktiven
# Zaehlpunkt ab (Wochenmeldung, Erinnerung, Anschreiben). Die Zeile selbst
# bleibt, der Import wuerde sie sonst wieder anlegen.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('members', '0044_measurementpoint_invalid_notice_sent_at'),
    ]

    operations = [
        migrations.AddField(
            model_name='measurementpoint',
            name='notifications_muted_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
